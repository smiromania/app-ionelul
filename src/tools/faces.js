/**
 * Face detection and landmarks with MediaPipe Tasks Vision (Apache-2.0).
 * The WASM runtime is copied to public/mediapipe/ and the models live in
 * public/models/face/, so nothing is fetched from Google at run time.
 */
import { FaceDetector, FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

let fileset = null;
let detector = null;
let landmarker = null;

const vision = () => (fileset ??= FilesetResolver.forVisionTasks('/mediapipe/wasm'));

/**
 * Every face in the image, near or far.
 * @param {HTMLCanvasElement} image
 * @returns {Promise<Array<{ x, y, w, h, score }>>} boxes in fractions of the image
 */
export async function detectFaces(image, minConfidence = 0.4) {
  detector ??= FaceDetector.createFromOptions(await vision(), {
    baseOptions: { modelAssetPath: '/models/face/blaze_face_full_range.tflite', delegate: 'CPU' },
    runningMode: 'IMAGE',
    minDetectionConfidence: 0.2,
  });
  const result = (await detector).detect(image);
  return result.detections
    .map((d) => ({
      x: d.boundingBox.originX / image.width,
      y: d.boundingBox.originY / image.height,
      w: d.boundingBox.width / image.width,
      h: d.boundingBox.height / image.height,
      score: d.categories[0]?.score ?? 0,
    }))
    .filter((face) => face.score >= minConfidence);
}

/**
 * Key points of the most prominent face, in pixels of `image`:
 * chin, the two eye centres, forehead top and the face's left/right edges.
 */
export async function faceLandmarks(image) {
  landmarker ??= FaceLandmarker.createFromOptions(await vision(), {
    baseOptions: { modelAssetPath: '/models/face/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 1,
  });
  const result = (await landmarker).detect(image);
  const points = result.faceLandmarks?.[0];
  if (!points) return null;
  const px = (i) => ({ x: points[i].x * image.width, y: points[i].y * image.height });
  // Indices from the MediaPipe face mesh: 152 chin, 10 forehead top,
  // 468/473 iris centres, 234/454 the face's outer edges.
  const leftEye = px(468);
  const rightEye = px(473);
  return {
    chin: px(152),
    forehead: px(10),
    eyes: { x: (leftEye.x + rightEye.x) / 2, y: (leftEye.y + rightEye.y) / 2 },
    // In image order (left of the picture first), for the head's tilt.
    eyesLeft: leftEye.x <= rightEye.x ? leftEye : rightEye,
    eyesRight: leftEye.x <= rightEye.x ? rightEye : leftEye,
    left: px(234),
    right: px(454),
  };
}
