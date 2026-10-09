/**
 * Decodes any audio (or the audio track of a video) the browser can play into
 * 16 kHz mono samples, the input Whisper expects.
 */
export async function decodeAudio(blob) {
  const buffer = await blob.arrayBuffer();
  const context = new AudioContext({ sampleRate: 16000 });
  try {
    const audio = await context.decodeAudioData(buffer);
    if (audio.numberOfChannels === 1) return { samples: audio.getChannelData(0).slice(), duration: audio.duration };
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const data = audio.getChannelData(c);
      for (let i = 0; i < data.length; i++) mono[i] += data[i] / audio.numberOfChannels;
    }
    return { samples: mono, duration: audio.duration };
  } finally {
    context.close();
  }
}
