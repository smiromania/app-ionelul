import { useCallback, useEffect, useRef, useState } from 'react';
import useJobActivity from '../../hooks/useJobActivity';

/** The first MIME type in `candidates` this browser can record, or '' to let it choose. */
export function pickMime(candidates) {
  if (typeof MediaRecorder === 'undefined') return '';
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

export const extensionFor = (mime) => (mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : 'webm');

/**
 * Records a MediaStream with MediaRecorder: idle -> recording <-> paused -> done.
 * `getStream` runs on start (it may prompt for permission) and returns
 * `{ stream, cleanup }`; `cleanup` releases anything built around the stream
 * (an AudioContext, extra tracks) once recording ends.
 *
 * @param {object} o
 * @param {() => Promise<{ stream: MediaStream, cleanup?: () => void }>} o.getStream
 * @param {string[]} o.mimes
 * @param {number} [o.videoBitsPerSecond]
 */
export default function useRecorder({ getStream, mimes, videoBitsPerSecond }) {
  const [state, setState] = useState('idle');
  useJobActivity(state === 'recording');
  const [seconds, setSeconds] = useState(0);
  const [result, setResult] = useState(null); // { blob, url, mime }
  const [error, setError] = useState(null);
  const [stream, setStream] = useState(null); // live stream, for meters and previews
  const recorder = useRef(null);
  const session = useRef(null); // { cleanup }
  const chunks = useRef([]);
  const clock = useRef({ startedAt: 0, elapsed: 0 });

  const release = useCallback(() => {
    session.current?.stream.getTracks().forEach((track) => track.stop());
    session.current?.cleanup?.();
    session.current = null;
    setStream(null);
  }, []);

  // Elapsed time, excluding paused periods.
  useEffect(() => {
    if (state !== 'recording') return undefined;
    clock.current.startedAt = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((clock.current.elapsed + Date.now() - clock.current.startedAt) / 1000)), 250);
    return () => {
      clearInterval(timer);
      clock.current.elapsed += Date.now() - clock.current.startedAt;
    };
  }, [state]);

  useEffect(
    () => () => {
      if (recorder.current?.state && recorder.current.state !== 'inactive') recorder.current.stop();
      release();
    },
    [release],
  );

  useEffect(() => () => result && URL.revokeObjectURL(result.url), [result]);

  const start = useCallback(async () => {
    setError(null);
    setResult(null);
    try {
      const session_ = await getStream();
      session.current = session_;
      setStream(session_.stream);
      const mime = pickMime(mimes);
      const rec = new MediaRecorder(session_.stream, { ...(mime ? { mimeType: mime } : {}), ...(videoBitsPerSecond ? { videoBitsPerSecond } : {}) });
      chunks.current = [];
      clock.current = { startedAt: 0, elapsed: 0 };
      setSeconds(0);
      rec.ondataavailable = (event) => event.data.size && chunks.current.push(event.data);
      rec.onstop = () => {
        const type = rec.mimeType || mime || 'application/octet-stream';
        const blob = new Blob(chunks.current, { type });
        setResult({ blob, url: URL.createObjectURL(blob), mime: type });
        setState('done');
        release();
      };
      rec.onerror = () => {
        setError('recorder');
        setState('idle');
        release();
      };
      // Ending the share from the browser's own bar (screen capture) stops the recording.
      session_.stream.getVideoTracks().forEach((track) => track.addEventListener('ended', () => rec.state !== 'inactive' && rec.stop()));
      recorder.current = rec;
      rec.start(1000);
      setState('recording');
    } catch (startError) {
      release();
      setState('idle');
      // Cancelling the permission prompt is not a failure worth a message.
      setError(startError?.name === 'NotAllowedError' ? 'denied' : startError?.name === 'NotFoundError' ? 'missing' : 'recorder');
    }
  }, [getStream, mimes, videoBitsPerSecond, release]);

  const stop = useCallback(() => {
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  }, []);
  const pause = useCallback(() => {
    if (recorder.current?.state === 'recording') {
      recorder.current.pause();
      setState('paused');
    }
  }, []);
  const resume = useCallback(() => {
    if (recorder.current?.state === 'paused') {
      recorder.current.resume();
      setState('recording');
    }
  }, []);
  const reset = useCallback(() => {
    setResult(null);
    setState('idle');
    setSeconds(0);
    setError(null);
  }, []);

  return { state, seconds, result, error, stream, start, stop, pause, resume, reset };
}

export const clockText = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
