# weather-scene

A small animated weather scene for a weather card or a dashboard. The sun or the moon (with its
real phase) takes the arc it has at that place and time of year. Clouds drift with the wind, rain
and snow fall at the wind's angle. There is fog, lightning, hail, frost and heat haze, and a sign of
the season: birds in spring and summer, fireflies on summer nights, falling leaves in autumn, snow
on the ground in winter. Every build places things at random, so the scene is a little different
each time.

- No dependencies. About 9 KB gzipped.
- Only transform and opacity animate, through Web Animations, so the browser runs the scene on the
  compositor without repainting. It pauses while the tab is hidden or the scene is off screen, and
  it is a still picture when the system asks for reduced motion.
- Works under a strict content security policy: the stylesheet is a constructed stylesheet, not an
  inline style.
- Takes an Open-Meteo response as it is.

Demo: `npm run demo`, then open http://127.0.0.1:8080/.

## Install

```sh
npm install weather-scene
```

## Use

```js
import { mount } from 'weather-scene';

const scene = mount(document.querySelector('#sky'), {
  temp: 3, wind: 12, windDirection: 270, code: 61, lat: 49.84, lon: 24.03,
});
scene.update({ temp: 4, code: 63 });
```

The element needs a size, for example `height: 140px`. Its children belong to the scene.

### As an element

```html
<script type="module">import 'weather-scene/element';</script>
<weather-scene temp="3" wind="12" wind-direction="270" code="61" lat="49.84" lon="24.03"></weather-scene>
```

The element is 140 px high by default. Changing an attribute updates the scene.

### With Open-Meteo

```js
import { mount, fromOpenMeteo } from 'weather-scene';

const url = 'https://api.open-meteo.com/v1/forecast?latitude=49.84&longitude=24.03&timezone=auto' +
  '&current=temperature_2m,wind_speed_10m,wind_direction_10m,weather_code&daily=sunrise,sunset&forecast_days=1';
mount(el, fromOpenMeteo(await (await fetch(url)).json()));
```

Keep Open-Meteo's default units (Celsius, km/h).

## Conditions

| Name | Meaning | Default |
|---|---|---|
| `temp` | air temperature, Celsius | 10 |
| `wind` | wind speed, km/h | 0 |
| `windDirection` | where the wind comes from, degrees; 270 (west) blows to the right | random |
| `code` | WMO weather code, as Open-Meteo returns it: 0 clear to 99 thunderstorm with hail | none: a few clouds |
| `time` | the moment to show | the clock, followed live |
| `sunrise`, `sunset` | when the sun rises and sets | worked out from `lat` and `lon` |
| `lat` | latitude, north positive; sets the sun's arc, and below 0 the seasons flip | 50 |
| `lon` | longitude, east positive | from the browser's time zone |
| `utcOffset` | the place's UTC offset in seconds, for local clock times | the browser's |

A moment is a `Date`, unix seconds or milliseconds, an ISO string with a zone, or a local clock
time (`"08:06"`, `"2026-12-06T08:06"`) on the place's clock when `utcOffset` is given.

## Options

The third argument of `mount`:

| Name | Meaning | Default |
|---|---|---|
| `motion` | `'auto'` follows `prefers-reduced-motion`; `false` draws a still picture | `'auto'` |
| `styles` | adopt the stylesheet into the element's document or shadow root | `true` |
| `random` | a function like `Math.random`, for a repeatable scene | `Math.random` |

`mount` returns `update(conditions)`, `redraw()` (a new random scene), `pause()`, `play()` and
`destroy()`. The scene is redrawn only when the picture changes: another weather type, wind
strength, temperature band, hour or size.

## Colours

CSS variables, set on the element or on any parent:

| Variable | Used for | Default |
|---|---|---|
| `--ws-line` | lines, rain, snow, stars | `currentColor` |
| `--ws-faint` | ground line, fog, wind streaks, haze, frost | `--ws-line` at 40% |
| `--ws-sun` | the sun, fireflies, the mark on the ground | `#f0a830` |
| `--ws-moon` | the moon | `--ws-line` |
| `--ws-bg` | cloud fill: set it to the colour behind the scene | `Canvas` |
| `--ws-cloud-dark` | rain cloud fill | `--ws-line` at 12% over `--ws-bg` |
| `--ws-stroke` | line width | `1` |

## Lower level

- `plan(conditions, { width, height })` says what a scene of that size shows, without the DOM.
- `drawScene(el, conditions, { motion, random })` builds one scene and returns its plan.
- `sunTimes(time, lat, lon)`, `moonPhase(time)`, `toInstant(value)`, and `css`, the stylesheet text.

## Browsers

Chrome and Edge 111+, Firefox 113+, Safari 16.4+ (constructed stylesheets and `color-mix()`).

## License

MIT
