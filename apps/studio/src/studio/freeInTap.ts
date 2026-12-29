/**
 * An iPhone lets a sound play only when it is started inside a tap, and reading a file from the device takes longer than the tap lasts
 * (2026-12-29: Play did nothing, or needed two taps). Called first thing in the tap: `load()` there frees this one element for good.
 */
export function freeInTap(media: HTMLMediaElement): void {
  try { media.load(); } catch { /* a browser without it: play() says how it goes */ }
}
