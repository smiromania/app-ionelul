/** Promise wrapper around the speakers worker, for one recording. */
export function findSpeakers(audio, { cuts, count, onDownload, onProgress }) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  let cancel;
  const turns = new Promise((resolve, reject) => {
    cancel = () => reject(new Error('cancelled'));
    worker.addEventListener('message', ({ data }) => {
      if (data.type === 'download') onDownload?.(data);
      else if (data.type === 'progress') onProgress?.(data.share);
      else if (data.type === 'result') resolve(data.turns);
      else if (data.type === 'error') reject(new Error(data.message));
    });
    worker.addEventListener('error', (event) => reject(new Error(event.message)));
    worker.postMessage({ type: 'diarize', audio, cuts, count }, [audio.buffer]);
  }).finally(() => worker.terminate());
  return { turns, cancel };
}
