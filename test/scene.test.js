import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import path from 'node:path';
import { plan, drawScene, mount, sunTimes, moonPhase, toInstant, fromOpenMeteo } from '../src/weather-scene.js';

const MIN = 60_000;
const near = (actual, expected, minutes, what) =>
  assert.ok(Math.abs(actual - expected) <= minutes * MIN, `${what}: ${new Date(actual).toISOString()} vs ${new Date(expected).toISOString()}`);
const half = () => 0.5;
const LVIV = { lat: 49.84, lon: 24.03, utcOffset: 7200 };
const SYDNEY = { lat: -33.87, lon: 151.21, utcOffset: 39600 };
const TROMSO = { lat: 69.65, lon: 18.96, utcOffset: 3600 };

// the few DOM parts drawScene, mount and the element use, so they run here without a browser;
// `builds` counts replaceChildren, which drawScene calls once per build
const fakeNode = (props = {}) => ({
  className: '', innerHTML: '', style: {}, children: [], anims: [], builds: 0, clientWidth: 0, clientHeight: 0,
  attrs: {}, setAttribute(name, value) { this.attrs[name] = value; }, removeAttribute(name) { delete this.attrs[name]; },
  append(child) { this.children.push(child); },
  replaceChildren() { this.children = []; this.builds++; },
  animate(frames) {
    const a = { frames, effect: { target: this }, playState: 'running', play() { a.playState = 'running'; }, pause() { a.playState = 'paused'; }, cancel() { a.playState = 'idle'; } };
    this.anims.push(a);
    return a;
  },
  getAnimations() { return [...this.anims, ...this.children.flatMap((c) => c.getAnimations())]; },
  getRootNode: () => ({}),
  ...props,
});
const parts = (node, cls) => node.children.flatMap((c) => [...(c.className.split(' ').includes(cls) ? [c] : []), ...parts(c, cls)]);
const useDom = (t) => {
  const fakes = {
    document: { createElement: () => fakeNode(), hidden: false, addEventListener() {}, removeEventListener() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    ResizeObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { observe() {} disconnect() {} },
  };
  Object.assign(globalThis, fakes);
  const cleanups = []; // a scene's destroy needs the fakes, so it runs before they go
  t.after(() => {
    for (const end of cleanups) end();
    for (const name of Object.keys(fakes)) delete globalThis[name];
  });
  return cleanups;
};

test('sunTimes: Lviv and Sydney match published times; Tromso has polar night and polar day', () => {
  const lviv = sunTimes(Date.UTC(2026, 11, 6, 12), LVIV.lat, LVIV.lon);
  near(lviv.rise, Date.UTC(2026, 11, 6, 6, 6), 3, 'Lviv sunrise');
  near(lviv.set, Date.UTC(2026, 11, 6, 14, 23), 3, 'Lviv sunset');
  const sydney = sunTimes(Date.UTC(2026, 11, 21, 3), SYDNEY.lat, SYDNEY.lon);
  near(sydney.rise, Date.UTC(2026, 11, 20, 18, 41), 6, 'Sydney sunrise');
  near(sydney.set, Date.UTC(2026, 11, 21, 9, 5), 6, 'Sydney sunset');
  assert.equal(sunTimes(Date.UTC(2026, 11, 21, 11), TROMSO.lat, TROMSO.lon).polar, 'night');
  assert.equal(sunTimes(Date.UTC(2026, 5, 21, 11), TROMSO.lat, TROMSO.lon).polar, 'day');
});

test('moonPhase: a known full moon and new moon', () => {
  assert.ok(Math.abs(moonPhase(Date.UTC(2024, 0, 25, 17, 54)) - 0.5) < 0.03, 'full moon 25 Jan 2024');
  const p = moonPhase(Date.UTC(2024, 1, 9, 22, 59));
  assert.ok(p < 0.03 || p > 0.97, 'new moon 9 Feb 2024');
});

test('toInstant: Date, unix seconds and ms, zoned ISO, local clock times on the place clock', () => {
  const ref = Date.UTC(2026, 11, 6, 12);
  assert.equal(toInstant(new Date(ref)), ref);
  assert.equal(toInstant(ref / 1000), ref);
  assert.equal(toInstant(ref), ref);
  assert.equal(toInstant('2026-12-06T12:00:00Z'), ref);
  assert.equal(toInstant('2026-12-06T14:00', 0, 7200), ref);
  assert.equal(toInstant('14:00', ref, 7200), ref, 'the date comes from ref');
  assert.equal(toInstant('', ref), null);
  assert.equal(toInstant('soon', ref), null);
});

test('plan: dawn, day, dusk and night from given sunrise and sunset', () => {
  const phase = (time) => plan({ ...LVIV, code: 0, sunrise: '2026-12-06T08:06', sunset: '2026-12-06T16:23', time: `2026-12-06T${time}` }, {}, half).phase;
  assert.equal(phase('08:20'), 'dawn');
  assert.equal(phase('12:00'), 'day');
  assert.equal(phase('16:40'), 'dusk');
  assert.equal(phase('19:00'), 'night');
  assert.equal(phase('03:00'), 'night');
});

test('plan: sunrise and sunset worked out when not given; polar night shows the moon at noon', () => {
  assert.equal(plan({ ...LVIV, time: '2026-12-06T12:00' }, {}, half).phase, 'day');
  assert.equal(plan({ ...LVIV, time: '2026-12-06T20:00' }, {}, half).body.kind, 'moon');
  const polar = plan({ ...TROMSO, code: 0, time: '2026-12-21T12:00' }, {}, half);
  assert.equal(polar.phase, 'night');
  assert.equal(polar.body.kind, 'moon');
});

test('plan: the noon sun stands higher in June than in December', () => {
  const y = (month) => plan({ ...LVIV, code: 0, time: `2026-${month}-15T12:15` }, {}, half).body.y;
  assert.ok(y('06') < y('12'));
});

test('plan: the southern hemisphere has its own seasons and sees the moon mirrored', () => {
  assert.equal(plan({ ...LVIV, time: '2026-12-25T13:00' }, {}, half).season, 'winter');
  assert.equal(plan({ ...SYDNEY, time: '2026-12-25T13:00' }, {}, half).season, 'summer');
  assert.equal(plan({ ...SYDNEY, time: '2026-12-25T23:30' }, {}, half).body.mirror, true);
  assert.equal(plan({ ...LVIV, time: '2026-12-25T23:30' }, {}, half).body.mirror, false);
});

test('plan: the scene faces the equator: the sun and the wind go the way they look from there', () => {
  const x = (place, time) => plan({ ...place, code: 0, time }, {}, half).body.x;
  assert.ok(x(LVIV, '2026-06-15T09:00') < x(LVIV, '2026-06-15T17:00')); // facing south, the east is on the left
  assert.ok(x(SYDNEY, '2026-12-15T09:00') > x(SYDNEY, '2026-12-15T17:00'));
  const side = (place, windDirection) => plan({ ...place, wind: 30, windDirection }, {}, half).sign;
  assert.deepEqual([side(LVIV, 270), side(LVIV, 90)], [-1, 1]);
  assert.deepEqual([side(SYDNEY, 270), side(SYDNEY, 90)], [1, -1]);
});

test('plan: counts grow with the size and never reach zero for what is there', () => {
  const rain = (width, height) => plan({ ...LVIV, code: 63, time: '2026-10-10T12:00' }, { width, height }, half);
  const small = rain(100, 60);
  const card = rain(290, 128);
  const wide = rain(870, 384);
  assert.equal(card.precip.count, 24);
  assert.ok(small.precip.count >= 1 && small.precip.count < card.precip.count);
  assert.ok(wide.precip.count > card.precip.count);
  assert.ok(wide.clouds > card.clouds && small.clouds >= 1);
});

test('plan: storm with hail, freezing rain, fog, heat, frost, autumn leaves, fireflies, winter snow on the ground', () => {
  const base = { ...LVIV, temp: 10, wind: 10, time: '2026-10-10T12:00' };
  const storm = plan({ ...base, code: 96 }, {}, half);
  assert.deepEqual([storm.thunder, storm.hail, storm.precip.kind, storm.precip.level], [true, true, 'rain', 3]);
  assert.equal(plan({ ...base, code: 66 }, {}, half).frost, 3);
  assert.ok(plan({ ...base, code: 45 }, {}, half).fog > 0);
  assert.equal(plan({ ...base, code: 0, temp: 30 }, {}, half).heat, true);
  assert.equal(plan({ ...base, code: 1, temp: -16 }, {}, half).frost, 6);
  assert.deepEqual(plan({ ...base, code: 1 }, {}, half).extra, { kind: 'leaves', count: 4 });
  assert.deepEqual(plan({ ...LVIV, code: 0, temp: 20, time: '2026-07-15T23:30' }, {}, half).extra, { kind: 'fireflies', count: 7 });
  assert.equal(plan({ ...LVIV, temp: -2, code: 73, time: '2026-12-06T12:00' }, {}, half).drifts, true);
});

test('plan: a glow at dawn and dusk under an open sky, rings where rain lands, a shooting star on a clear night', () => {
  const at = (time, code) => plan({ ...LVIV, code, time, sunrise: '2026-12-06T08:06', sunset: '2026-12-06T16:23' }, {}, half);
  assert.deepEqual([at('2026-12-06T08:06', 0).glow, at('2026-12-06T16:23', 2).glow], [true, true]);
  assert.deepEqual([at('2026-12-06T08:06', 3).glow, at('2026-12-06T08:06', 45).glow, at('2026-12-06T12:00', 0).glow], [false, false, false]);
  assert.deepEqual([63, 53, 73, 0].map((code) => at('2026-12-06T12:00', code).ripples), [6, 2, 0, 0]);
  assert.equal(at('2026-12-06T23:30', 0).meteor, true);
  assert.deepEqual([at('2026-12-06T23:30', 2).meteor, at('2026-12-06T23:30', 45).meteor, at('2026-12-06T12:00', 0).meteor], [false, false, false]);
});

test('fromOpenMeteo: the fields of a forecast response', () => {
  const r = {
    latitude: 49.84, longitude: 24.03, utc_offset_seconds: 7200,
    current: { time: '2026-12-06T17:45', temperature_2m: -0.3, wind_speed_10m: 7.6, wind_direction_10m: 250, weather_code: 3 },
    daily: { sunrise: ['2026-12-06T08:06'], sunset: ['2026-12-06T16:23'] },
  };
  assert.deepEqual(fromOpenMeteo(r), {
    temp: -0.3, wind: 7.6, windDirection: 250, code: 3, sunrise: '2026-12-06T08:06', sunset: '2026-12-06T16:23',
    lat: 49.84, lon: 24.03, utcOffset: 7200,
  });
});

test('plan: with nothing given, a clear sky at this moment; weather adds to it; a bad time means now', () => {
  const bare = plan({}, {}, half);
  assert.equal(bare.clouds, 0);
  assert.equal(bare.precip, null);
  assert.ok(plan({ code: 2 }, {}, half).clouds > 0);
  for (const time of ['2026-13-45T10:00Z', NaN, new Date('x'), 'soon']) {
    assert.equal(toInstant(time), null, String(time));
    const p = plan({ time }, {}, half);
    assert.ok(Number.isFinite(p.body.x) && Number.isFinite(p.body.y) && p.season, String(time));
    mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 6, 15, 10) });
    try {
      const pinned = plan({ ...LVIV, time }, {}, half);
      assert.deepEqual([pinned.season, pinned.phase, pinned.hour], ['summer', 'day', 12], String(time));
    } finally {
      mock.timers.reset();
    }
  }
});

test('plan: given sunrise and sunset count on their own day only; the next day uses worked-out times', () => {
  const given = { ...LVIV, sunrise: '2026-12-06T08:06', sunset: '2026-12-06T16:23' };
  assert.equal(plan({ ...given, time: '2026-12-07T12:00' }, {}, half).phase, 'day');
  assert.equal(plan({ ...given, time: '2026-12-07T01:00' }, {}, half).phase, 'night');
  assert.equal(plan({ ...given, time: '2026-12-13T12:00' }, {}, half).phase, 'day');
});

test('plan: a wind direction that is not a number blows to a random side', () => {
  assert.equal(plan({ ...LVIV, wind: 30, windDirection: NaN }, {}, () => 0.9).sign, 1);
  assert.equal(plan({ ...LVIV, wind: 30, windDirection: NaN }, {}, () => 0.1).sign, -1);
});

test('toInstant: unix seconds or ms as a string of digits, as an attribute gives them', () => {
  assert.equal(toInstant('1765000000'), 1765000000000);
  assert.equal(toInstant(' 1765000000000 '), 1765000000000);
});

test('element: importing it without a DOM does not throw; attributes become conditions', async () => {
  const { WeatherSceneElement } = await import('../src/element.js');
  const attrs = { 'wind-direction': '270', 'utc-offset': '7200', code: ' ', time: '' };
  const el = new WeatherSceneElement();
  el.getAttribute = (name) => attrs[name] ?? null;
  const c = el.conditions();
  assert.deepEqual([c.windDirection, c.utcOffset, c.code, c.temp, c.time, c.sunrise], [270, 7200, undefined, undefined, '', undefined]);
});

test('demo server: a folder without its slash redirects; nothing outside demo/ and src/ is served', async (t) => {
  const server = spawn(process.execPath, [path.join(import.meta.dirname, '../scripts/serve.js')], { env: { ...process.env, PORT: '0' } });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, 'data');
  const base = String(line).match(/http:\S+/)[0];
  const get = async (url) => {
    const r = await fetch(new URL(url, base), { redirect: 'manual' });
    return [r.status, r.headers.get('location')];
  };
  assert.deepEqual(await get('/'), [302, '/demo/']);
  assert.deepEqual(await get('/demo'), [302, '/demo/']);
  assert.deepEqual(await get('/src/element.js'), [200, null]);
  const status = await new Promise((resolve, reject) => { http.get(`${base.slice(0, -1)}//`, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject); });
  assert.equal(status, 400);
  for (const url of ['/.git/config', '/demo-x', '/demo/..%2fpackage.json']) assert.deepEqual(await get(url), [403, null], url);
});

test('drawScene: rings by rain strength, a glow at a clear dawn, a shooting star on a clear night, nothing at size 0', (t) => {
  useDom(t);
  const scene = (c) => {
    const el = fakeNode({ clientWidth: 290, clientHeight: 128 });
    drawScene(el, { ...LVIV, ...c }, { random: half });
    return el;
  };
  assert.deepEqual([61, 63, 65].map((code) => parts(scene({ code, time: '2026-12-06T12:00' }), 'ws-ring').length), [4, 6, 8]);
  const dawn = { sunrise: '2026-12-06T08:06', sunset: '2026-12-06T16:23', time: '2026-12-06T08:06' };
  assert.deepEqual([0, 3].map((code) => parts(scene({ ...dawn, code }), 'ws-glow').length), [1, 0]);
  const meteors = parts(scene({ code: 0, time: '2026-12-06T23:30' }), 'ws-meteor');
  assert.deepEqual([meteors.length, meteors[0].anims.length], [1, 1]);
  const empty = fakeNode();
  empty.append(fakeNode());
  assert.equal(drawScene(empty, LVIV), null);
  assert.equal(empty.children.length, 1);
});

test('mount: builds again only when the picture changes; pause, play and destroy', (t) => {
  const cleanups = useDom(t);
  const el = fakeNode({ clientWidth: 290, clientHeight: 128 });
  const scene = mount(el, { ...LVIV, code: 61, time: '2026-12-06T12:00' });
  cleanups.push(() => scene.destroy());
  assert.deepEqual([el.builds, 'data-ws' in el.attrs], [1, true]);
  scene.update({ temp: 11 }); // nothing drawn depends on 10 C against 11 C
  assert.equal(el.builds, 1);
  scene.update({ code: 65 });
  assert.equal(el.builds, 2);
  scene.pause();
  assert.ok(el.getAnimations().every((a) => a.playState === 'paused'));
  scene.play();
  assert.ok(el.getAnimations().every((a) => a.playState === 'running'));
  scene.destroy();
  assert.deepEqual([el.children.length, 'data-ws' in el.attrs], [0, false]);
});

test('element: attributes changed one after another in one task build the scene once', async (t) => {
  const cleanups = useDom(t);
  const { WeatherSceneElement } = await import('../src/element.js');
  const attrs = { lat: '49.84', lon: '24.03', 'utc-offset': '7200', code: '0', time: '2026-12-06T12:00' };
  const el = Object.assign(new WeatherSceneElement(), fakeNode({ clientWidth: 290, clientHeight: 128 }), { getAttribute: (name) => attrs[name] ?? null });
  el.connectedCallback();
  cleanups.push(() => el.disconnectedCallback());
  assert.equal(el.builds, 1);
  for (const [name, value] of [['code', '63'], ['wind', '30'], ['temp', '30']]) {
    attrs[name] = value;
    el.attributeChangedCallback();
  }
  assert.equal(el.builds, 1);
  await Promise.resolve();
  assert.equal(el.builds, 2);
  assert.equal(parts(el, 'ws-ring').length, 6);
});

test('update: a new date, place or first wind direction is drawn; a small move is not', (t) => {
  const cleanups = useDom(t);
  const builds = (from, to) => {
    const el = fakeNode({ clientWidth: 290, clientHeight: 128 });
    const scene = mount(el, { ...LVIV, code: 0, time: '2026-12-06T12:00', ...from });
    cleanups.push(() => scene.destroy());
    scene.update(to);
    return el.builds;
  };
  assert.equal(builds({ time: '2026-12-09T23:00' }, { time: '2026-12-23T23:00' }), 2, 'the moon phase');
  assert.equal(builds({}, { lat: 30.04, lon: 31.24 }), 2, 'the height of the sun');
  assert.equal(builds({ code: 2, wind: 10 }, { windDirection: 90 }), 2, 'the first wind direction');
  assert.equal(builds({ time: '2026-12-06T13:00' }, { time: '2026-12-06T13:45' }), 2, 'the same hour');
  assert.equal(builds({}, { lat: 50.45, lon: 30.52 }), 2, 'a near city');
  assert.equal(builds({}, { lat: 49.8402, lon: 24.0303 }), 1, 'a small move');
});

test('the page keeps its own animations on the element', (t) => {
  const cleanups = useDom(t);
  const el = fakeNode({ clientWidth: 290, clientHeight: 128 });
  const own = el.animate();
  const scene = mount(el, { ...LVIV, code: 61, time: '2026-12-06T12:00' });
  cleanups.push(() => scene.destroy());
  scene.pause();
  scene.redraw();
  scene.destroy();
  assert.equal(own.playState, 'running');
});

test('plan: a clock-time sunset after midnight keeps the day a day', () => {
  const REYKJAVIK = { lat: 64.15, lon: -21.94, utcOffset: 0, code: 0 };
  for (const [sunrise, sunset] of [['02:54', '00:03'], ['02:55', '00:04'], ['02:57', '00:02']]) {
    const phase = (time) => plan({ ...REYKJAVIK, sunrise, sunset, time: `2026-06-21T${time}` }, {}, half).phase;
    assert.deepEqual(['00:01', '01:30', '02:50', '06:00', '13:00', '22:00', '23:50'].map(phase), ['dusk', 'night', 'dawn', 'day', 'day', 'day', 'dusk'], `${sunrise} ${sunset}`);
  }
});

test('plan: the equal or 24 h apart times a forecast gives for a polar night and day', () => {
  const night = { ...TROMSO, code: 0, sunrise: '2026-12-25T00:00', sunset: '2026-12-25T00:00' };
  const day = { ...TROMSO, code: 0, sunrise: '2026-06-21T00:00', sunset: '2026-06-22T00:00' };
  for (const time of ['00:00', '00:20', '12:00', '23:50']) {
    const [n, d] = [plan({ ...night, time: `2026-12-25T${time}` }, {}, half), plan({ ...day, time: `2026-06-21T${time}` }, {}, half)];
    assert.deepEqual([n.phase, d.phase], ['night', 'day'], time);
    assert.ok([n.body.x, n.body.y, d.body.x, d.body.y].every(Number.isFinite), time);
  }
});

test('toInstant: an hour-only zone counts; what it does not understand is null', () => {
  const ref = Date.UTC(2026, 11, 6, 12);
  for (const s of ['2026-12-06T12:00+00', '2026-12-06 12:00:00+00', '2026-12-06T14:00+02', '2026-12-06T14:00:00.000+0200', '2026-12-06T12:00Z', '2026-12-06T14:00:00+02:00[Europe/Kyiv]']) assert.equal(toInstant(s, ref, -18000), ref, s);
  for (const v of ['04:17 PM', '25:99', '12:75', '2026-12-06', 1.79e18, '99999999999999999999']) assert.equal(toInstant(v, ref, 7200), null, String(v));
});

test('mount: an option passed as undefined means its default', (t) => {
  const cleanups = useDom(t);
  const el = fakeNode({ clientWidth: 290, clientHeight: 128 });
  const scene = mount(el, { ...LVIV, code: 61, time: '2026-12-06T12:00' }, { motion: undefined, random: undefined });
  cleanups.push(() => scene.destroy());
  assert.ok(el.getAnimations().every((a) => a.playState === 'running'));
});

test('plan: fog hides the stars, the rays and the birds', () => {
  const fog = (time) => plan({ ...LVIV, code: 45, time }, {}, half);
  assert.equal(fog('2026-12-06T23:00').stars, 0);
  assert.deepEqual([fog('2026-07-15T13:00').rays, fog('2026-07-15T13:00').extra], [0, null]);
});

test('mount: an error in the first draw leaves no clock running', (t) => {
  useDom(t);
  const started = t.mock.method(globalThis, 'setInterval');
  const el = fakeNode({ clientWidth: 290, clientHeight: 128, replaceChildren() { throw new Error('broken'); } });
  assert.throws(() => mount(el, LVIV), /broken/);
  assert.equal(started.mock.callCount(), 0);
});

test('drawScene: every weather layer makes its parts, with no NaN in a part', (t) => {
  useDom(t);
  const layers = {
    'ws-bolt': { code: 95 }, 'ws-hail': { code: 96 }, 'ws-flake': { code: 73, temp: -3 }, 'ws-fog': { code: 45 }, 'ws-frost': { code: 0, temp: -16 },
    'ws-drop': { code: 55 }, 'ws-streak': { code: 0, wind: 40 }, 'ws-haze': { code: 0, temp: 30 }, 'ws-leaf': { code: 1, time: '2026-10-10T12:00' },
    'ws-bird': { code: 0, time: '2026-07-15T12:00' }, 'ws-firefly': { code: 0, temp: 20, time: '2026-07-15T23:30' },
  };
  const snowy = fakeNode({ clientWidth: 290, clientHeight: 128 });
  drawScene(snowy, { ...LVIV, time: '2026-12-06T12:00', code: 73, temp: -3 });
  assert.match(parts(snowy, 'ws-ground')[0].innerHTML, /ws-drift/);
  const all = (node) => [node, ...node.children.flatMap(all)];
  for (const [cls, c] of Object.entries(layers)) for (const motion of [true, false]) {
    const el = fakeNode({ clientWidth: 290, clientHeight: 128 });
    drawScene(el, { ...LVIV, time: '2026-12-06T12:00', ...c }, { motion });
    assert.ok(parts(el, cls).length > 0, cls);
    for (const node of all(el)) assert.doesNotMatch(`${node.innerHTML} ${node.style.transform ?? ''} ${node.anims.flatMap((a) => a.frames.flatMap((f) => Object.values(f))).join(' ')}`, /NaN|undefined/, cls);
  }
});

test('mount: the clock, a resize, scrolling away and reduced motion', (t) => {
  const cleanups = useDom(t);
  const seen = {};
  const observer = (name) => class { constructor(fn) { seen[name] = fn; } observe() {} disconnect() {} };
  Object.assign(globalThis, { ResizeObserver: observer('resize'), IntersectionObserver: observer('view'), matchMedia: () => seen.media });
  seen.media = { matches: false, addEventListener: (_, fn) => { seen.motion = fn; }, removeEventListener() {} };
  mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: Date.UTC(2026, 11, 6, 9, 58) });
  t.after(() => mock.timers.reset());
  const el = fakeNode({ clientWidth: 290, clientHeight: 128 });
  const scene = mount(el, { ...LVIV, code: 61 });
  cleanups.unshift(() => scene.destroy());
  const states = () => [...new Set(el.getAnimations().map((a) => a.playState))].join();
  mock.timers.tick(60_000);
  assert.equal(el.builds, 1, 'the same hour');
  mock.timers.tick(60_000);
  assert.equal(el.builds, 2, 'a new hour');
  el.clientWidth = 400;
  for (let i = 0; i < 5; i++) { seen.resize(); mock.timers.tick(50); }
  assert.equal(el.builds, 2, 'the size still changes');
  mock.timers.tick(100);
  assert.equal(el.builds, 3, 'one build for the whole resize');
  seen.view([{ isIntersecting: false }]);
  assert.equal(states(), 'paused');
  scene.redraw();
  assert.equal(states(), 'paused', 'a redraw off screen stays paused');
  seen.view([{ isIntersecting: true }]);
  assert.equal(states(), 'running');
  seen.media.matches = true;
  seen.motion();
  assert.equal(states(), 'paused', 'reduced motion is a still picture');
  const cleared = t.mock.method(globalThis, 'clearInterval');
  scene.destroy();
  assert.equal(cleared.mock.callCount(), 1, 'the clock stops');
  cleared.mock.restore(); // before the timers are reset, or later tests keep the fake one
  const builds = el.builds;
  mock.timers.tick(3_600_000);
  assert.equal(el.builds, builds, 'nothing runs after destroy');
});

test('plan: the limits the README states', () => {
  const at = (c) => plan({ ...LVIV, code: 0, time: '2026-12-06T12:00', ...c }, {}, half);
  assert.deepEqual([-4.9, -5].map((temp) => at({ temp }).frost), [0, 3]);
  assert.deepEqual([1.1, 1].map((temp) => at({ temp }).drifts), [false, true]);
  assert.deepEqual([26.9, 27].map((temp) => at({ temp }).heat), [false, true]);
  assert.deepEqual([11.9, 12].map((temp) => at({ temp, time: '2026-07-15T23:30' }).extra?.kind), [undefined, 'fireflies']);
  assert.deepEqual([19.9, 20].map((wind) => at({ wind }).streaks), [0, 3]);
});
