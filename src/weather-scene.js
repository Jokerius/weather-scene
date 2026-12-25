/**
 * weather-scene: a small animated weather scene from the temperature, wind, weather code, time of
 * day and season. The sun takes the arc it has at this time of year and place, the moon (with its
 * real phase) crosses the sky from dusk to dawn, clouds drift with the wind, rain and snow fall at the wind's angle; fog,
 * lightning, hail, frost, heat haze; birds, fireflies, falling leaves or snow on the ground by
 * season; a glow at dawn and dusk, rings where the rain lands, a shooting star on a clear night.
 * Every build places things at random, so no two scenes are the same.
 *
 * Cost: only transform and opacity of small elements move, through Web Animations, which the
 * browser runs on the compositor without repainting. No canvas, no frame loop.
 *
 * plan() decides what the scene shows and has no DOM. drawScene() builds one scene into an element.
 * mount() keeps a scene up to date: size, visibility, reduced motion and the clock.
 */

const DAY_MS = 86_400_000;
const RAD = Math.PI / 180;
const DRIZZLE = new Set([51, 53, 55, 56, 57]);
const RAIN = new Set([61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const FOG = new Set([45, 48]);
const FREEZING = new Set([48, 56, 57, 66, 67]);
const MODERATE = new Set([53, 63, 73, 77, 81]);
const HEAVY = new Set([55, 57, 65, 67, 75, 82, 86, 95, 96, 99]);
const SEASONS = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
const TWILIGHT_MS = 40 * 60_000;
// the card size the counts and speeds are tuned for; a bigger scene gets more and slower things
const REF_W = 290;
const REF_H = 128;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** 0 is a new moon, 0.5 a full moon; counted from the new moon of 6 Jan 2000, 18:14 UTC. */
export function moonPhase(time) {
  const p = ((new Date(time).getTime() - Date.UTC(2000, 0, 6, 18, 14)) / DAY_MS / 29.530588853) % 1;
  return p < 0 ? p + 1 : p;
}

/**
 * Sunrise, sunset and solar noon (ms timestamps) for the solar day nearest to time, at lat/lon in
 * degrees (east and north positive), by the sunrise equation. In a polar night or polar day rise and
 * set are null and polar says which. decl is the sun's declination in degrees.
 */
export function sunTimes(time, lat, lon) {
  const ms = new Date(time).getTime();
  const n = Math.round(ms / DAY_MS + 2440587.5 - 2451545 + lon / 360);
  const j = n - lon / 360;
  const m = (357.5291 + 0.98560028 * j) % 360;
  const c = 1.9148 * Math.sin(m * RAD) + 0.02 * Math.sin(2 * m * RAD) + 0.0003 * Math.sin(3 * m * RAD);
  const l = (m + c + 180 + 102.9372) % 360;
  const transit = 2451545 + j + 0.0053 * Math.sin(m * RAD) - 0.0069 * Math.sin(2 * l * RAD);
  const decl = Math.asin(Math.sin(l * RAD) * Math.sin(23.4397 * RAD));
  const cosW = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) / (Math.cos(lat * RAD) * Math.cos(decl));
  const toMs = (jd) => (jd - 2440587.5) * DAY_MS;
  const out = { noon: toMs(transit), rise: null, set: null, polar: null, decl: decl / RAD };
  if (cosW > 1) return { ...out, polar: 'night' };
  if (cosW < -1) return { ...out, polar: 'day' };
  const w = Math.acos(cosW) / RAD / 360;
  return { ...out, rise: toMs(transit - w), set: toMs(transit + w) };
}

// the calendar parts of a moment, on the place's clock when its UTC offset is known, else on this browser's
function parts(ms, offset) {
  if (offset == null) {
    const d = new Date(ms);
    return { y: d.getFullYear(), mo: d.getMonth(), d: d.getDate(), h: d.getHours() };
  }
  const d = new Date(ms + offset * 1000);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours() };
}

/**
 * A moment as a ms timestamp: a Date, unix seconds or ms (a number or a string of digits), an ISO
 * string with a zone, or a local clock time ("HH:MM" or "YYYY-MM-DDTHH:MM") on the place's clock
 * (offset in seconds) or this browser's.
 */
export function toInstant(v, ref = Date.now(), offset = null) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return num(v.getTime(), null);
  if (typeof v === 'number') return num(new Date(v < 1e11 ? v * 1000 : v).getTime(), null);
  const s = String(v).trim().replace(/\[.*\]$/, ''); // Temporal prints the zone's name in brackets at the end
  if (/^\d+$/.test(s)) return toInstant(Number(s)); // an attribute holds unix seconds or ms as text
  const iso = s.replace(/(:\d\d\S*[+-]\d\d)$/, '$1:00'); // a zone may be hours only: +02
  if (/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(iso)) return num(Date.parse(iso), null);
  const m = /^(?:(\d{4})-(\d\d)-(\d\d)[T ])?([01]?\d|2[0-4]):([0-5]\d)(?::\d\d(?:\.\d+)?)?$/.exec(s);
  if (!m) return null;
  const p = parts(ref, offset);
  const [y, mo, d] = m[1] ? [Number(m[1]), Number(m[2]) - 1, Number(m[3])] : [p.y, p.mo, p.d];
  return offset == null ? new Date(y, mo, d, Number(m[4]), Number(m[5])).getTime() : Date.UTC(y, mo, d, Number(m[4]), Number(m[5])) - offset * 1000;
}

/** Conditions from an Open-Meteo forecast response with current and daily=sunrise,sunset. */
export function fromOpenMeteo(r) {
  const cur = r?.current || {};
  return {
    temp: cur.temperature_2m,
    wind: cur.wind_speed_10m,
    windDirection: cur.wind_direction_10m,
    code: cur.weather_code,
    sunrise: r?.daily?.sunrise?.[0],
    sunset: r?.daily?.sunset?.[0],
    lat: r?.latitude,
    lon: r?.longitude,
    utcOffset: r?.utc_offset_seconds,
  };
}

/**
 * What a scene of this size shows. Positions are fractions of the sky: x from the left, y from the
 * top, 1 being the horizon. Counts grow with the size.
 */
export function plan(c = {}, size = {}, rand = Math.random) {
  const W = size.width || REF_W;
  const H = size.height || REF_H;
  const offset = num(c.utcOffset, null);
  const now = toInstant(c.time, Date.now(), offset) ?? Date.now();
  const lat = num(c.lat, 50);
  // without a longitude, the one the UTC offset gives: summer time and wide time zones put it an hour or more off
  const lon = num(c.lon, offset != null ? offset / 240 : -new Date(now).getTimezoneOffset() / 4);
  const sun = sunTimes(now, lat, lon);
  let rise = toInstant(c.sunrise, now, offset);
  let set = toInstant(c.sunset, now, offset);
  if (rise != null && set != null && set < rise) {
    // clock times with the sunset after midnight: the two belong to different calendar days
    if (now < set + TWILIGHT_MS) rise -= DAY_MS;
    else set += DAY_MS;
  }
  // given times hold for their own day only; for a polar night or day a forecast gives equal times or 24 h
  const usable = rise != null && set != null && set > rise && set - rise < DAY_MS && Math.abs((rise + set) / 2 - sun.noon) <= DAY_MS / 2;
  if (!usable) ({ rise, set } = sun);

  let phase;
  let f;
  if (rise == null) {
    phase = sun.polar === 'day' ? 'day' : 'night';
    f = clamp(0.5 + (now - sun.noon) / DAY_MS);
  } else {
    const near = (t) => Math.abs(now - t) <= TWILIGHT_MS;
    phase = near(rise) ? 'dawn' : near(set) ? 'dusk' : now > rise && now < set ? 'day' : 'night';
    if (phase === 'night') {
      const [from, to] = now > set ? [set, rise + DAY_MS] : [set - DAY_MS, rise];
      f = (now - from) / (to - from);
    } else {
      f = (now - rise) / (set - rise); // unclamped: in twilight the sun sits below the horizon line
    }
  }
  const high = clamp((90 - Math.abs(lat - sun.decl)) / 70);
  // the sky seen facing the equator: the east is on the left in the north and on the right in the south
  const across = (k) => (lat < 0 ? 0.9 - 0.8 * k : 0.1 + 0.8 * k);
  const body = phase === 'night'
    ? { kind: 'moon', x: across(clamp(f)), y: 1 - Math.sin(Math.PI * clamp(f)) * 0.6, phase: moonPhase(now), mirror: lat < 0 }
    : { kind: 'sun', x: across(clamp(f)), y: Math.min(1.15, 1 - Math.sin(Math.PI * f) * 0.85 * high) };

  const local = parts(now, offset);
  const season = SEASONS[(local.mo + (lat < 0 ? 6 : 0)) % 12];
  const code = num(c.code, 0); // no weather given: a clear sky
  const temp = num(c.temp, 10);
  const windKmh = num(c.wind, 0);
  const kind = DRIZZLE.has(code) ? 'drizzle' : RAIN.has(code) ? 'rain' : SNOW.has(code) ? 'snow' : null;
  const level = HEAVY.has(code) ? 3 : MODERATE.has(code) ? 2 : 1;
  const wind = windKmh < 8 ? 0 : windKmh < 20 ? 1 : windKmh < 38 ? 2 : 3;
  const area = clamp((W * H) / (REF_W * REF_H), 0.35, 4);
  const wide = clamp(W / REF_W, 0.5, 3.5);
  const scale = (base, k, max) => Math.min(max, Math.round(base * k));
  const baseClouds = code >= 95 ? 5 : kind ? 4 : FOG.has(code) ? 1 : [0, 1, 2, 4][code] ?? 2;
  const clouds = baseClouds && Math.max(1, scale(baseClouds, wide, 14));
  body.faint = baseClouds >= 4;
  // the direction the wind comes from; a wind from the east side blows away from the east, which is
  // on the left in the north (facing south) and on the right in the south
  const windFrom = num(c.windDirection, null);
  const sign = windFrom != null ? ((Math.sin(windFrom * RAD) > 0) === (lat >= 0) ? 1 : -1) : rand() < 0.5 ? -1 : 1;

  let extra = null;
  if ((season === 'spring' || season === 'summer') && phase === 'day' && !kind && baseClouds <= 2 && !FOG.has(code)) {
    extra = { kind: 'birds', count: scale(1 + Math.floor(rand() * 3), wide, 6) };
  } else if (season === 'summer' && phase === 'night' && !kind && temp >= 12) {
    extra = { kind: 'fireflies', count: scale(7, area, 24) };
  } else if (season === 'autumn' && kind !== 'snow') {
    extra = { kind: 'leaves', count: scale(Math.min(8, 2 + wind * 2), area, 20) };
  }

  const baseStars = baseClouds > 2 || FOG.has(code) ? 0 : phase === 'night' ? (season === 'winter' ? 16 : 11) - baseClouds * 4 : phase === 'day' ? 0 : 4;
  const basePrecip = kind === 'snow' ? 6 + 8 * level : (kind === 'rain' ? 4 : 2) + 10 * level;
  const baseFrost = FREEZING.has(code) ? 3 : temp <= -15 ? 6 : temp <= -5 ? 3 : 0;
  return {
    phase,
    season,
    hour: local.h,
    wind,
    sign,
    body,
    clouds,
    precip: kind && { kind, level, count: scale(basePrecip, area, 140) },
    hail: code === 96 || code === 99,
    thunder: code >= 95,
    fog: FOG.has(code) ? Math.round(4 * clamp(H / REF_H, 1, 2.5)) : 0,
    streaks: wind >= 2 && !FOG.has(code) ? scale(wind === 3 ? 6 : 3, wide, 16) : 0,
    stars: scale(baseStars, area, 60),
    frost: scale(baseFrost, wide, 10),
    heat: temp >= 27,
    drifts: season === 'winter' && (temp <= 1 || kind === 'snow'),
    rays: body.kind === 'sun' && baseClouds < 3 && !FOG.has(code) ? Math.round(3 + 6 * clamp((temp + 10) / 40)) : 0, // longer on a hot day
    glow: (phase === 'dawn' || phase === 'dusk') && baseClouds < 4 && !FOG.has(code), // overcast and fog hide it
    ripples: kind === 'rain' ? scale(2 + 2 * level, wide, 16) : kind === 'drizzle' ? scale(2, wide, 8) : 0,
    meteor: phase === 'night' && baseClouds <= 1 && !FOG.has(code),
    extra,
  };
}

const svg = (w, h, inner, box = `0 0 ${w} ${h}`) => `<svg width="${w}" height="${h}" viewBox="${box}">${inner}</svg>`;
const CLOUD = 'M10 24H50A8 8 0 0 0 50 8A12 12 0 0 0 28 4A9 9 0 0 0 12 10A7 7 0 0 0 10 24Z';

// the lit part of the moon: the outer half-circle on the lit side, back along the terminator
function moonPath(p, r) {
  const waxing = p < 0.5;
  const rx = (r * Math.abs(Math.cos(2 * Math.PI * p))).toFixed(2);
  const bulgeLeft = waxing ? p > 0.25 : p > 0.75;
  return `M0 ${-r}A${r} ${r} 0 0 ${waxing ? 1 : 0} 0 ${r}A${rx} ${r} 0 0 ${bulgeLeft ? 1 : 0} 0 ${-r}Z`;
}

// the animations of the scene's parts; one on el itself belongs to the page
const animations = (el) => el.getAnimations({ subtree: true }).filter((a) => a.effect.target !== el);

/** Pauses or restarts every animation in the scene. */
export function setPlaying(el, on) {
  for (const a of animations(el)) on ? a.play() : a.pause();
}

/**
 * Builds one scene into el (its children are replaced), sized to el. With motion off the scene is a
 * still picture. The page needs the css text. Returns the plan, or null when el has no size.
 */
export function drawScene(el, c = {}, { motion = true, random = Math.random } = {}) {
  const W = el.clientWidth;
  const H = el.clientHeight;
  if (!W || !H) return null;
  const p = plan(c, { width: W, height: H }, random);
  const r = (a, b) => a + random() * (b - a);
  const S = H - 8; // the sky ends at the ground line
  const slowW = Math.max(1, W / REF_W); // a wider scene: the same speed across the screen
  const slowS = Math.max(1, S / (REF_H - 8)); // a taller sky: the same falling speed
  const t = (x, y, more = '') => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${more}`;
  const add = (parent, cls, html = '', x = 0, y = 0) => {
    const e = document.createElement('i');
    e.className = cls;
    e.setAttribute('aria-hidden', 'true'); // decoration: the page says the weather in text
    e.innerHTML = html;
    e.style.transform = t(x, y);
    parent.append(e);
    return e;
  };
  const loop = (e, frames, opts) => {
    const a = e.animate(frames, { iterations: Infinity, iterationStart: random(), easing: 'linear', ...opts });
    if (!motion) a.pause(); // a still picture: each thing stays at a random point of its loop, the lightning at its brightest
    return a;
  };

  for (const a of animations(el)) a.cancel();
  el.replaceChildren();
  el.setAttribute('data-ws', ''); // the stylesheet's hook; not a class, which a framework may rewrite
  const sky = add(el, 'ws-sky');
  sky.style.width = `${W}px`;
  sky.style.height = `${S}px`;
  const dir = p.sign;
  const bx = p.body.x * W;
  const by = p.body.y * S;

  if (p.glow) {
    // a light at the horizon under the sun at dawn and dusk; it does not move
    const gw = Math.min(W, Math.max(160, W * 0.6));
    const glow = add(sky, 'ws-glow', '', bx - gw / 2, S * 0.3);
    glow.style.width = `${gw}px`;
    glow.style.height = `${S * 0.7}px`;
  }

  for (let i = 0; i < p.stars; i++) {
    loop(add(sky, 'ws-star', '', r(0, W), r(0, S * 0.7)), [{ opacity: 0.15 }, { opacity: 0.9 }], { duration: r(2000, 6000), direction: 'alternate' });
  }

  if (p.meteor) {
    // a shooting star: it shows for about a second of each 25-40 s loop
    const side = random() < 0.5 ? -1 : 1;
    const x = r(0.2, 0.8) * W;
    const y = r(0.05, 0.35) * S;
    const rot = ` rotate(${side > 0 ? 20 : 160}deg)`; // along its path of 70 by 25 px
    const end = { transform: t(x + 70 * side, y + 25, rot), opacity: 0 };
    loop(add(sky, 'ws-meteor', '', x, y), [{ transform: t(x, y, rot), opacity: 0 }, { opacity: 1, offset: 0.01 }, { ...end, offset: 0.03 }, end], { duration: r(25_000, 40_000) });
  }

  const faint = p.body.faint ? ' faint' : '';
  if (p.body.kind === 'sun') {
    add(sky, `ws-body${faint}`, svg(20, 20, '<circle class="ws-sun" r="6"/>', '-10 -10 20 20'), bx - 10, by - 10);
    if (p.rays) {
      const R = 9 + p.rays;
      let lines = '';
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        lines += `<line x1="${(9 * Math.cos(a)).toFixed(1)}" y1="${(9 * Math.sin(a)).toFixed(1)}" x2="${(R * Math.cos(a)).toFixed(1)}" y2="${(R * Math.sin(a)).toFixed(1)}"/>`;
      }
      const rays = add(sky, 'ws-rays', svg(2 * R, 2 * R, lines, `${-R} ${-R} ${2 * R} ${2 * R}`), bx - R, by - R);
      loop(rays, [{ transform: t(bx - R, by - R, ' rotate(0turn)') }, { transform: t(bx - R, by - R, ' rotate(1turn)') }], { duration: 60_000 });
    }
  } else {
    // seen from the southern hemisphere the moon is the other way round
    const moon = `<g${p.body.mirror ? ' transform="scale(-1 1)"' : ''}><circle class="ws-moon" r="7"/><path class="ws-lit" d="${moonPath(p.body.phase, 7)}"/></g>`;
    add(sky, `ws-body${faint}`, svg(20, 20, moon, '-10 -10 20 20'), bx - 10, by - 10);
  }

  if (p.thunder) {
    const at = motion ? random() : 0.92; // a still picture shows the lightning
    const duration = r(6000, 11_000);
    const blink = (k) => [{ opacity: 0 }, { opacity: 0, offset: 0.9 }, { opacity: k, offset: 0.92 }, { opacity: 0.15 * k, offset: 0.94 }, { opacity: k, offset: 0.96 }, { opacity: 0 }];
    loop(add(sky, 'ws-flash'), blink(0.07), { duration, iterationStart: at });
    loop(add(sky, 'ws-bolt', svg(12, 26, '<path d="M8 1L3 13H8L4 25"/>'), r(0.2, 0.8) * W, S * 0.3), blink(1), { duration, iterationStart: at });
  }

  const dark = p.precip || p.thunder ? ' dark' : '';
  for (let i = 0; i < p.clouds; i++) {
    const s = r(0.6, 1.1);
    const cw = 60 * s;
    const y = r(0, 0.45) * S;
    const cloud = add(sky, 'ws-cloud', svg(cw, 26 * s, `<path class="ws-cloud-shape${dark}" d="${CLOUD}" vector-effect="non-scaling-stroke"/>`, '0 0 60 26'));
    const [a, b] = dir > 0 ? [-cw, W] : [W, -cw];
    // a smaller cloud is farther away, so it moves slower; a wider scene takes longer to cross
    // spread along the way with some jitter, so the clouds do not bunch up
    loop(cloud, [{ transform: t(a, y) }, { transform: t(b, y) }], {
      duration: [150, 90, 45, 24][p.wind] * 1000 * r(0.8, 1.2) * (1.1 / s) * slowW,
      iterationStart: (i + r(0.15, 0.85)) / p.clouds,
    });
  }

  if (p.extra?.kind === 'birds') {
    for (let i = 0; i < p.extra.count; i++) {
      const y = r(0.1, 0.5) * S;
      const [a, b] = dir > 0 ? [-16, W + 4] : [W + 4, -16];
      const bird = add(sky, 'ws-bird');
      const wings = add(bird, 'ws-wings', svg(12, 5, '<path d="M0 4Q3 0 6 4Q9 0 12 4"/>'));
      loop(bird, [{ transform: t(a, y) }, { transform: t(b, y + r(-10, 10)) }], { duration: r(16_000, 26_000) * slowW });
      loop(wings, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.3)' }], { duration: r(350, 500), direction: 'alternate' });
    }
  }

  for (let i = 0; i < p.fog; i++) {
    const line = add(sky, 'ws-fog');
    line.style.width = `${r(0.5, 0.9) * W}px`;
    const x = r(-0.2, 0.3) * W;
    const y = (0.45 + (0.5 * i) / p.fog) * S;
    loop(line, [{ transform: t(x, y), opacity: 0.25 }, { transform: t(x + r(15, 35) * dir, y), opacity: 0.6 }], { duration: r(6000, 10_000), direction: 'alternate', easing: 'ease-in-out' });
  }

  const pr = p.precip;
  if (pr && pr.kind !== 'snow') {
    const angle = [0, 10, 20, 32][p.wind] * dir;
    const dx = Math.tan(angle * RAD) * S;
    const rot = ` rotate(${-angle}deg)`; // the drop leans the way it falls
    for (let i = 0; i < pr.count; i++) {
      const x = r(Math.min(0, -dx), Math.max(W, W - dx));
      const duration = (pr.kind === 'drizzle' ? r(1100, 1500) : [0, r(800, 1000), r(650, 850), r(500, 650)][pr.level]) * slowS;
      loop(add(sky, `ws-drop${pr.kind === 'drizzle' ? ' drizzle' : ''}`), [{ transform: t(x, -12, rot) }, { transform: t(x + dx, S, rot) }], { duration });
    }
  }
  for (let i = 0; i < p.ripples; i++) {
    // a ring on the ground where a drop lands, then a pause before the next one
    const x = r(0, W - 22);
    const y = S - 3;
    const ring = add(el, 'ws-ring', svg(22, 6, '<ellipse cx="11" cy="3" rx="10" ry="2.5" vector-effect="non-scaling-stroke"/>'), x, y);
    loop(ring, [{ transform: t(x, y, ' scale(0.2)'), opacity: 0.9, easing: 'ease-out' }, { transform: t(x, y, ' scale(1)'), opacity: 0, offset: 0.6 }, { transform: t(x, y, ' scale(1)'), opacity: 0 }],
      { duration: r(900, 1600) });
  }
  if (pr?.kind === 'snow' || p.hail) {
    const n = p.hail ? Math.max(4, Math.round(pr.count / 5)) : pr.count;
    const drift = p.hail ? 0 : [0, 0.15, 0.4, 0.8][p.wind] * S * dir;
    for (let i = 0; i < n; i++) {
      const flake = add(sky, p.hail ? 'ws-hail' : 'ws-flake');
      const size = p.hail ? 3 : r(2, 4);
      flake.style.width = flake.style.height = `${size.toFixed(1)}px`;
      const x = r(Math.min(0, -drift), Math.max(W, W - drift));
      const sway = p.hail ? 0 : r(4, 10);
      const frames = [0, 0.25, 0.5, 0.75, 1].map((k, j) => ({ transform: t(x + drift * k + [0, sway, 0, -sway, 0][j], -6 + (S + 8) * k) }));
      loop(flake, frames, { duration: (p.hail ? r(700, 900) : [9000, 8000, 6000, 4000][p.wind] * r(0.8, 1.3)) * slowS });
    }
  }

  if (p.extra?.kind === 'leaves') {
    const drift = [10, 30, 70, 120][p.wind] * dir;
    for (let i = 0; i < p.extra.count; i++) {
      const leaf = add(sky, 'ws-leaf', svg(9, 5, '<path d="M0 2.5Q4.5 -2 9 2.5Q4.5 7 0 2.5ZM1 2.5H8"/>'));
      const x = r(0, W);
      const sway = r(6, 16);
      const turn = random() < 0.5 ? -1 : 1;
      const frames = [0, 1 / 3, 2 / 3, 1].map((k, j) => ({ transform: t(x + drift * k + [0, sway, -sway, 0][j], -8 + (S + 8) * k, ` rotate(${Math.round(360 * k * turn)}deg)`) }));
      loop(leaf, frames, { duration: (r(8000, 13_000) / (1 + p.wind * 0.4)) * slowS });
    }
  }

  for (let i = 0; i < p.streaks; i++) {
    const streak = add(sky, 'ws-streak');
    streak.style.width = `${r(18, 40)}px`;
    const y = r(0.1, 0.9) * S;
    // the path runs past both edges, so a streak is off screen for part of its loop
    const [a, b] = dir > 0 ? [-W * 0.6, W * 1.2] : [W * 1.2, -W * 0.6];
    loop(streak, [{ transform: t(a, y), opacity: 0 }, { opacity: 0.7, offset: 0.4 }, { opacity: 0.7, offset: 0.6 }, { transform: t(b, y), opacity: 0 }],
      { duration: (p.wind === 3 ? r(800, 1200) : r(1400, 2000)) * slowW });
  }

  if (p.extra?.kind === 'fireflies') {
    for (let i = 0; i < p.extra.count; i++) {
      const x = r(0, W);
      const y = r(0.55, 0.95) * S;
      const fly = add(sky, 'ws-firefly', '', x, y);
      loop(fly, [{ transform: t(x, y) }, { transform: t(x + r(-14, 14), y + r(-8, 8)) }], { duration: r(3000, 6000), direction: 'alternate', easing: 'ease-in-out' });
      loop(fly, [{ opacity: 0 }, { opacity: 0.9, offset: 0.15 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], { duration: r(1500, 3500) });
    }
  }

  if (p.heat) {
    for (let i = 0; i < Math.max(3, Math.round(3 * (W / REF_W))); i++) {
      const x = r(0, W - 40);
      loop(add(sky, 'ws-haze', svg(40, 8, '<path d="M0 4Q5 0 10 4T20 4T30 4T40 4"/>')),
        [{ transform: t(x, S - 6), opacity: 0 }, { opacity: 0.6, offset: 0.5 }, { transform: t(x, S - 26), opacity: 0 }], { duration: r(3000, 5000) });
    }
  }

  for (let i = 0; i < p.frost; i++) {
    const x = r(0, W - 14);
    const y = r(0, H - 14);
    loop(add(el, 'ws-frost', svg(14, 14, '<path d="M7 0V14M0.9 3.5L13.1 10.5M0.9 10.5L13.1 3.5"/>'), x, y),
      [{ transform: t(x, y, ' rotate(0deg)'), opacity: 0.25 }, { transform: t(x, y, ' rotate(30deg)'), opacity: 0.8 }], { duration: r(3000, 6000), direction: 'alternate', easing: 'ease-in-out' });
  }

  // the ground: a ruler line, a mark under the sun or moon, snow on it in winter
  let ground = `<line class="ws-axis" x1="0" y1="0.5" x2="${W}" y2="0.5"/>`;
  for (let x = W - 4; x > 0; x -= 24) ground += `<line class="ws-axis" x1="${x}" y1="0.5" x2="${x}" y2="4"/>`;
  ground += `<line class="ws-mark" x1="${bx.toFixed(1)}" y1="0.5" x2="${bx.toFixed(1)}" y2="6"/>`;
  if (p.drifts) {
    let d = 'M0 0.5';
    for (let x = 0; x < W;) {
      const w = Math.min(r(14, 30), W - x);
      d += `q${(w / 2).toFixed(1)} ${(-r(1.5, 4)).toFixed(1)} ${w.toFixed(1)} 0`;
      x += w;
    }
    ground += `<path class="ws-drift" d="${d}"/>`;
  }
  add(el, 'ws-ground', svg(W, 8, ground), 0, S);
  return p;
}

/**
 * The stylesheet. Colours are CSS variables with fallbacks, so they can be set on the element or on
 * any parent: --ws-line (lines, default currentColor), --ws-faint, --ws-sun, --ws-moon, --ws-bg
 * (cloud fill: the colour behind the scene, default Canvas), --ws-cloud-dark, --ws-stroke.
 * The container rules use :where(), so any rule of the page outside a cascade layer wins over them;
 * contain makes the element the containing block of its parts, so it needs no position.
 */
export const css = `
:where(weather-scene:not([hidden])) { display: block; height: 140px; }
:where([data-ws]) { overflow: hidden; contain: layout paint; pointer-events: none; }
[data-ws] i { position: absolute; left: 0; top: 0; display: block; forced-color-adjust: preserve-parent-color; }
[data-ws] svg { display: block; overflow: visible; fill: none; stroke: var(--ws-line, currentColor); stroke-width: var(--ws-stroke, 1); stroke-linecap: round; stroke-linejoin: round; }
.ws-sky { overflow: hidden; }
[data-ws] .ws-sun, .ws-rays svg, [data-ws] .ws-mark { stroke: var(--ws-sun, #f0a830); }
[data-ws] .ws-moon { stroke: var(--ws-moon, var(--ws-line, currentColor)); }
[data-ws] .ws-lit { fill: color-mix(in srgb, var(--ws-moon, var(--ws-line, currentColor)) 30%, transparent); stroke: none; }
.ws-body.faint { opacity: 0.35; }
[data-ws] .ws-cloud-shape { fill: var(--ws-bg, Canvas); }
[data-ws] .ws-cloud-shape.dark { fill: var(--ws-cloud-dark, color-mix(in srgb, var(--ws-line, currentColor) 12%, var(--ws-bg, Canvas))); }
.ws-bolt svg { stroke-width: 1.5; }
.ws-flash { width: 100%; height: 100%; background: var(--ws-line, currentColor); opacity: 0; }
[data-ws] .ws-axis, .ws-haze svg, .ws-frost svg { stroke: var(--ws-faint, color-mix(in srgb, var(--ws-line, currentColor) 40%, transparent)); }
.ws-star, .ws-flake, .ws-hail { width: 2px; height: 2px; border-radius: 50%; background: var(--ws-line, currentColor); }
.ws-firefly { width: 3px; height: 3px; border-radius: 50%; background: var(--ws-sun, #f0a830); opacity: 0; }
.ws-drop { width: 1px; height: 10px; background: var(--ws-line, currentColor); opacity: 0.6; }
.ws-drop.drizzle { height: 5px; opacity: 0.45; }
.ws-glow { background: radial-gradient(farthest-side at 50% 100%, color-mix(in srgb, var(--ws-sun, #f0a830) 30%, transparent), transparent); }
.ws-meteor { width: 24px; height: 1px; background: linear-gradient(to right, transparent, var(--ws-line, currentColor)); opacity: 0; }
.ws-ring { opacity: 0; }
.ws-streak, .ws-fog { height: 1px; background: var(--ws-faint, color-mix(in srgb, var(--ws-line, currentColor) 40%, transparent)); }
`;

const sheets = new WeakMap(); // a constructed stylesheet works only in the document that made it

// A constructed stylesheet is not an inline style, so a strict content security policy allows it.
function adoptStyles(root) {
  if (!root || !('adoptedStyleSheets' in root)) return;
  const doc = root.ownerDocument ?? root;
  let sheet = sheets.get(doc);
  if (!sheet) {
    sheet = new doc.defaultView.CSSStyleSheet();
    sheet.replaceSync(css);
    sheets.set(doc, sheet);
  }
  if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}

/**
 * Keeps a scene in el (an empty element with a size): redrawn with new random positions when what
 * it shows changes (weather, hour, place, date, size, reduced motion), paused while the page is hidden or the
 * scene is off screen. Without conditions.time it follows the clock.
 * options: motion ('auto' follows prefers-reduced-motion, or true/false), styles (adopt the
 * stylesheet, default true), random (a function like Math.random).
 */
export function mount(el, conditions = {}, { motion: mode = 'auto', styles = true, random = Math.random } = {}) {
  if (styles) adoptStyles(el.getRootNode());
  let c = { ...conditions };
  let key = '';
  let paused = false;
  let inView = true;
  let alive = true;
  let resizing;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const motion = () => (mode === 'auto' ? !reduce.matches : Boolean(mode));
  // a destroyed handle leaves the element alone: it may hold a newer scene by now
  const sync = () => { if (alive) setPlaying(el, motion() && !paused && inView && !document.hidden); };
  const draw = (force = false) => {
    if (!alive) return;
    const size = { width: el.clientWidth, height: el.clientHeight };
    const p = plan(c, size, () => 0.5);
    // the whole plan except where the sun or moon stands, which moves every minute; the fixed random
    // keeps a random wind side or bird count from counting as a change
    const k = JSON.stringify([{ ...p, body: p.body.kind }, size, motion()]);
    if (styles) adoptStyles(el.getRootNode()); // the element may have been attached or moved since mount
    if (!force && k === key) return;
    key = k;
    drawScene(el, c, { motion: motion(), random });
    sync();
  };
  // what the key leaves out and an update can change: where the sun or moon stands, its phase, a random wind side
  const placed = () => {
    const { x, y, phase = 0 } = plan(c, {}, () => 0.5).body;
    return [x, y, phase].map((v) => Math.round(v * 100)).join() + Number.isFinite(c.windDirection);
  };
  // one redraw once the size stops changing, not one per frame of a window drag
  const onResize = new ResizeObserver(() => {
    clearTimeout(resizing);
    resizing = setTimeout(draw, 100);
  });
  const onView = new IntersectionObserver((entries) => {
    inView = entries.at(-1).isIntersecting;
    sync();
  });
  const onMotion = () => draw(true);
  draw(true); // first: if it throws, no clock or listener is left running
  const clock = setInterval(() => { if (toInstant(c.time) == null) draw(); }, 60_000); // plan uses now then
  onResize.observe(el);
  onView.observe(el);
  document.addEventListener('visibilitychange', sync);
  reduce.addEventListener('change', onMotion);
  return {
    /** Merges new conditions; redraws only when the picture changes. */
    update(next) {
      const from = placed();
      c = { ...c, ...next };
      draw(placed() !== from);
    },
    /** A new random scene for the same conditions. */
    redraw: () => draw(true),
    pause() {
      paused = true;
      sync();
    },
    play() {
      paused = false;
      sync();
    },
    destroy() {
      if (!alive) return;
      alive = false;
      clearInterval(clock);
      clearTimeout(resizing);
      onResize.disconnect();
      onView.disconnect();
      document.removeEventListener('visibilitychange', sync);
      reduce.removeEventListener('change', onMotion);
      for (const a of animations(el)) a.cancel();
      el.replaceChildren();
      el.removeAttribute('data-ws');
    },
  };
}
