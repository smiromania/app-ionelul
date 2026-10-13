/**
 * Restoration models, as exported to ONNX by FaceFusion (pinned revision of
 * facefusion/models-3.0.0 on Hugging Face). `bytes` is the download size.
 */
const REPO = 'https://huggingface.co/facefusion/models-3.0.0/resolve/728b9659bd9691bf32cbf7f61af478d94b7ba81e';

export const MODELS = {
  /** DeOldify "artistic" (Jason Antic, MIT): colours black-and-white photos. */
  colorize: { url: `${REPO}/deoldify_artistic.onnx`, bytes: 255_044_725 },
  /** GFPGAN 1.4 (Tencent ARC, Apache-2.0): restores faces. */
  face: { url: `${REPO}/gfpgan_1.4.onnx`, bytes: 340_299_087 },
};

export const megabytes = (key) => Math.round(MODELS[key].bytes / 1e6);
