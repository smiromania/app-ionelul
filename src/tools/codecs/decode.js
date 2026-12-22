/** VideoDecoder and VideoEncoder helpers shared by the page and the worker. */

const tick = (ms = 1) => new Promise((resolve) => setTimeout(resolve, ms));

/** Decodes chunks in order and yields the frames; the caller closes each one. */
export async function* decodeFrames(chunks, config, { ahead = 8 } = {}) {
  const ready = [];
  let failure;
  let done = false;
  let stopped = false;
  let wake;
  const signal = () => wake?.();
  const decoder = new VideoDecoder({
    output: (frame) => {
      if (stopped) frame.close();
      else ready.push(frame);
      signal();
    },
    error: (error) => {
      failure = error;
      signal();
    },
  });
  try {
    decoder.configure(config);
    const feed = async () => {
      for await (const chunk of chunks) {
        while (!stopped && !failure && decoder.decodeQueueSize + ready.length > ahead) await tick();
        if (stopped || failure) return;
        decoder.decode(chunk);
      }
      await decoder.flush();
    };
    feed()
      .catch((error) => {
        failure ??= error;
      })
      .finally(() => {
        done = true;
        signal();
      });
    for (;;) {
      if (ready.length) yield ready.shift();
      else if (failure) throw failure;
      else if (done) return;
      else
        await new Promise((resolve) => {
          wake = resolve;
        });
    }
  } finally {
    stopped = true;
    ready.forEach((frame) => frame.close());
    if (decoder.state !== 'closed') decoder.close();
  }
}

/** Frames a second when nothing is drawn. `chunks` is an array already in memory. */
export async function decodeSpeed(chunks, config) {
  let frames = 0;
  let failure;
  const decoder = new VideoDecoder({
    output: (frame) => {
      frames++;
      frame.close();
    },
    error: (error) => {
      failure = error;
    },
  });
  try {
    decoder.configure(config);
    const started = performance.now();
    for (const chunk of chunks) {
      while (!failure && decoder.decodeQueueSize > 32) await tick();
      if (failure) throw failure;
      decoder.decode(chunk);
    }
    await decoder.flush();
    return { frames, fps: (frames * 1000) / (performance.now() - started) };
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
}

/** Waits until the encoder has taken every frame it was given. */
export async function drained(encoder, left = 0) {
  while (encoder.state === 'configured' && encoder.encodeQueueSize > left)
    await Promise.race([new Promise((resolve) => encoder.addEventListener('dequeue', resolve, { once: true })), tick(50)]);
}
