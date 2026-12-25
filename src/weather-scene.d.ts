/** A moment: a Date, unix seconds or ms (a number or a string of digits), an ISO string, or a local clock time "HH:MM" / "YYYY-MM-DDTHH:MM". */
export type Moment = Date | number | string;

export interface Conditions {
  /** Air temperature in degrees Celsius. */
  temp?: number;
  /** Wind speed in km/h. */
  wind?: number;
  /** The direction the wind comes from, in degrees. The scene faces the equator, so a wind from the west (270) blows to the left in the north and to the right in the south. Random when not given. */
  windDirection?: number;
  /** WMO weather code, as Open-Meteo returns it (0 clear ... 99 thunderstorm with hail). Default: a clear sky. */
  code?: number;
  /** The moment to show. Without it the scene follows the clock. */
  time?: Moment;
  /** Sunrise and sunset, used on their own day only; worked out from lat/lon when not given, on other days and for a polar day or night. */
  sunrise?: Moment;
  sunset?: Moment;
  /** Latitude in degrees, north positive. Default 50. Sets the sun's arc; below 0 it flips the seasons and the sun crosses from right to left. */
  lat?: number;
  /** Longitude in degrees, east positive. Default: from utcOffset when given, else from this browser's time zone. */
  lon?: number;
  /** The place's UTC offset in seconds, for local clock times in time, sunrise and sunset. Default: this browser's. */
  utcOffset?: number;
}

export interface Plan {
  phase: 'dawn' | 'day' | 'dusk' | 'night';
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  hour: number;
  wind: 0 | 1 | 2 | 3;
  sign: 1 | -1;
  body: { kind: 'sun' | 'moon'; x: number; y: number; faint: boolean; phase?: number; mirror?: boolean };
  clouds: number;
  precip: { kind: 'drizzle' | 'rain' | 'snow'; level: 1 | 2 | 3; count: number } | null;
  hail: boolean;
  thunder: boolean;
  fog: number;
  streaks: number;
  stars: number;
  frost: number;
  heat: boolean;
  drifts: boolean;
  rays: number;
  glow: boolean;
  ripples: number;
  meteor: boolean;
  extra: { kind: 'birds' | 'fireflies' | 'leaves'; count: number } | null;
}

export interface MountOptions {
  /** 'auto' (default) follows prefers-reduced-motion; true animates even under reduced motion; false draws a still picture. */
  motion?: 'auto' | boolean;
  /** Adopt the library's stylesheet into the element's document or shadow root. Default true. */
  styles?: boolean;
  /** A function like Math.random, for a repeatable scene. */
  random?: () => number;
}

export interface Scene {
  /** Merges new conditions; redraws only when the picture changes. */
  update(next: Conditions): void;
  /** A new random scene for the same conditions. */
  redraw(): void;
  pause(): void;
  play(): void;
  destroy(): void;
}

export function mount(el: HTMLElement, conditions?: Conditions, options?: MountOptions): Scene;
/** Builds one scene into el; the page needs the css text (mount adds it by itself). */
export function drawScene(el: HTMLElement, conditions?: Conditions, options?: { motion?: boolean; random?: () => number }): Plan | null;
export function plan(conditions?: Conditions, size?: { width?: number; height?: number }, random?: () => number): Plan;
export function setPlaying(el: HTMLElement, on: boolean): void;
export function fromOpenMeteo(response: unknown): Conditions;
/** `time`: a Date or milliseconds since 1970 (not unix seconds, not a clock time). */
export function sunTimes(time: Date | number, lat: number, lon: number): { noon: number; rise: number | null; set: number | null; polar: 'day' | 'night' | null; decl: number };
/** `time`: a Date or milliseconds since 1970. */
export function moonPhase(time: Date | number): number;
export function toInstant(value: Moment | null | undefined, ref?: number, offset?: number | null): number | null;
export const css: string;
