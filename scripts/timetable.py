"""Generate separate Kraków crossing timetables from Polish Trains GTFS."""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime, timedelta
import io
import json
from pathlib import Path
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile
from zoneinfo import ZoneInfo

URL = "https://mkuran.pl/gtfs/polish_trains.zip"
ZONE = ZoneInfo("Europe/Warsaw")
OUT = Path(__file__).resolve().parents[1] / "web" / "timetable.js"
# Półłanki (south to north) and ul. Lipowskiego by the platform. © OpenStreetMap contributors.
CROSSINGS = {"91": (50.020314, 20.037328), "100": (50.020511, 20.038736),
             "bocznica": (50.020975, 20.039637), "109": (50.0110811, 20.0352466)}


def rows(feed, name):
    with feed.open(name + ".txt") as member:
        yield from csv.DictReader(io.TextIOWrapper(member, encoding="utf-8-sig", newline=""))


def route_positions(feed):
    """Project each crossing onto the track polyline, interpolating GTFS kilometres."""
    positions = {}
    last = {}
    for pt in rows(feed, "shapes"):
        lat, lon = float(pt["shape_pt_lat"]), float(pt["shape_pt_lon"])
        shape = pt["shape_id"]
        prev = last.get(shape)
        last[shape] = (lat, lon, pt["shape_dist_traveled"])
        if not prev or abs(lat - 50.02) > 0.06 or abs(lon - 20.038) > 0.09:
            continue
        lat0, lon0, km0 = prev
        dx, dy = (lon - lon0) * 71500, (lat - lat0) * 111200
        length2 = dx*dx + dy*dy
        if not length2:
            continue
        for line, (y, x) in CROSSINGS.items():
            px, py = (x - lon0) * 71500, (y - lat0) * 111200
            fraction = (px*dx + py*dy) / length2
            if not 0 <= fraction <= 1:
                continue
            error = (px - fraction*dx)**2 + (py - fraction*dy)**2
            if error < 22**2 and error < positions.get(shape, (float("inf"),))[0]:
                km = float(km0) + fraction * (float(pt["shape_dist_traveled"]) - float(km0))
                positions[shape] = (error, line, km)
    return positions


def midnight(date):
    return datetime.strptime(date, "%Y%m%d").replace(tzinfo=ZONE)


def track_offsets(feed, positions, shapes):
    """Signed metres along the route, relative to the crossing for this shape."""
    tracks = defaultdict(list)
    for row in rows(feed, "shapes"):
        shape = row["shape_id"]
        if shape not in shapes:
            continue
        km = float(row["shape_dist_traveled"]) - positions[shape][2]
        # Long-distance trains can start hundreds of kilometres away. Keep the
        # local part of line 91, including the approaches from Tarnów and Kraków.
        if positions[shape][1] == "91" and abs(km) > 75:
            continue
        tracks[shape].append([float(row["shape_pt_lat"]), float(row["shape_pt_lon"]), round(1000*km)])
    for shape in shapes:
        points = tracks[shape]
        if not points or not points[0][2] < 0 < points[-1][2]:
            raise ValueError(f"Brak geometrii trasy {shape}")
    return tracks


def map_tracks(feed, positions, entries):
    """Share identical local sections of longer routes, preserving direction."""
    tracks = track_offsets(feed, positions, {entry[9] for entry in entries})
    canonical = {}
    aliases = {}
    for shape, points in tracks.items():
        key = (positions[shape][1], tuple(map(tuple, points)))
        aliases[shape] = canonical.setdefault(key, shape)
    for entry in entries:
        entry[9] = aliases[entry[9]]
    return {shape: tracks[shape] for shape in canonical.values()}


def seconds(value):
    h, m, s = map(int, value.split(":"))
    return 3600*h + 60*m + s  # GTFS hours may exceed 23.


def build(feed):
    info, = rows(feed, "feed_info")
    start = midnight(info["feed_start_date"])
    end = midnight(info["feed_end_date"]) + timedelta(days=1)
    positions = route_positions(feed)
    routes = {r["route_id"]: r for r in rows(feed, "routes") if r["route_type"] == "2"}
    trips = {t["trip_id"]: t for t in rows(feed, "trips")
             if t["shape_id"] in positions and t["route_id"] in routes}
    dates = defaultdict(list)
    if "calendar.txt" in feed.namelist():
        raise ValueError("Format kalendarza GTFS uległ zmianie")
    for row in rows(feed, "calendar_dates"):
        if row["exception_type"] == "1":
            dates[row["service_id"]].append(row["date"])
    stops = defaultdict(list)
    for row in rows(feed, "stop_times"):
        if row["trip_id"] in trips:
            stops[row["trip_id"]].append(row)

    entries = []
    drozdzownia = []
    counts = Counter()
    ska_counts = Counter()
    for trip_id, trip in trips.items():
        _, line, km = positions[trip["shape_id"]]
        times = sorted(stops[trip_id], key=lambda r: int(r["stop_sequence"]))
        for a, b in zip(times, times[1:]):
            d1, d2 = float(a["shape_dist_traveled"]), float(b["shape_dist_traveled"])
            if not d1 <= km < d2:
                continue
            ratio = round((km - d1) / (d2 - d1), 5)
            dep = timedelta(seconds=seconds(a["departure_time"]))
            arr = timedelta(seconds=seconds(b["arrival_time"]))
            runs = []
            for date in dates[trip["service_id"]]:
                day = midnight(date)
                left, right = int((day + dep).timestamp()), int((day + arr).timestamp())
                if right <= left:  # local clock changes during the journey
                    right = left + int((arr-dep).total_seconds())
                passed = datetime.fromtimestamp(left + (right-left)*ratio, ZONE)
                if start <= passed < end:
                    if line == "109":
                        ska_counts[passed.date()] += 1
                    elif line == "91":
                        counts[passed.date()] += 1
                    runs.append([int(date), left, right])
            if runs:
                route = routes[trip["route_id"]]["route_short_name"]
                number = trip["plk_train_number"] or trip["trip_short_name"].split(" ")[0]
                entry = [trip_id, route, number, trip["trip_headsign"], line,
                         int(a["stop_sequence"]), int(b["stop_sequence"]), ratio, runs]
                if line in ("91", "109"):
                    entry.append(trip["shape_id"])
                (drozdzownia if line == "109" else entries).append(entry)
            break
        else:
            raise ValueError(f"Brak odcinka dla {trip_id}")

    # Prevent broken, incomplete or expired feeds from replacing a good deployment.
    now = datetime.now(ZONE)
    if not start.date() <= now.date() < end.date() - timedelta(days=1):
        raise ValueError("Nieaktualny zakres rozkładu")
    for n in range((end-start).days):
        day = start.date() + timedelta(days=n)
        if counts[day] < 40:
            raise ValueError(f"Podejrzanie mało pociągów {day}: {counts[day]}")
        if ska_counts[day] < 10:
            raise ValueError(f"Sprawdź rozkład w Drożdżowni {day}: {ska_counts[day]} kursów")
    print(f"{start.date()} – {end.date() - timedelta(days=1)}, {sum(counts.values())} kursów, "
          f"{min(counts.values())}–{max(counts.values())} dziennie")
    print("Warianty tras wg przejazdu:", Counter(p[1] for p in positions.values()))
    print(f"Drożdżownia: {sum(ska_counts.values())} kursów, "
          f"{min(ska_counts.values())}–{max(ska_counts.values())} dziennie")
    tracks = map_tracks(feed, positions, drozdzownia + [e for e in entries if e[4] == "91"])
    return dict(version=info["feed_version"], obtained=now.isoformat(timespec="seconds"),
                fromTime=int(start.timestamp()), until=int(end.timestamp()), trips=entries,
                drozdzownia=drozdzownia, tracks=tracks)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--zip", type=Path, help="Local copy of polish_trains.zip")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        path = args.zip or Path(temp) / "gtfs.zip"
        if not args.zip:
            with urlopen(URL, timeout=90) as response:
                path.write_bytes(response.read())
        with ZipFile(path) as feed:
            data = build(feed)
    output = "window.POLLANKI = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    args.out.write_text(output, encoding="utf-8")


if __name__ == "__main__":
    main()
