const {test} = require("node:test");
const assert = require("node:assert/strict");
require("../web/train-map.js");
const {bearing,place} = TrainMap;

test("strzałka podąża za kierunkiem trasy przy przejeździe", () => {
  const track = [[50,20,-90],[50.001,20,0],[50.001,20.001,90]];
  assert.equal(bearing(track,-30),0);
  assert.equal(bearing(track,45),90);
  const reverse = track.slice().reverse().map(([lat,lon,d])=>[lat,lon,-d]);
  assert.equal(bearing(reverse,-30),-90);
  assert.equal(bearing(reverse,45),180);
});

test("ikony blisko przejazdu mają osobne miejsca na małym ekranie", () => {
  const size = {x:256,y:275};
  const gate = {x:135,y:130};
  const taken = [gate];
  for (let i=0;i<5;i++) {
    const p = place(gate,taken,size);
    assert.ok(taken.every(q=>Math.hypot(p.x-q.x,p.y-q.y)>=42));
    assert.ok(p.x>=23 && p.x<=size.x-23 && p.y>=23 && p.y<=size.y-30);
    taken.push(p);
  }
  assert.deepEqual(taken[0],{x:135,y:130});
});

test("położenie bez kolizji zostaje bez przesunięcia, a pociąg poza widokiem poza mapą", () => {
  const size = {x:320,y:290};
  for (const point of [{x:110,y:190},{x:-80,y:135}]) {
    assert.deepEqual(place(point,[],size),point);
  }
  const pin = place({x:30,y:46},[],size);
  assert.ok(pin.x>=65 || pin.y>=112);
});
