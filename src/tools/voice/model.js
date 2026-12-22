/** Supertonic 3 (Supertone): model OpenRAIL-M, sample code MIT; pinned revision. */
const REPO = 'https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323';

export const FILES = {
  duration: { url: `${REPO}/onnx/duration_predictor.onnx`, bytes: 3_700_147 },
  text: { url: `${REPO}/onnx/text_encoder.onnx`, bytes: 36_416_150 },
  vector: { url: `${REPO}/onnx/vector_estimator.onnx`, bytes: 256_534_781 },
  vocoder: { url: `${REPO}/onnx/vocoder.onnx`, bytes: 101_424_195 },
};
export const CONFIG_URL = `${REPO}/onnx/tts.json`;
export const INDEXER_URL = `${REPO}/onnx/unicode_indexer.json`;
export const styleUrl = (voice) => `${REPO}/voice_styles/${voice}.json`;
export const TOTAL_BYTES = Object.values(FILES).reduce((sum, file) => sum + file.bytes, 0);
export const LICENSE_URL = 'https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE';

export const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'];
export const LANGUAGES = ['ar', 'bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu', 'id', 'it', 'ja', 'ko', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi'];
