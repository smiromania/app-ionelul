/** Whisper models (OpenAI, MIT; ONNX by onnx-community), 8-bit, with download sizes in MB. */
export const SPEECH_MODELS = {
  tiny: { id: 'onnx-community/whisper-tiny', mb: 41 },
  base: { id: 'onnx-community/whisper-base', mb: 77 },
  small: { id: 'onnx-community/whisper-small', mb: 249 },
};

/** Languages offered first; Whisper knows ~100, all detected automatically. */
export const LANGUAGES = ['ro', 'en', 'de', 'fr', 'es', 'it', 'pt', 'hu', 'nl', 'pl', 'ru', 'uk', 'tr', 'el', 'bg', 'cs', 'sv', 'ar', 'hi', 'zh', 'ja', 'ko'];
