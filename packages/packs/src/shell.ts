import { chromium, type Browser, type Page } from '@playwright/test';
import type { RgbaImage } from '@sap/deck/art';

/**
 * The headless shell as a rasterizer (v2.0 step 7): the same Chromium that draws the library for players turns a
 * standalone SVG into RGBA at a frame's size (as `@sap/deck`'s library test does), and lays out the contact sheets.
 * One browser, one page, opened once per build.
 */
export interface Shell {
  render(svg: string, width: number, height: number): Promise<RgbaImage>;
  /** A full-page PNG screenshot of an HTML document (the contact sheets). */
  screenshot(html: string, width: number): Promise<Uint8Array>;
  close(): Promise<void>;
}

export async function openShell(): Promise<Shell> {
  const browser: Browser = await chromium.launch();
  const page: Page = await browser.newPage();
  return {
    async render(svg, width, height) {
      const { data } = await page.evaluate(
        async ({ text, w, h }) => {
          const img = new Image();
          img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no 2d context');
          context.drawImage(img, 0, 0, w, h);
          const pixels = context.getImageData(0, 0, w, h).data;
          let binary = '';
          for (let i = 0; i < pixels.length; i += 0x8000) binary += String.fromCharCode(...pixels.subarray(i, i + 0x8000));
          return { data: btoa(binary) };
        },
        { text: svg, w: width, h: height },
      );
      return { width, height, rgba: new Uint8ClampedArray(Buffer.from(data, 'base64')) };
    },
    async screenshot(html, width) {
      const sheet = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 1 });
      await sheet.setContent(html, { waitUntil: 'load' });
      const png = await sheet.screenshot({ fullPage: true, type: 'png' });
      await sheet.close();
      return new Uint8Array(png);
    },
    close: () => browser.close(),
  };
}
