import type { Conditions, Scene } from './weather-scene.js';

export class WeatherSceneElement extends HTMLElement {
  conditions(): Conditions;
  readonly scene: Scene | null;
}

declare global {
  interface HTMLElementTagNameMap {
    'weather-scene': WeatherSceneElement;
  }
}
