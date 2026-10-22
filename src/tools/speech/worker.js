/**
 * Speech recognition in a Web Worker with OpenAI Whisper (MIT), 8-bit
 * quantized ONNX models, on ONNX Runtime's WASM backend.
 *
 * Long audio is split into 30-second windows with 5 seconds of overlap,
 * which the pipeline stitches back together.
 *
 * Messages in:  { type: 'transcribe', id, model, audio: Float32Array (16 kHz mono),
 *                 language: string | null, task: 'transcribe' | 'translate' }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', id, done, total }   30-second windows
 *               { type: 'partial', id, text }           text of the window in progress
 *               { type: 'result', id, text, chunks: [{ text, timestamp: [start, end] }], language }
 *                 language: the one given, or the one Whisper detected
 *               { type: 'error', id, message }
 */
import { Tensor, WhisperTextStreamer, env, pipeline } from '@huggingface/transformers';
import { detectSpokenLanguage } from './detect';
import { SPEECH_MODELS } from './models';

const CHUNK = 30;
const STRIDE = 5;
const RATE = 16000;

env.allowLocalModels = false;
// See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
env.fetch = (url, init) => fetch(url, { ...init, referrerPolicy: 'no-referrer' });

const pipelines = new Map();
const files = new Map();

function getPipeline(key) {
  if (!pipelines.has(key)) {
    const promise = pipeline('automatic-speech-recognition', SPEECH_MODELS[key].id, {
      device: 'wasm',
      dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
      progress_callback: (event) => {
        if (event.status === 'progress' && event.total) {
          files.set(event.file, [event.loaded, event.total]);
          let loaded = 0;
          let total = 0;
          for (const [l, t] of files.values()) {
            loaded += l;
            total += t;
          }
          self.postMessage({ type: 'download', loaded, total });
        }
      },
    }).catch((error) => {
      pipelines.delete(key);
      throw error;
    });
    pipelines.set(key, promise);
  }
  return pipelines.get(key);
}

/** Number of windows the pipeline will cut the audio into. */
function windowCount(samples) {
  const seconds = samples / RATE;
  if (seconds <= CHUNK) return 1;
  return Math.ceil((seconds - CHUNK) / (CHUNK - 2 * STRIDE)) + 1;
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'transcribe') return;
  const { id, model, audio, language, task } = data;
  try {
    const transcriber = await getPipeline(model);
    const spoken = language || (await detectSpokenLanguage(transcriber, audio, Tensor, RATE));
    const total = windowCount(audio.length);
    let done = 0;
    let partial = '';
    self.postMessage({ type: 'progress', id, done, total });

    // Count windows by wrapping generate(): the pipeline calls it once per window.
    const generate = transcriber.model.generate.bind(transcriber.model);
    transcriber.model.generate = async (...args) => {
      partial = '';
      const output = await generate(...args);
      done++;
      self.postMessage({ type: 'progress', id, done, total });
      return output;
    };

    const streamer = new WhisperTextStreamer(transcriber.tokenizer, {
      skip_prompt: true,
      callback_function: (text) => {
        partial += text;
        self.postMessage({ type: 'partial', id, text: partial });
      },
    });

    try {
      const output = await transcriber(audio, {
        language: spoken,
        task,
        return_timestamps: true,
        chunk_length_s: CHUNK,
        stride_length_s: STRIDE,
        streamer,
      });
      self.postMessage({ type: 'result', id, text: output.text, chunks: output.chunks ?? [], language: spoken });
    } finally {
      transcriber.model.generate = generate;
    }
  } catch (error) {
    self.postMessage({ type: 'error', id, message: String(error?.message ?? error) });
  }
});
