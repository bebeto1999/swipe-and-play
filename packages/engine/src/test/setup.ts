// jsdom has no canvas: give every HTMLCanvasElement a 2D context whose methods are no-ops and
// whose properties accept any value, so the player and the templates can run (a method that
// should return something, such as createLinearGradient, returns undefined: templates cope).
function stubContext(): CanvasRenderingContext2D {
  const store: Record<PropertyKey, unknown> = {};
  return new Proxy(store, {
    get: (target, key) => (key in target ? target[key] : () => undefined),
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  configurable: true,
  value: function getContext(this: HTMLCanvasElement, kind: string) {
    return kind === '2d' ? stubContext() : null;
  },
});
