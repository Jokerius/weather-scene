import { mount } from '../src/weather-scene.js';

const DEG = '\xB0';
const CODES = {
  0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog',
  51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 56: 'freezing drizzle', 57: 'heavy freezing drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'heavy freezing rain',
  71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'rain showers', 81: 'rain showers',
  82: 'violent rain showers', 85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm',
  96: 'thunderstorm with hail', 99: 'heavy thunderstorm with hail',
};
// standard UTC offsets, enough for a demo
const PLACES = {
  Lviv: { lat: 49.84, lon: 24.03, utcOffset: 7200 },
  Tromso: { lat: 69.65, lon: 18.96, utcOffset: 3600 },
  'New York': { lat: 40.71, lon: -74.01, utcOffset: -18000 },
  Singapore: { lat: 1.35, lon: 103.82, utcOffset: 28800 },
  Sydney: { lat: -33.87, lon: 151.21, utcOffset: 39600 },
};
const PRESETS = [
  ['Winter evening', 'Lviv', '2026-12-06', '17:45', -0.3, 8, 250, 3],
  ['Summer night', 'Lviv', '2026-07-15', '23:30', 18, 5, 200, 0],
  ['Spring morning', 'Lviv', '2026-04-25', '09:30', 14, 12, 290, 1],
  ['Autumn rain', 'Lviv', '2026-10-12', '15:00', 9, 32, 260, 63],
  ['Thunderstorm', 'Lviv', '2026-07-20', '18:00', 26, 45, 240, 96],
  ['Blizzard', 'Lviv', '2026-01-18', '21:00', -12, 55, 20, 75],
  ['Foggy dawn', 'Lviv', '2026-11-05', '07:20', 3, 2, 180, 45],
  ['Heatwave', 'Lviv', '2026-07-25', '14:00', 34, 5, 150, 0],
  ['Singapore showers', 'Singapore', '2026-03-10', '16:00', 31, 10, 30, 81],
  ['Sydney Christmas', 'Sydney', '2026-12-25', '13:00', 28, 18, 120, 1],
  ['Polar night', 'Tromso', '2026-12-21', '12:00', -8, 10, 180, 0],
];

const form = document.querySelector('#controls');
const field = (name) => form.elements.namedItem(name);
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const compass = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

for (const [code, text] of Object.entries(CODES)) field('code').add(new Option(`${code} ${text}`, code));
for (const name of Object.keys(PLACES)) field('place').add(new Option(name, name));
for (const p of PRESETS) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = p[0];
  b.addEventListener('click', () => apply(p));
  document.querySelector('#presets').append(b);
}

function conditions() {
  const place = PLACES[field('place').value];
  return {
    temp: Number(field('temp').value),
    wind: Number(field('wind').value),
    windDirection: Number(field('windDirection').value),
    code: Number(field('code').value),
    ...place,
    time: `${field('date').value}T${hhmm(Number(field('minutes').value))}`,
  };
}

let scenes = [];
function remount() {
  for (const s of scenes) s.destroy();
  const motion = field('motion').checked ? 'auto' : false;
  scenes = [...document.querySelectorAll('.scene')].map((el) => mount(el, conditions(), { motion }));
}

function show() {
  const c = conditions();
  field('temp-out').value = `${c.temp}${DEG}C`;
  field('wind-out').value = `${c.wind} km/h`;
  field('dir-out').value = `${c.windDirection}${DEG} ${compass(c.windDirection)}`;
  field('time-out').value = hhmm(Number(field('minutes').value));
  for (const card of document.querySelectorAll('.card')) {
    card.querySelector('.temp').textContent = `${c.temp}${DEG}C`;
    card.querySelector('.what').textContent = `${CODES[c.code]}, wind ${c.wind} km/h`;
  }
  const attrs = { temp: c.temp, wind: c.wind, 'wind-direction': c.windDirection, code: c.code, lat: c.lat, lon: c.lon };
  document.querySelector('#usage').textContent =
    `import { mount } from 'weather-scene';\n` +
    `mount(el, { temp: ${c.temp}, wind: ${c.wind}, windDirection: ${c.windDirection}, code: ${c.code}, lat: ${c.lat}, lon: ${c.lon} });\n\n` +
    `<weather-scene ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}></weather-scene>`;
  return c;
}

function apply([, place, date, time, temp, wind, dir, code]) {
  field('place').value = place;
  field('date').value = date;
  const [h, m] = time.split(':').map(Number);
  field('minutes').value = h * 60 + m;
  field('temp').value = temp;
  field('wind').value = wind;
  field('windDirection').value = dir;
  field('code').value = code;
  const c = show();
  for (const s of scenes) s.update(c);
}

// dragging updates the scene when the picture changes; letting go of a control draws a new one
form.addEventListener('input', (e) => {
  if (e.target.name === 'motion') return;
  const c = show();
  for (const s of scenes) s.update(c);
});
form.addEventListener('change', (e) => {
  if (e.target.name === 'motion') remount();
  else for (const s of scenes) s.redraw();
});
document.querySelector('#shuffle').addEventListener('click', () => { for (const s of scenes) s.redraw(); });
document.querySelector('#now').addEventListener('click', () => {
  const local = new Date(Date.now() + PLACES[field('place').value].utcOffset * 1000);
  field('date').value = local.toISOString().slice(0, 10);
  field('minutes').value = Math.floor((local.getUTCHours() * 60 + local.getUTCMinutes()) / 5) * 5;
  const c = show();
  for (const s of scenes) s.update(c);
});

apply(PRESETS[0]);
remount();
