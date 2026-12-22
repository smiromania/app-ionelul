/**
 * A photo as a scene with depth, drawn with WebGL: each pixel walks through
 * the depth map along the camera's shift (parallax mapping), so near things
 * move more than far ones and cover what is behind them.
 */
const VERTEX = `attribute vec2 p; varying vec2 uv; void main() { uv = p * 0.5 + 0.5; uv.y = 1.0 - uv.y; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAGMENT = `precision highp float;
varying vec2 uv;
uniform sampler2D photo; uniform sampler2D depth;
uniform vec2 shift; uniform float zoom; uniform float focus; uniform float margin;
float at(vec2 p) { return texture2D(depth, p).r; }
void main() {
  vec2 base = (uv - 0.5) * (1.0 - margin) + 0.5;
  vec2 ray = shift + (base - 0.5) * zoom;
  const float STEPS = 48.0;
  float level = 1.0;
  vec2 p = base - ray * (level - focus);
  float previous = at(p) - level;
  for (float i = 1.0; i <= STEPS; i += 1.0) {
    float next = 1.0 - i / STEPS;
    vec2 q = base - ray * (next - focus);
    float d = at(q) - next;
    if (d >= 0.0) {
      float t = previous / min(previous - d, -0.00001);
      p = mix(p, q, clamp(t, 0.0, 1.0));
      break;
    }
    previous = d; level = next; p = q;
  }
  gl_FragColor = vec4(texture2D(photo, clamp(p, 0.001, 0.999)).rgb, 1.0);
}`;

export const MOTIONS = ['orbit', 'horizontal', 'vertical', 'zoom', 'dolly', 'drift'];

/** The camera at `t` (0-1, one loop): { x, y, zoom }, each about -1 to 1. */
export function cameraAt(motion, t) {
  const a = 2 * Math.PI * t;
  switch (motion) {
    case 'horizontal':
      return { x: Math.sin(a), y: 0, zoom: 0 };
    case 'vertical':
      return { x: 0, y: Math.sin(a), zoom: 0 };
    case 'zoom':
      return { x: 0, y: 0, zoom: 1 - Math.cos(a) };
    case 'dolly':
      return { x: Math.sin(a) * 0.6, y: 0, zoom: 1 - Math.cos(a) };
    case 'drift':
      return { x: Math.sin(a), y: Math.sin(2 * a) * 0.5, zoom: 0 };
    default:
      return { x: Math.cos(a), y: Math.sin(a) * 0.6, zoom: 0 };
  }
}

/** The depth map as a canvas the size of the model's output, blurred by `smooth` px to soften edges. */
export function depthCanvas({ width, height, depth }, { smooth = 0, invert = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < depth.length; i++) {
    const value = invert ? 255 - depth[i] : depth[i];
    image.data.set([value, value, value, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  if (!smooth) return canvas;
  const soft = document.createElement('canvas');
  soft.width = width;
  soft.height = height;
  const out = soft.getContext('2d');
  out.drawImage(canvas, 0, 0);
  // Where canvas filters are missing (older Safari) the map stays sharp.
  out.filter = `blur(${smooth}px)`;
  out.drawImage(canvas, 0, 0);
  return soft;
}

/** Returns { canvas, resize(w, h), setDepth(canvas), draw({ x, y, zoom }, { strength, focus }), dispose() }. */
export function createScene(photo, depth) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
  if (!gl) throw Object.assign(new Error('no WebGL'), { code: 'webgl' });
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const uniform = Object.fromEntries(['photo', 'depth', 'shift', 'zoom', 'focus', 'margin'].map((name) => [name, gl.getUniformLocation(program, name)]));
  const textures = [gl.createTexture(), gl.createTexture()];
  const upload = (unit, source) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
  };
  upload(0, photo);
  upload(1, depth);
  gl.uniform1i(uniform.photo, 0);
  gl.uniform1i(uniform.depth, 1);
  return {
    canvas,
    resize(width, height) {
      if (canvas.width === width && canvas.height === height) return;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    },
    setDepth: (next) => upload(1, next),
    draw({ x, y, zoom }, { strength, focus }) {
      const s = (strength / 100) * 0.09;
      gl.uniform2f(uniform.shift, x * s, y * s);
      gl.uniform1f(uniform.zoom, zoom * s * 2);
      gl.uniform1f(uniform.focus, focus / 100);
      // Zoomed in just enough that the shift never shows past the photo's edge.
      gl.uniform1f(uniform.margin, s * 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

const copy = (source, width = source.width, height = source.height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, width, height);
  return canvas;
};

/** The two eyes' views: 'anaglyph' for red-cyan glasses, 'stereo' side by side. */
export function stereoPicture(scene, settings, kind) {
  const { width, height } = scene.canvas;
  scene.draw({ x: -0.7, y: 0, zoom: 0 }, settings);
  const left = copy(scene.canvas);
  scene.draw({ x: 0.7, y: 0, zoom: 0 }, settings);
  const right = copy(scene.canvas);
  if (kind === 'stereo') {
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(left, 0, 0);
    ctx.drawImage(right, width, 0);
    return canvas;
  }
  const ctx = right.getContext('2d');
  const out = ctx.getImageData(0, 0, width, height);
  const red = left.getContext('2d').getImageData(0, 0, width, height).data;
  for (let i = 0; i < out.data.length; i += 4) out.data[i] = red[i];
  ctx.putImageData(out, 0, 0);
  return right;
}

/** `frames` drawn by draw(i) on `canvas`, as an MP4 (WebM where MP4 can't be encoded). */
export async function encodeClip(canvas, { frames, fps, draw, onProgress, signal }) {
  const mb = await import('mediabunny');
  const size = { width: canvas.width, height: canvas.height };
  const codec = await mb.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], size);
  if (!codec) throw Object.assign(new Error('no encoder'), { code: 'unsupported' });
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new mb.CanvasSource(canvas, { codec, quality: mb.QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  for (let i = 0; i < frames; i++) {
    if (signal?.aborted) {
      await output.cancel();
      throw new Error('cancelled');
    }
    draw(i);
    await source.add(i / fps, 1 / fps);
    onProgress?.((i + 1) / frames);
  }
  await output.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
}
