/** Supertonic 3 (Supertone): model OpenRAIL-M, sample code MIT; pinned revision. */
const REPO = 'https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323';

export const FILES = {
  duration: { url: `${REPO}/onnx/duration_predictor.onnx`, bytes: 3_700_147, sha256: 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db' },
  text: { url: `${REPO}/onnx/text_encoder.onnx`, bytes: 36_416_150, sha256: 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff' },
  vector: { url: `${REPO}/onnx/vector_estimator.onnx`, bytes: 256_534_781, sha256: '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c' },
  vocoder: { url: `${REPO}/onnx/vocoder.onnx`, bytes: 101_424_195, sha256: '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba' },
};
export const CONFIG_URL = `${REPO}/onnx/tts.json`;
export const INDEXER_URL = `${REPO}/onnx/unicode_indexer.json`;
export const styleUrl = (voice) => `${REPO}/voice_styles/${voice}.json`;
export const TOTAL_BYTES = Object.values(FILES).reduce((sum, file) => sum + file.bytes, 0);
export const LICENSE_URL = 'https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE';

export const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'];
export const LANGUAGES = ['ar', 'bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu', 'id', 'it', 'ja', 'ko', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi'];
