/**
 * Upscaling models (Swin2SR, Apache-2.0, converted to ONNX by Xenova).
 * `maxInput` keeps the result under ~16 megapixels, which every browser can
 * hold in a canvas.
 */
export const MODELS = {
  x2: { id: 'Xenova/swin2SR-classical-sr-x2-64', scale: 2, maxInput: 2000 },
  x4: { id: 'Xenova/swin2SR-realworld-sr-x4-64-bsrgan-psnr', scale: 4, maxInput: 1000 },
  x4jpeg: { id: 'Xenova/swin2SR-compressed-sr-x4-48', scale: 4, maxInput: 1000 },
};
