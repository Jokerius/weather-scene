/** A moment: a Date, unix seconds or ms, an ISO string, or a local clock time "HH:MM" / "YYYY-MM-DDTHH:MM". */
export type Moment = Date | number | string;

export interface Conditions {
  /** Air temperature in degrees Celsius. */
  temp?: number;
  /** Wind speed in km/h. */
  wind?: number;
  /** The direction the wind comes from, in degrees (270: from the west, blowing to the right). Random when not given. */
  windDirection?: number;
  /** WMO weather code, as Open-Meteo returns it (0 clear ... 99 thunderstorm with hail). */
  code?: number;
  /** The moment to show. Without it the scene follows the clock. */
  time?: Moment;
  /** Sunrise and sunset; worked out from lat/lon when not given. */
  sunrise?: Moment;
  sunset?: Moment;
  /** Latitude in degrees, north positive. Default 50. Sets the sun's arc and, below 0, flips the seasons. */
  lat?: number;
  /** Longitude in degrees, east positive. Default: from this browser's time zone. */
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
  extra: { kind: 'birds' | 'fireflies' | 'leaves'; count: number } | null;
}

export interface MountOptions {
  /** 'auto' (default) follows prefers-reduced-motion; false draws a still picture. */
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
export function drawScene(el: HTMLElement, conditions?: Conditions, options?: { motion?: boolean; random?: () => number }): Plan | null;
export function plan(conditions?: Conditions, size?: { width?: number; height?: number }, random?: () => number): Plan;
export function setPlaying(el: HTMLElement, on: boolean): void;
export function fromOpenMeteo(response: unknown): Conditions;
export function sunTimes(time: Moment, lat: number, lon: number): { noon: number; rise: number | null; set: number | null; polar: 'day' | 'night' | null; decl: number };
export function moonPhase(time: Moment): number;
export function toInstant(value: Moment | null | undefined, ref?: number, offset?: number | null): number | null;
export const css: string;
