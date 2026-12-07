/**
 * <weather-scene temp="3" wind="12" wind-direction="270" code="61" lat="49.84" lon="24.03">
 * Importing this file defines the element where the browser has custom elements; on a server it
 * only loads. It has no shadow root, so the page's CSS variables
 * (--ws-line, --ws-sun, ...) reach it like any other element. Default size: block, 140px high.
 */
import { mount } from './weather-scene.js';

const NUMBERS = ['temp', 'wind', 'wind-direction', 'code', 'lat', 'lon', 'utc-offset'];
const STRINGS = ['time', 'sunrise', 'sunset'];
const camel = (name) => name.replace(/-(\w)/g, (_, ch) => ch.toUpperCase());

// a plain class where there is no DOM (server-side rendering, Node), so the import does not throw
export class WeatherSceneElement extends (globalThis.HTMLElement ?? class {}) {
  static observedAttributes = [...NUMBERS, ...STRINGS];
  #scene = null;

  connectedCallback() {
    this.#scene ??= mount(this, this.conditions());
  }

  disconnectedCallback() {
    this.#scene?.destroy();
    this.#scene = null;
  }

  #queued = false;

  // a page often sets several attributes in a row: one update for all of them, not one build each
  attributeChangedCallback() {
    if (!this.#scene || this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#scene?.update(this.conditions());
    });
  }

  /** The conditions the attributes give; a missing attribute is undefined, so removing one takes it off. */
  conditions() {
    const c = {};
    for (const name of NUMBERS) {
      const v = this.getAttribute(name);
      c[camel(name)] = v === null || v.trim() === '' ? undefined : Number(v);
    }
    for (const name of STRINGS) c[camel(name)] = this.getAttribute(name) ?? undefined;
    return c;
  }

  /** The mounted scene: update(), redraw(), pause(), play(). */
  get scene() {
    return this.#scene;
  }
}

if (globalThis.customElements && !customElements.get('weather-scene')) customElements.define('weather-scene', WeatherSceneElement);
