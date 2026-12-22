// Only the GTFS-Realtime fields needed for TripUpdate and VehiclePosition. Fields follow
// https://github.com/google/transit/blob/master/gtfs-realtime/proto/gtfs-realtime.proto
globalThis.Realtime = (() => {
  const url = "https://data.odt.org.pl/gtfs/rt/polish-trains-trip-updates.pb";
  const vehiclesUrl = "https://data.odt.org.pl/gtfs/rt/polish-trains-vehicle-positions.pb";
  const decoder = new TextDecoder();

  function* fields(data) {
    let pos = 0;
    function integer() {
      let n = 0;
      for (let shift = 0; shift < 70 && pos < data.length; shift += 7) {
        const byte = data[pos++];
        // Only epoch seconds and int32 fields are used. Preserve low bits for negative delays.
        if (shift <= 35) n += (byte & 127) * 2 ** shift;
        if (!(byte & 128)) return n;
      }
      throw new Error("Niepełna liczba protobuf");
    }
    while (pos < data.length) {
      const tag = integer(), number = tag >>> 3, wire = tag & 7;
      if (!number) throw new Error("Nieznane pole");
      if (wire === 0) {
        yield [number, integer()];
        continue;
      }
      const size = wire === 2 ? integer() : wire === 1 ? 8 : wire === 5 ? 4 : -1;
      if (size < 0 || pos + size > data.length) throw new Error("Błędny format protobuf");
      if (wire === 2) yield [number, data.subarray(pos, pos + size)];
      if (wire === 5) yield [number, new DataView(data.buffer, data.byteOffset+pos, 4).getFloat32(0,true)];
      pos += size;
    }
  }

  function record(data) {
    return Object.fromEntries(fields(data));
  }

  function parse(bytes, ids) {
    let stamp = 0;
    const updates = new Map();
    for (const [field, data] of fields(bytes)) {
      if (field === 1) {
        const header = record(data);
        if (header[2]) throw new Error("Niepełny zbiór GTFS-RT");
        stamp = header[3];
      }
      if (field !== 2) continue;
      const entity = record(data);
      if (entity[2] || !entity[3]) continue;
      const meta = record(entity[3]);
      if (!meta[1]) continue;
      const trip = record(meta[1]);
      const id = decoder.decode(trip[1]);
      if (!ids.has(id)) continue;
      const date = decoder.decode(trip[3]);
      if (!/^\d{8}$/.test(date)) continue;
      const stops = new Map();
      for (const [key, value] of fields(entity[3])) {
        if (key !== 2) continue;
        const stop = record(value);
        if (stop[5] === 2 || stop[1] == null) continue;
        stops.set(stop[1], {
          arrival: stop[2] && record(stop[2]),
          departure: stop[3] && record(stop[3])
        });
      }
      updates.set(id + "/" + date, {
        canceled: [3, 7].includes(trip[4]), stops, stamp: meta[4] || stamp
      });
    }
    if (!stamp) throw new Error("Brak czasu GTFS-RT");
    return { stamp, updates };
  }

  function parsePositions(bytes, ids) {
    let stamp = 0;
    const positions = new Map();
    for (const [field, data] of fields(bytes)) {
      if (field === 1) {
        const header = record(data);
        if (header[2]) throw new Error("Niepełny zbiór GTFS-RT");
        stamp = header[3];
      }
      if (field !== 2) continue;
      const entity = record(data);
      if (entity[2] || !entity[4]) continue;
      const v = record(entity[4]);
      // The feed may be new even when the observation is minutes old.
      if (!v[1] || !v[2] || !Number.isInteger(v[5])) continue;
      const trip = record(v[1]);
      const id = decoder.decode(trip[1]), date = decoder.decode(trip[3]);
      if (!ids.has(id) || !/^\d{8}$/.test(date) || (trip[4] ?? 0) !== 0) continue;
      const {1:lat, 2:lon} = record(v[2]);
      if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) continue;
      const key = id + "/" + date;
      if ((positions.get(key)?.stamp ?? 0) < v[5]) positions.set(key,{lat,lon,stamp:v[5]});
    }
    if (!stamp) throw new Error("Brak czasu GTFS-RT");
    return { stamp, positions };
  }

  async function request(url, ids, decode) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: controller.signal
      });
      if (!response.ok) throw new Error("GTFS-RT HTTP " + response.status);
      return decode(new Uint8Array(await response.arrayBuffer()), ids);
    } finally {
      clearTimeout(timer);
    }
  }

  const load = ids => request(url,ids,parse);
  const loadPositions = ids => request(vehiclesUrl,ids,parsePositions);
  return { load, parse, loadPositions, parsePositions };
})();
