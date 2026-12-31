# Improvements: proposals

Ideas and known problems. Nothing here is decided. Effort: S is under an hour, M a few hours, L a day or more.
"Reproduced" means a small script or a page in Chrome showed it.

## 1. Review of 2026-12-31 (version 0.4.0)

First: F1, F2 and N1.

### Fixes

| # | Fix | Where | What happens now | Known from | Effort |
|---|---|---|---|---|---|
| F1 | An error answer from Open-Meteo is an error, not a clear sky | `fromOpenMeteo()`: throw `r.reason` when `r.error` is true; say it in the README, whose example does not check the answer | over the request limit or with a wrong parameter Open-Meteo sends `{ "error": true, "reason": "..." }`. All conditions are then undefined, and the scene shows a clear sky at 50 N as if that were the weather | reproduced | S |
| F2 | Weather codes outside Open-Meteo's list | `plan()` and the code sets: a storm is 95 to 99 only; add sleet (68, 69, 83, 84), rain with pauses (60, 62, 64), drizzle with rain (58, 59) and snow with pauses (70, 72, 74) | any number from 95 up is a thunderstorm: 800, which another weather API uses for a clear sky, draws clouds and lightning. Station data uses the full WMO table 4677, and there 69 (heavy sleet) draws the sun and two white clouds with nothing falling | reproduced, drawn in Chrome | S |
| F3 | No autumn in the tropics | `plan()`: no falling leaves between 23.4 S and 23.4 N | Singapore on 15 October at 30 C has falling leaves and heat haze in one picture. Nairobi has the leaves in April | reproduced, drawn in Chrome | S |
| F4 | A number given as text counts | `num()` in `src/weather-scene.js`: read "61" as 61, as `toInstant()` does for a time | `mount(el, { code: '61', temp: '-6' })`, with values from `dataset` or a form, shows a clear sky at 10 C and no warning. TypeScript catches it, plain JavaScript does not | reproduced | S |
| F5 | Units other than Celsius and km/h | `fromOpenMeteo()`: read `current_units` and convert from F, m/s, mph and knots | a response in Fahrenheit has 68 for a mild day, and the scene shows heat haze. The README says to keep the default units, but the response names them | reproduced | S |
| F6 | `mount()` works where the browser parts are missing | `mount()`: use `matchMedia`, `ResizeObserver` and `IntersectionObserver` only when they exist | in a test run without a real browser (jsdom has none of the three) a page with `<weather-scene>` throws "matchMedia is not defined" | the error reproduced in Node; a package of test mocks for jsdom says it has none of them | S |
| F7 | The README says that `drawScene()` does not follow the clock | README, "Lower level": the picture is of one moment; `mount()` looks at the clock every minute | a dashboard that calls `drawScene()` again on each new hour shows the glow of dusk up to 52 minutes after dusk ended (50 N, 31 December) | reproduced | S |

### Codes that look the same

28 codes of Open-Meteo give 21 pictures. Checked at the same time, wind and temperature:

| Codes | Meaning |
|---|---|
| 61 and 80, 63 and 81, 65 and 82 | steady rain and rain showers |
| 71 and 85, 75 and 86 | steady snow and snow showers |
| 73 and 77 | snow and snow grains |
| 96 and 99 | thunderstorm with slight and with heavy hail |

Also, 95 (slight or moderate thunderstorm) has the rain of 65, the heaviest one.

### Features

| # | Feature | How | Effort | To decide |
|---|---|---|---|---|
| N1 | Showers look like showers: a bright sun between two or three dark clouds, and rain that comes in bursts with dry pauses. Snow grains are small and fall straight, 99 has more hail than 96, and 95 has moderate rain | `plan()`: a `shower` flag for 80 to 86; `drawScene()`: the opacity of the drops goes up and down together, so still only transform and opacity move | M | nothing |
| N2 | Twilight from the height of the sun, not 40 minutes for every place. Reykjavik on 21 June at 01:30 now has 11 stars and a shooting star with the sun 2.4 degrees below the horizon. Tromso on 21 December at noon has the moon and 16 stars with the sun 3.1 degrees below. Both skies are bright in reality | `sunTimes()` already returns `noon` and `decl`; the height follows from them and `lat`. Dawn and dusk: from -6 degrees to a little above the horizon | M | two tests expect the picture of today: the moon at noon in the polar night, and night at 01:30 in Reykjavik |
| N3 | The moon where it is: the first quarter stands high at sunset and sets around midnight, a full moon is up all night and higher in winter than in summer, a half moon can be pale in the day sky | no new table: at phase p the moon stands about where the sun stands p of a year later, so `sunTimes()` gives its height, and its highest point comes p days after noon. Two full moons of 2027 gave +21 and -21 degrees, which is the right side of the sky for winter and summer | M | a night with no moon in the sky: `body` is then null, a change of the `Plan` type |
| N4 | Snow on the ground from the real depth: `snowDepth` in metres, with a deeper line for more snow. Without it the rule of today stays | Open-Meteo gives `snow_depth` under `current` (checked). Now heavy snow at -3 C on 25 November falls on bare ground, and a dry 15 January at +1 C has snow | S | nothing |
| N5 | `motion="off"` on `<weather-scene>`, and types for JSX. The element cannot be a still picture today, and `el.scene.pause()` is lost when the element moves to another place in the page | `src/element.js`: read the attribute in `connectedCallback()` and mount again when it changes. `src/element.d.ts`: the attributes in kebab-case for React and Preact | S | nothing |
| N6 | Nights of the big meteor showers: a shooting star every few seconds around 3 January, 12 August and 13 December, in place of one in 25 to 40 seconds | a short list of dates in `plan()`; `meteor` becomes a number. Some showers are seen only from one half of the Earth, so the list has a limit by latitude | S | nothing |
| N7 | High thin clouds and a halo: `cloudHigh` draws thin lines in place of cloud shapes, and a ring around the sun or the moon | Open-Meteo gives `cloud_cover_low` and `cloud_cover_high` under `current` (checked: one place had 100% high cloud, 0% low cloud and code 3, which draws four thick clouds today) | M | how many percent of high cloud make a halo |
