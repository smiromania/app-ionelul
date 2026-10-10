import { readFile } from 'node:fs/promises';

const SIGNATURES = [
  ['png', [0x89, 0x50, 0x4e, 0x47]],
  ['jpeg', [0xff, 0xd8, 0xff]],
  ['webp', [0x52, 0x49, 0x46, 0x46]],
  ['ico', [0x00, 0x00, 0x01, 0x00]],
];

/** Bytes of a finished download. */
export const downloaded = async (download) => readFile(await download.path());

/** Format, size and centre pixel of an image, decoded by the browser itself. */
export async function imageInfo(page, buffer) {
  const type = SIGNATURES.find(([, magic]) => magic.every((byte, i) => buffer[i] === byte))?.[0] ?? 'unknown';
  const decoded = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const [r, g, b, a] = ctx.getImageData(bitmap.width >> 1, bitmap.height >> 1, 1, 1).data;
    return { width: bitmap.width, height: bitmap.height, center: [r, g, b, a] };
  }, buffer.toString('base64'));
  return { type, size: buffer.length, ...decoded };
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

/** Share of an image's pixels that differ from `color` by more than `tolerance` on any channel. */
export async function changedShare(page, buffer, color, tolerance = 24) {
  return page.evaluate(
    async ([base64, [r, g, b], tol]) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
      let changed = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - r) > tol || Math.abs(data[i + 1] - g) > tol || Math.abs(data[i + 2] - b) > tol) changed++;
      return changed / (data.length / 4);
    },
    [buffer.toString('base64'), color, tolerance],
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
