// jsdom has no canvas (the node files have no document at all): give every HTMLCanvasElement a 2D
// context whose methods are no-ops and whose properties accept any value, so the player and the
// renderer run in the browser-marked tests. The same stub as @sap/engine's.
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

if (typeof HTMLCanvasElement !== 'undefined') {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: function getContext(this: HTMLCanvasElement, kind: string) {
      return kind === '2d' ? stubContext() : null;
    },
  });
}
