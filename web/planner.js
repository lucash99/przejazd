globalThis.Planner = (() => {
  const zone = "Europe/Warsaw";
  const dateFormat = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit"
  });
  const hourFormat = new Intl.DateTimeFormat("pl-PL", {
    timeZone: zone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit"
  });
  const date = sec => dateFormat.format(sec * 1000);
  const clock = sec => hourFormat.format(sec * 1000);
  const hm = sec => clock(sec).slice(0, 5);
  const minute = sec => Math.floor(sec / 60) * 60;
  const recentAge = 90, maxAge = 300;
  const fresh = (stamp, now) => stamp >= now - maxAge && stamp <= now + 60;
  const recent = (stamp, now) => stamp >= now - recentAge && stamp <= now + 60;

  // Keep the selected wall time in Kraków even when the phone is set to another zone.
  function fromLocal(day, time, now) {
    const utc = Date.parse(day + "T" + time + ":00Z") / 1000;
    if (!Number.isFinite(utc)) return null;
    return [utc - 7200, utc - 3600].find(s =>
      s >= minute(now) && date(s) === day && hm(s) === time
    ) ?? null;
  }

  function unpack(data, site = "pollanki") {
    const table = site === "drozdzownia" ? data.drozdzownia : data.trips;
    return (table || []).flatMap(([id, route, number, to, line, prev, next, ratio, dates, shape]) =>
      dates.map(([day, left, right]) => ({
        id, key: id + "/" + day, route, number, to, line, prev, next, ratio, left, right,
        track: data.tracks?.[shape],
        scheduled: Math.round(left + (right-left)*ratio)
      }))
    ).sort((a, b) => a.scheduled - b.scheduled);
  }

  // Each track follows the direction of this particular service. Negative offsets
  // are before the crossing. Discard points too far from the route to place reliably.
  function trackOffset(track, point) {
    let best = 100 ** 2, offset = null;
    for (let i=1; i<track.length; i++) {
      const [lat,lon,from] = track[i-1], [lat2,lon2,to] = track[i];
      const dx = (lon2-lon)*71500, dy = (lat2-lat)*111200;
      const px = (point.lon-lon)*71500, py = (point.lat-lat)*111200;
      const length2 = dx*dx + dy*dy;
      if (!length2) continue;
      const f = Math.max(0, Math.min(1, (px*dx+py*dy)/length2));
      const distance2 = (px-f*dx)**2 + (py-f*dy)**2;
      if (distance2 < best) {
        best = distance2;
        offset = Math.round(from + f*(to-from));
      }
    }
    return offset;
  }

  function locate(trains, feed, time) {
    if (!fresh(feed?.stamp, time)) return [];
    const result = [];
    for (const train of trains) {
      const point = feed.positions.get(train.key);
      if (!train.track || !point || point.stamp > time || !fresh(point.stamp, time)) continue;
      const metres = trackOffset(train.track,point);
      if (metres != null) result.push({...point, train, metres});
    }
    return result.sort((a,b) => Math.abs(a.metres)-Math.abs(b.metres));
  }

  function withApproaches(trains, positions, time) {
    // A recent observation nearby can only add to the possible wait. Never infer
    // that a gate is open from a train's location or extrapolate a stale speed.
    const extra = [];
    for (const {stamp,metres} of positions) {
      if (metres < -1250 || metres > 100 || time < stamp || time-stamp >= 180) continue;
      extra.push({start:minute(stamp), end:Math.ceil(stamp/60)*60+180});
    }
    return extra.length ? trains.concat(extra) : trains;
  }

  function deviation(event, expected) {
    if (!event) return null;
    const seconds = event[2] != null ? event[2] - expected : event[1] != null ? event[1] | 0 : null;
    return seconds != null && seconds >= -1800 && seconds <= 43200 ? seconds : null;
  }

  function predict(trains, live, now) {
    const reports = fresh(live?.stamp, now) && live.updates;
    const result = [];
    for (const t of trains) {
      const report = reports && reports.get(t.key);
      let adjustment = 0, matched = false;
      if (report && fresh(report.stamp, now)) {
        if (report.canceled) continue;
        const before = deviation(report.stops.get(t.prev)?.departure, t.left);
        const after = deviation(report.stops.get(t.next)?.arrival, t.right);
        matched = before != null || after != null;
        if (matched) adjustment = Math.round((before ?? after)*(1-t.ratio) + (after ?? before)*t.ratio);
      }
      const pass = t.scheduled + adjustment;
      // Wider planning margin for express trains without a nearby stop.
      const extra = t.right - t.left > 300 ? 60 : 0;
      const centre = Math.round(pass/60)*60;
      result.push({ ...t, pass, centre, adjustment, matched,
        updated: matched ? Math.min(live.stamp,report.stamp) : null,
        start: centre - 180 - extra, end: centre + 120 + extra });
    }
    return result.sort((a, b) => a.pass - b.pass);
  }

  // Count actual services in the planning window, never extra proximity intervals.
  function coverage(predictions, from, until, time) {
    let total = 0, matched = 0, current = 0;
    if (until <= from) return {total,matched,current};
    for (const t of predictions) {
      if (t.end <= from || t.start >= until) continue;
      total++;
      if (t.matched && fresh(t.updated,time)) {
        matched++;
        if (recent(t.updated,time)) current++;
      }
    }
    return {total, matched, current};
  }

  // Reclassify or expire individual reports even between refreshes, including
  // canceled services that are absent from the current predictions.
  function nextUpdateChange(feed, time) {
    let next = Infinity;
    if (!feed) return next;
    function consider(stamp) {
      if (recent(stamp,time)) next = Math.min(next,stamp+recentAge+1);
      else if (fresh(stamp,time)) next = Math.min(next,stamp+maxAge+1);
    }
    consider(feed.stamp);
    for (const report of feed.updates.values()) consider(report.stamp);
    return next;
  }

  // Intervals are half-open. Clip and merge before evaluating gaps between trains.
  function segments(trains, from, until) {
    const result = [];
    let cursor = from;
    for (const train of trains.filter(t => t.end > from && t.start < until).sort((a,b) => a.start-b.start)) {
      const start = Math.max(train.start, from), end = Math.min(train.end, until);
      if (cursor < start) result.push({ start: cursor, end: start, trains: [] });
      const last = result[result.length-1];
      if (last?.trains.length && start <= last.end) {
        last.end = Math.max(last.end, end);
        last.trains.push(train);
      } else {
        result.push({ start, end, trains: [train] });
      }
      cursor = Math.max(cursor, end);
    }
    if (cursor < until) result.push({ start: cursor, end: until, trains: [] });
    return result;
  }

  function plan(trains, data, earliest, travel, hours = 1) {
    const start = minute(earliest) + travel*60;
    // Leave room for a train just outside the published range.
    const end = Math.min(start + hours*3600, data.until - 300);
    if (start < data.fromTime || end - start < 180) return null;
    const gaps = options(trains, start, end);
    const gap = gaps[0];
    const arrival = gap?.target ?? null;
    return { start, end, gap, gaps, arrival, leave: arrival == null ? null : arrival - travel*60 };
  }

  function options(trains, start, end) {
    // Include the previous two minutes so a refresh doesn't move our recommendation
    // earlier just as a group of trains leaves the displayed time range.
    const gaps = segments(trains, start-120, end);
    return gaps.filter(g => !g.trains.length && g.end-Math.max(start,g.start) >= 180).map(g => {
      const buffer = Math.min(120, g.end-g.start-180);
      return { ...g, target: Math.max(start,g.start+buffer) };
    });
  }

  return { date, clock, hm, minute, fresh, recent, fromLocal, unpack, predict, coverage, segments, options, plan,
    trackOffset, locate, withApproaches, nextUpdateChange, recentAge, maxAge };
})();
