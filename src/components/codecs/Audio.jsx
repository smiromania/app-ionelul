import { useEffect, useState } from 'react';
import { TbDownload, TbFileMusic, TbTable, TbWaveSine } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import { AUDIO_TESTS, encodeSound, testSound } from '../../tools/codecs/audio';
import { saveBlob } from '../../tools/files';
import { decodeStereo, encodeAudio } from '../../tools/stems/audio';
import FileDrop from '../tool/FileDrop';
import { kb, num, saveText } from './format';

const RATES = { opus: [24, 48, 96, 160], aac: [64, 96, 128, 192] };
const MAX = 48000 * 60;

export default function Audio() {
  const { locale, t } = useI18n();
  const s = t.codecLab.audio;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [original, setOriginal] = useState(null); // { url, bytes }
  const [rows, setRows] = useState([]);
  useEffect(() => () => original && URL.revokeObjectURL(original.url), [original]);
  useEffect(() => () => rows.forEach((row) => row.url && URL.revokeObjectURL(row.url)), [rows]);

  async function run(file) {
    setBusy(true);
    setError(null);
    setRows([]);
    try {
      const sound = file ? await decodeStereo(file, 48000) : testSound();
      const clip = { left: sound.left.subarray(0, MAX), right: sound.right.subarray(0, MAX) };
      const wav = await encodeAudio([clip.left, clip.right], 48000, 'wav');
      setOriginal({ url: URL.createObjectURL(wav), bytes: wav.size });
      const done = [];
      for (const kind of Object.keys(AUDIO_TESTS))
        for (const kbps of RATES[kind]) {
          const row = await encodeSound(clip, kind, kbps).catch((runError) => {
            console.warn(runError);
            return { kind, kbps, error: 'failed' };
          });
          done.push({ ...row, url: row.blob && URL.createObjectURL(row.blob) });
        }
      setRows(done);
    } catch (readError) {
      console.warn(readError);
      setError(t.codecLab.failed);
    } finally {
      setBusy(false);
    }
  }

  const csv = () => `${['codec,target_kbps,real_kbps,bytes,ratio,encode_x,decode_x', ...rows.map((row) => [row.kind, row.kbps, row.realKbps?.toFixed(1), row.bytes, row.ratio?.toFixed(2), row.encodeSpeed?.toFixed(1), row.decodeSpeed?.toFixed(1)].join(','))].join('\n')}\n`;
  const speed = (value) => s.speed.replace('{n}', num(value, locale, 0));
  return (
    <>
      <FileDrop onFiles={([file]) => run(file)} accept="audio/*,video/*" icon={TbFileMusic} title={t.speech.drop.title} hint={t.speech.drop.hint} formats={t.speech.drop.formats} busyLabel={busy ? s.busy : undefined} error={error ?? undefined} />
      <div className="tool-actions">
        <button type="button" className="social-btn" disabled={busy} onClick={() => run(null)}>
          <TbWaveSine aria-hidden="true" /> {s.test}
        </button>
      </div>
      <p className="field-hint">{s.hint}</p>
      {original && rows.length > 0 && (
        <div className="panel-group">
          <div className="codec-scroll">
            <table className="codec-table codec-table--numbers" data-testid="codec-audio">
              <thead>
                <tr>
                  <th scope="col">{t.codecLab.codec}</th>
                  <th scope="col">{t.codecLab.compare.columns.target}</th>
                  <th scope="col">{t.codecLab.compare.columns.real}</th>
                  <th scope="col">{t.codecLab.compare.columns.size}</th>
                  <th scope="col">{s.ratio}</th>
                  <th scope="col">{t.codecLab.encode}</th>
                  <th scope="col">{t.codecLab.decode}</th>
                  <th scope="col">{s.listen}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{s.original}</th>
                  <td />
                  <td>{num(1536, locale, 0)} kb/s</td>
                  <td>{kb(original.bytes, locale)}</td>
                  <td colSpan={3} />
                  <td>
                    <audio controls src={original.url} aria-label={s.original} />
                  </td>
                  <td />
                </tr>
                {rows.map((row) => {
                  const name = `${AUDIO_TESTS[row.kind].name}, ${row.kbps} kb/s`;
                  return (
                    <tr key={name}>
                      <th scope="row">{AUDIO_TESTS[row.kind].name}</th>
                      <td>{row.kbps} kb/s</td>
                      {row.error ? (
                        <td colSpan={7} className="codec-no">
                          {row.error === 'unsupported' ? t.codecLab.unsupported : t.codecLab.runFailed}
                        </td>
                      ) : (
                        <>
                          <td>{num(row.realKbps, locale, 0)} kb/s</td>
                          <td>{kb(row.bytes, locale)}</td>
                          <td>{num(row.ratio, locale)}×</td>
                          <td>{speed(row.encodeSpeed)}</td>
                          <td>{speed(row.decodeSpeed)}</td>
                          <td>
                            <audio controls src={row.url} aria-label={name} />
                          </td>
                          <td>
                            <button type="button" className="icon-btn" aria-label={t.codecLab.save.replace('{name}', name)} onClick={() => saveBlob(row.blob, `${row.kind}-${row.kbps}.${row.ext}`)}>
                              <TbDownload aria-hidden="true" />
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="tool-actions">
            <button type="button" className="social-btn" onClick={() => saveText(csv(), 'audio-comparison.csv', 'text/csv')}>
              <TbTable aria-hidden="true" /> {t.codecLab.saveCsv}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
