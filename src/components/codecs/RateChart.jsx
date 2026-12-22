import { useState } from 'react';
import { COLORS, NAMES } from '../../tools/codecs/config';

const W = 640;
const H = 320;
const BOX = { left: 46, right: 92, top: 30, bottom: 34 };

/** Rate-distortion curves: quality over bitrate, one line per codec, bitrate on a log scale. */
export default function RateChart({ results, metric, label, axis, format }) {
  const [hover, setHover] = useState(null);
  const points = results.filter((run) => !run.error);
  if (points.length < 2) return null;
  const rates = points.map((run) => run.realKbps);
  const values = points.map((run) => run[metric]);
  const pad = (Math.max(...values) - Math.min(...values)) * 0.08 || 0.5;
  const [low, high] = [Math.min(...values) - pad, Math.min(Math.max(...values) + pad, metric === 'ssim' ? 1 : Infinity)];
  const [from, to] = [Math.log(Math.min(...rates) * 0.9), Math.log(Math.max(...rates) * 1.1)];
  const x = (kbps) => BOX.left + ((Math.log(kbps) - from) / (to - from)) * (W - BOX.left - BOX.right);
  const y = (value) => H - BOX.bottom - ((value - low) / (high - low)) * (H - BOX.top - BOX.bottom);
  const ticks = Array.from({ length: 5 }, (_, i) => low + ((high - low) * i) / 4);
  const targets = [...new Set(points.map((run) => run.kbps))].filter((kbps) => Math.log(kbps) >= from && Math.log(kbps) <= to);
  const lines = Object.keys(NAMES)
    .map((family) => ({ family, runs: points.filter((run) => run.family === family).sort((a, b) => a.realKbps - b.realKbps) }))
    .filter((line) => line.runs.length);
  // Names at the line ends, pushed apart where the curves end close together.
  const names = lines.map((line) => ({ ...line, end: line.runs.at(-1), at: y(line.runs.at(-1)[metric]) })).sort((a, b) => a.at - b.at);
  names.forEach((name, i) => {
    if (i) name.at = Math.max(name.at, names[i - 1].at + 15);
  });

  return (
    <figure className="codec-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onPointerLeave={() => setHover(null)}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={BOX.left} x2={W - BOX.right} y1={y(tick)} y2={y(tick)} className="codec-grid" />
            <text x={BOX.left - 6} y={y(tick) + 4} textAnchor="end">
              {tick.toFixed(metric === 'ssim' ? 3 : 1)}
            </text>
          </g>
        ))}
        {targets.map((kbps) => (
          <text key={kbps} x={x(kbps)} y={H - 14} textAnchor="middle">
            {kbps}
          </text>
        ))}
        <text x={W - BOX.right + 8} y={H - 14}>
          kb/s
        </text>
        <text x={4} y={12}>
          {axis}
        </text>
        {lines.map(({ family, runs }) => (
          <g key={family}>
            <polyline points={runs.map((run) => `${x(run.realKbps)},${y(run[metric])}`).join(' ')} fill="none" stroke={COLORS[family]} strokeWidth="2" strokeLinejoin="round" />
            {runs.map((run) => (
              <g key={run.kbps} onPointerEnter={() => setHover(run)}>
                <circle cx={x(run.realKbps)} cy={y(run[metric])} r="14" fill="transparent" />
                <circle cx={x(run.realKbps)} cy={y(run[metric])} r="4.5" fill={COLORS[family]} className="codec-dot" />
              </g>
            ))}
          </g>
        ))}
        {names.map(({ family, at, end }) => (
          <g key={family}>
            <circle cx={Math.max(x(end.realKbps) + 14, W - BOX.right + 6)} cy={at} r="4" fill={COLORS[family]} />
            <text x={Math.max(x(end.realKbps) + 22, W - BOX.right + 14)} y={at + 4} className="codec-name">
              {NAMES[family].split(' / ').at(-1)}
            </text>
          </g>
        ))}
      </svg>
      {hover && (
        <span className="codec-tip" style={{ left: `${Math.min(70, (x(hover.realKbps) / W) * 100)}%`, top: `${(y(hover[metric]) / H) * 100}%` }}>
          {format(hover)}
        </span>
      )}
    </figure>
  );
}
