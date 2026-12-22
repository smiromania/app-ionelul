/**
 * Tells speakers apart in a Web Worker, on ONNX Runtime's WASM backend.
 *
 * Messages in:  { type: 'diarize', audio: Float32Array (16 kHz mono), cuts: number[], count }
 * Messages out: { type: 'download', loaded, total }
 *               { type: 'progress', share }
 *               { type: 'result', turns: [{ start, end, speaker }] }
 *               { type: 'error', message }
 */
import { AutoModel, AutoModelForAudioFrameClassification, AutoProcessor, env } from '@huggingface/transformers';
import { EMBEDDING, SEGMENTATION, diarize } from './diarize';

env.allowLocalModels = false;
// See background-remover/worker.js: Hugging Face rejects workers.dev referrers.
env.fetch = (url, init) => fetch(url, { ...init, referrerPolicy: 'no-referrer' });

const files = new Map();
function onDownload(event) {
  if (event.status !== 'progress' || !event.total) return;
  files.set(`${event.name}/${event.file}`, [event.loaded, event.total]);
  const sum = (i) => [...files.values()].reduce((total, file) => total + file[i], 0);
  self.postMessage({ type: 'download', loaded: sum(0), total: sum(1) });
}

self.addEventListener('message', async ({ data }) => {
  if (data.type !== 'diarize') return;
  try {
    const options = { device: 'wasm', dtype: 'q8', progress_callback: onDownload };
    const [segmenter, segmenterProcessor, embedder, embedderProcessor] = await Promise.all([
      AutoModelForAudioFrameClassification.from_pretrained(SEGMENTATION, options),
      AutoProcessor.from_pretrained(SEGMENTATION),
      AutoModel.from_pretrained(EMBEDDING, options),
      AutoProcessor.from_pretrained(EMBEDDING),
    ]);
    const turns = await diarize(data.audio, { segmenter, segmenterProcessor, embedder, embedderProcessor }, {
      count: data.count,
      cuts: data.cuts,
      onProgress: (share) => self.postMessage({ type: 'progress', share }),
    });
    self.postMessage({ type: 'result', turns });
  } catch (error) {
    self.postMessage({ type: 'error', message: String(error?.message ?? error) });
  }
});
