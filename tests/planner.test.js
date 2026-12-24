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
test("aktualizacje obejmują punktualne kursy, pomijają odwołane i tracą ważność niezależnie od pliku", () => {
  const copy = key => ({...trips[0],key});
  const trains = [copy("new"),copy("old"),copy("plan"),copy("cancel"),{...copy("later"),scheduled:9000}];
  const report = stamp => ({stamp, stops:new Map([[1,{departure:{1:0}}]])});
  const live = {stamp:3500,updates:new Map([
    ["new",report(3500)],["old",report(3400)],["cancel",{stamp:3250,canceled:true}]
  ])};
  const coverage = time => Planner.coverage(predict(trains,live,time),3500,4500,time);
  assert.deepEqual(coverage(3500),{total:3,matched:2,current:1});
  assert.equal(Planner.nextUpdateChange(live,3500),3551);
  assert.deepEqual(coverage(3551),{total:4,matched:2,current:1});
  assert.equal(Planner.nextUpdateChange(live,3551),3591);
  assert.equal(coverage(3590).current,1);
  assert.equal(coverage(3591).current,0);
  assert.equal(coverage(3700).matched,2);
  assert.equal(coverage(3701).matched,1);
  assert.deepEqual(coverage(3801),{total:4,matched:0,current:0});
  assert.deepEqual(Planner.coverage(predict(trains,live,3500),3700,3700,3500),{total:0,matched:0,current:0});
});
test("wiek pliku ogranicza świeżość prognozy, a pomiar ma własny czas", () => {
  const feed = {stamp:3400,updates:new Map([[trips[0].key,{stamp:3500,stops:new Map([[2,{arrival:{1:60}}]])}]])};
  const [prediction] = predict(trips,feed,3500);
  assert.equal(prediction.updated,3400);
  assert.equal(Planner.recent(prediction.updated,3500),false);
  assert.equal(Planner.nextUpdateChange(feed,3500),3591);
  assert.equal(Planner.recent(3410,3500),true);
  assert.equal(Planner.recent(3409,3500),false);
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
test("pozycja GTFS-RT wymaga czasu pomiaru, właściwego kursu i dnia", () => {
  const field = (tag,bytes) => [tag,bytes.length,...bytes];
  const float = n => {const b=Buffer.alloc(4);b.writeFloatLE(n);return [...b];};
  const trip = [...field(10,Buffer.from("abc")),...field(26,Buffer.from("20260101"))];
  const coordinates = [13,...float(50.011),21,...float(20.035)];
  const vehicle = stamp => field(18,field(34,[...field(10,trip),...field(18,coordinates),...stamp]));
  const message = Uint8Array.from([...field(10,[24,120]),...vehicle([40,110]),...vehicle([40,90]),...vehicle([])]);
  const ids = new Set(["abc"]);
  const report = Realtime.parsePositions(message,ids);
  assert.equal(Realtime.parsePositions(message,new Set()).positions.size,0);
  assert.throws(()=>Realtime.parsePositions(message.slice(0,-1),ids));
  assert.equal(report.positions.size,1);
  assert.equal(report.positions.get("abc/20260101").stamp,110);
  const train = {...trips[0],track:[[50.01,20.035,-200],[50.012,20.035,20]]};
  const [position] = Planner.locate([train],report,120);
  assert.equal(position.metres,-90);
  assert.equal(Planner.locate([train],report,411).length,0);
  assert.equal(Planner.locate([{...train,key:"abc/20260102"}],report,120).length,0);
  assert.equal(Planner.trackOffset(train.track,{lat:51,lon:20.035}),null);
});
test("pomiar przy przejeździe może jedynie wydłużyć przedział ryzyka", () => {
  const timetable = [{start:900,end:1020}];
  const p = {stamp:610,metres:-200};
  const traffic = Planner.withApproaches(timetable,[p],670);
  assert.equal(plan(traffic,sample,670,0).leave,1140);
  assert.equal(plan(timetable,sample,670,0).leave,660);
  for (const point of [{...p,metres:250},{...p,metres:-2000},{...p,stamp:490}]) {
    assert.deepEqual(Planner.withApproaches(timetable,[point],670),timetable);
  }
});
test("Drożdżownia ma oddzielny rozkład, obie strony przejazdu i oba kierunki", () => {
  const list = unpack(POLLANKI,"drozdzownia");
  assert.ok(list.length > 0);
  const other = new Set(unpack(POLLANKI).map(t=>t.key));
  const days = new Map(), directions = new Set();
  for (const train of list) {
    assert.equal(train.line,"109");
    assert(!other.has(train.key));
    assert.ok(train.scheduled >= train.left && train.scheduled <= train.right);
    days.set(date(train.scheduled),(days.get(date(train.scheduled))||0)+1);
    const at = Planner.trackOffset(train.track,{lat:50.0110811,lon:20.0352466});
    assert.ok(at != null && Math.abs(at)<=2);
    const platform = Planner.trackOffset(train.track,{lat:50.010433,lon:20.035364});
    if (train.route === "SKA1") directions.add(Math.sign(platform));
  }
  assert.deepEqual(directions,new Set([-1,1]));
  assert.ok(Math.min(...days.values()) >= 10);
  assert.equal(days.size,Math.round((POLLANKI.until-POLLANKI.fromTime)/86400));
});
test("mapa Półłanek ma właściwy punkt zerowy, oba kierunki i pozycje tylko dla własnych kursów", () => {
  const trains = unpack(POLLANKI).filter(t=>t.line==="91");
  const crossing = {lat:50.020314,lon:20.037328};
  const station = {lat:50.021221,lon:20.029678};
  const directions = new Set();
  for (const track of new Set(trains.map(t=>t.track))) {
    assert.ok(track && track[0][2] < 0 && track.at(-1)[2] > 0);
    assert.ok(track.every(p=>Math.abs(p[2])<=75000));
    const offset = Planner.trackOffset(track,crossing);
    assert.ok(offset != null && Math.abs(offset)<=2);
    const atStation = Planner.trackOffset(track,station);
    assert.ok(Math.abs(atStation)>400 && Math.abs(atStation)<700);
    directions.add(Math.sign(atStation));
  }
  assert.deepEqual(directions,new Set([-1,1]));
  const train = trains.find(t=>Planner.trackOffset(t.track,station)<0);
  const time = train.scheduled;
  const feed = {stamp:time,positions:new Map([[train.key,{...station,stamp:time-60}]])};
  const points = Planner.locate(trains,feed,time);
  assert.equal(points.length,1);
  assert.equal(Planner.locate(unpack(POLLANKI,"drozdzownia"),feed,time).length,0);
  assert.equal(Planner.withApproaches([],points,time).length,1);
  assert.equal(Planner.withApproaches([],points,time+120).length,0);
  assert.equal(Planner.locate(trains,feed,time+241).length,0);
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
