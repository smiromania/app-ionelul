import { readFile } from 'node:fs/promises';

const SIGNATURES = [
  ['png', [0x89, 0x50, 0x4e, 0x47]],
  ['jpeg', [0xff, 0xd8, 0xff]],
  ['webp', [0x52, 0x49, 0x46, 0x46]],
  ['ico', [0x00, 0x00, 0x01, 0x00]],
  ['jxl', [0xff, 0x0a]],
  ['jxl', [0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20]],
];

const typeOf = (buffer) => SIGNATURES.find(([, magic]) => magic.every((byte, i) => buffer[i] === byte))?.[0] ?? 'unknown';

/** Bytes of a finished download. */
export const downloaded = async (download) => readFile(await download.path());

/** Format, size, centre and top-left pixels of an image, decoded by the browser itself. */
export async function imageInfo(page, buffer) {
  const type = typeOf(buffer);
  const decoded = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
    return { width: bitmap.width, height: bitmap.height, center: pixel(bitmap.width >> 1, bitmap.height >> 1), corner: pixel(0, 0) };
  }, buffer.toString('base64'));
  return { type, size: buffer.length, ...decoded };
}

/** Format, size and centre pixel of a JPEG XL, decoded with libjxl since Chromium can't. */
export async function jxlInfo(buffer) {
  const { default: decode, init } = await import('@jsquash/jxl/decode.js');
  await init(await WebAssembly.compile(await readFile(new URL('../../node_modules/@jsquash/jxl/codec/dec/jxl_dec.wasm', import.meta.url))));
  const { width, height, data } = await decode(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length));
  const i = ((height >> 1) * width + (width >> 1)) * 4;
  return { type: typeOf(buffer), width, height, center: [...data.subarray(i, i + 4)] };
}

/** True when two RGB(A) colours differ by at most `tolerance` per channel. */
export const near = (a, b, tolerance = 8) => b.every((value, i) => Math.abs(a[i] - value) <= tolerance);

/** A solid-colour JPEG made by the browser's own encoder. */
export async function jpegBytes(page, width, height, color = '#3366cc') {
  const base64 = await page.evaluate(
    async ([w, h, fill]) => {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, w, h);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    },
    [width, height, color],
  );
  return Buffer.from(base64, 'base64');
}

/** Share of an image's pixels (within rows `band`, as fractions of the height) that differ from `color` by more than `tolerance`. */
export async function changedShare(page, buffer, color, { tolerance = 24, band = [0, 1] } = {}) {
  return page.evaluate(
    async ([base64, [r, g, b], tol, [top, bottom]]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const y0 = Math.floor(bitmap.height * top);
      const { data } = ctx.getImageData(0, y0, bitmap.width, Math.max(1, Math.floor(bitmap.height * bottom) - y0));
      let changed = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - r) > tol || Math.abs(data[i + 1] - g) > tol || Math.abs(data[i + 2] - b) > tol) changed++;
      return changed / (data.length / 4);
    },
    [buffer.toString('base64'), color, tolerance, band],
  );
}

/** A PNG of random noise: hard to compress, so lossy targets have to work for it. */
export async function noisePng(page, width, height) {
  const base64 = await page.evaluate(
    async ([w, h]) => {
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(w, h);
      for (let i = 0; i < image.data.length; i += 4) {
        image.data.set([Math.random() * 256, Math.random() * 256, Math.random() * 256, 255], i);
      }
      ctx.putImageData(image, 0, 0);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    },
    [width, height],
  );
  return Buffer.from(base64, 'base64');
}

/** RGB of the pixel at fractions (fx, fy) of an image's width and height. */
export async function pixelAt(page, buffer, fx, fy) {
  return page.evaluate(
    async ([base64, x, y]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      return [...ctx.getImageData(Math.floor(bitmap.width * x), Math.floor(bitmap.height * y), 1, 1).data].slice(0, 3);
    },
    [buffer.toString('base64'), fx, fy],
  );
}
