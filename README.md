# weather-scene

A small animated weather scene for a weather card or a dashboard. The sun takes the arc
it has at that place and time of year; the moon has its real phase and crosses the sky from dusk to
dawn. Clouds drift with the wind, rain and snow fall at the wind's angle. There is fog, lightning, hail, frost and heat haze, and a sign of
the season: birds in spring and summer, fireflies on summer nights, falling leaves in autumn, snow
on the ground in winter. Dawn and dusk light up the horizon, rain leaves rings on the ground, and a
clear night has a shooting star now and then. Every build places things at random, so the scene is
a little different each time.

- No dependencies. About 11 KB gzipped, 11.5 KB with the `<weather-scene>` element.
- Only transform and opacity animate, through Web Animations, so the browser runs the scene on the
  compositor without repainting. It pauses while the tab is hidden or the scene is off screen, and
  it is a still picture when the system asks for reduced motion.
- Works under a strict `style-src 'self'` content security policy: the stylesheet is a constructed
  stylesheet, not an inline style. A page that requires Trusted Types blocks it: the SVG parts are
  set with `innerHTML`.
- Takes an Open-Meteo response as it is.

Demo: https://jokerius.github.io/weather-scene/demo/

To run it locally: `npm run demo`, then open http://127.0.0.1:8080/ (`PORT=8091 npm run demo` for another port).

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

```js
import 'weather-scene/element'; // in your own module script
```

```html
<weather-scene temp="3" wind="12" wind-direction="270" code="61" lat="49.84" lon="24.03"></weather-scene>
```

The bare name needs a bundler or an import map. On a server (SSR) the import defines nothing and
does not throw. The element is 140 px high by default. The attributes are the conditions
below in kebab-case (`wind-direction`, `utc-offset`). Changing one updates the scene from all the attributes, so use
either attributes or `el.scene.update()`, not both; `el.scene` is the mounted scene (`update`, `redraw`, `pause`, `play`) while it is on the page.

The element takes no space until its script has run. To keep the page from moving, reserve it in your own CSS:
`:where(weather-scene:not([hidden])) { display: block; height: 140px }`.

A height or `display` from a cascade layer (Tailwind 4 utilities) loses to the element's default: use `h-64!` or a
rule outside the layer.

The scene is hidden from screen readers: say the weather in text, or give the element `role="img"` and an
`aria-label`.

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
| `windDirection` | where the wind comes from, degrees; the scene faces the equator, so 270 (west) blows to the left in the north and to the right in the south | random |
| `code` | WMO weather code, as Open-Meteo returns it: 0 clear to 99 thunderstorm with hail | none: a clear sky |
| `time` | the moment to show | the clock, followed live |
| `sunrise`, `sunset` | when the sun rises and sets; used on their own day only, and not for a polar day or night | worked out from `lat` and `lon` |
| `lat` | latitude, north positive; sets the sun's arc, and below 0 the seasons flip and the sun crosses from right to left | 50: set `lat` and `lon` for a place far from 50N, the season and the length of the day come from them |
| `lon` | longitude, east positive | from `utcOffset` when given, else the browser's time zone |
| `utcOffset` | the place's UTC offset in seconds, for local clock times | the browser's |

Every condition is optional. `<weather-scene></weather-scene>` alone shows a clear sky on this
browser's clock. The weather code adds clouds, rain, snow, fog, frost or a storm. The temperature adds
frost at -5 C or below, snow on the ground in winter at 1 C or below, heat haze from 27 C and fireflies
on a summer night from 12 C. The wind moves the clouds, rain, snow, birds and autumn leaves, and from
20 km/h it adds streaks, so a light wind on a clear winter sky shows nothing.

A moment is a `Date`, unix seconds or milliseconds (a number or a string of digits), an ISO string with a zone, or a local clock
time (`"08:06"`, `"2026-12-06T08:06"`) on the place's clock when `utcOffset` is given.

## Options

The third argument of `mount`:

| Name | Meaning | Default |
|---|---|---|
| `motion` | `'auto'` follows `prefers-reduced-motion`; `true` animates even under reduced motion; `false` draws a still picture | `'auto'` |
| `styles` | adopt the stylesheet into the element's document or shadow root | `true` |
| `random` | a function like `Math.random`, for a repeatable scene | `Math.random` |

`mount` returns `update(conditions)`, `redraw()` (a new random scene), `pause()`, `play()` and
`destroy()`. Call `destroy()` when you remove the element from the page; `<weather-scene>` does it by itself. The scene is redrawn only when the picture changes: another weather type, wind
strength, temperature band, hour or size, or an `update` that moves the sun or moon (place, date, time).

## Colours

CSS variables, set on the element or on any parent:

| Variable | Used for | Default |
|---|---|---|
| `--ws-line` | lines, rain, snow, stars, shooting stars, rain rings | `currentColor` |
| `--ws-faint` | ground line, fog, wind streaks, haze, frost | `--ws-line` at 40% |
| `--ws-sun` | the sun, fireflies, the mark on the ground, the glow at dawn and dusk | `#f0a830` |
| `--ws-moon` | the moon | `--ws-line` |
| `--ws-bg` | cloud fill: set it to the colour behind the scene | `Canvas` |
| `--ws-cloud-dark` | rain cloud fill | `--ws-line` at 12% over `--ws-bg` |
| `--ws-stroke` | line width of the drawn shapes; rain, wind streaks, fog lines and shooting stars stay 1 px, lightning 1.5 | `1` |

## Lower level

- `plan(conditions, { width, height })` says what a scene of that size shows, without the DOM.
- `drawScene(el, conditions, { motion, random })` builds one scene and returns its plan; the page needs the
  `css` text.
- `setPlaying(el, on)` pauses or restarts every animation of a scene.
- `sunTimes(time, lat, lon)` and `moonPhase(time)`, with `time` a `Date` or milliseconds;
  `toInstant(value)`, and `css`, the stylesheet text.

## Browsers

Chrome and Edge 111+, Firefox 113+, Safari 16.4+ (constructed stylesheets and `color-mix()`).

## License

MIT
