const {test} = require("node:test");
const assert = require("node:assert/strict");
global.window = globalThis;
require("../web/planner.js");
require("../web/realtime.js");
require("../web/timetable.js");
const { unpack, date, hm, fromLocal, predict, segments, plan } = Planner;
const sample = { fromTime: 0, until: 99999 };
const trips = unpack({trips: [["abc","IC","12","Tarnów","91",1,2,0.25,[[20260101,3600,4000]]]]});

test("łączenie nakładających się i sąsiadujących przejazdów", () => {
  const events = [{start:200,end:600},{start:100,end:300},{start:600,end:610}];
  const result = segments(events, 0, 900);
  assert.deepEqual(result.map(g=>[g.start,g.end,g.trains.length]),[[0,100,0],[100,610,3],[610,900,0]]);
  assert.equal(segments(events,150,590)[0].trains.length,2);
});
test("najwcześniejsza przerwa, czas dojazdu i spójność po upływie minuty", () => {
  const events = [{start:300,end:540},{start:660,end:900}];
  const result = plan(events,sample,0,5);
  assert.equal(result.arrival,1020);
  assert.equal(result.leave,720);
  assert.equal(plan(events,sample,600,5).leave,720);
  assert.equal(plan([],sample,3600,5).leave,3600);
  assert.equal(plan([{start:0,end:3600}],sample,0,0).leave,null);
  assert.equal(plan([],sample,99960,0),null);
  assert.equal(plan([],sample,-60,0),null);
});
test("Kraków niezależnie od strefy telefonu, północ i zmiana czasu", () => {
  const before = Date.parse("2026-01-01T22:56:00Z")/1000;
  assert.equal(hm(before),"23:56");
  assert.equal(hm(plan([], {fromTime:0,until:before+7200},before,8).arrival),"00:04");
  assert.equal(fromLocal("2026-01-02","00:04",before),before+480);
  assert.equal(fromLocal("2026-01-01","21:00",before),null);
  assert.equal(fromLocal("2026-03-29","02:15",before),null);
  assert.equal(fromLocal("2026-07-01","12:30",before),Date.parse("2026-07-01T10:30:00Z")/1000);
  assert.equal(fromLocal("2026-10-25","02:15",Date.parse("2026-10-25T00:30:00Z")/1000),
    Date.parse("2026-10-25T01:15:00Z")/1000);
});
test("opóźnienia stosujemy tylko w dniu kursu, z ważnego komunikatu", () => {
  const u = {stamp:3500,stops:new Map([[1,{departure:{2:3720}}],[2,{arrival:{1:240}}]])};
  const feed = {stamp:3500,updates:new Map([["abc/20260101",u]])};
  assert.equal(trips[0].scheduled,3700);
  assert.equal(predict(trips,feed,3540)[0].pass,3850);
  assert.equal(predict(trips,feed,3801)[0].pass,3700);
  u.canceled = true;
  assert.equal(predict(trips,feed,3530).length,0);
  assert.equal(predict(trips,feed,3900).length,1);
  feed.updates = new Map([["abc/20260102",u]]);
  assert.equal(predict(trips,feed,3530)[0].pass,3700);
});
test("GTFS-RT odczytuje zdarzenia na przystanku i odrzuca urwany komunikat", () => {
  // FeedHeader timestamp=100, trip_id=abc, start_date=20260101, departure delay=12.
  const bytes = Uint8Array.from([10,2,24,100,18,27,26,25,10,15,10,3,97,98,99,26,8,
    ...Buffer.from("20260101"),18,6,8,1,26,2,8,12]);
  const feed = Realtime.parse(bytes, new Set(["abc"]));
  assert.equal(feed.stamp,100);
  assert.equal(predict(trips,feed,110)[0].pass,3712);
  assert.throws(()=>Realtime.parse(bytes.slice(0,-1),new Set()));
});
test("publikowany rozkład obejmuje każdy dzień i daje prawidłowe rekomendacje", () => {
  const all = unpack(POLLANKI);
  const schedule = predict(all,null,0);
  assert.ok(schedule.length > 100);
  const counts = new Map();
  for (const t of schedule) {
    assert.ok(t.left<=t.pass && t.pass<=t.right);
    assert.ok(t.pass>=POLLANKI.fromTime && t.pass<POLLANKI.until);
    assert.ok(t.to && t.number && ["91","100","bocznica"].includes(t.line));
    if (t.line === "91") counts.set(date(t.pass),(counts.get(date(t.pass))||0)+1);
  }
  assert.ok(Math.min(...counts.values())>=40);
  assert.equal(counts.size, Math.round((POLLANKI.until-POLLANKI.fromTime)/86400));
  for (let time=POLLANKI.fromTime;time<POLLANKI.until-4200;time+=1800) {
    const p = plan(schedule,POLLANKI,time,5);
    if (!p.gap) continue;
    assert.ok(p.leave>=time && p.arrival===p.leave+300);
    assert.ok(!schedule.some(t=>t.start<=p.arrival && t.end>p.arrival));
  }
});
