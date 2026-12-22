/** A moving test picture, the same on every run: gradients, fine detail, sharp edges and noise. */
let grain;

function noise() {
  if (grain) return grain;
  grain = new OffscreenCanvas(128, 128);
  const ctx = grain.getContext('2d');
  const image = ctx.createImageData(128, 128);
  let seed = 7;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    image.data.fill(seed % 256, i, i + 3);
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return grain;
}

export function drawPattern(ctx, width, height, seconds) {
  const sky = ctx.createLinearGradient(0, 0, width, height);
  sky.addColorStop(0, `hsl(${(seconds * 24) % 360} 60% 35%)`);
  sky.addColorStop(1, `hsl(${(seconds * 24 + 120) % 360} 60% 20%)`);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  const unit = height / 12;
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = `hsl(${i * 26} 80% 60%)`;
    ctx.beginPath();
    ctx.arc(width * (0.5 + 0.45 * Math.sin(seconds * (0.6 + i * 0.07) + i)), height * (0.5 + 0.42 * Math.cos(seconds * (0.5 + i * 0.09) + i * 2)), unit * (0.4 + (i % 4) * 0.25), 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine lines and noise are the hard part for an encoder.
  ctx.fillStyle = '#fff';
  for (let x = 0; x < width * 0.3; x += 4) ctx.fillRect(x, height * 0.86, 2, height * 0.1);
  const side = Math.round(height * 0.24);
  ctx.drawImage(noise(), 0, 0, 128, 128, width - side - unit / 2, unit / 2 + Math.sin(seconds * 2) * 6, side, side);
  ctx.fillStyle = '#000';
  ctx.fillRect(unit / 2, unit / 2, unit * 5, unit * 1.4);
  ctx.fillStyle = '#fff';
  ctx.font = `600 ${Math.round(unit)}px monospace`;
  ctx.textBaseline = 'middle';
  ctx.fillText(seconds.toFixed(2).padStart(6, '0'), unit * 0.8, unit * 1.25);
}
