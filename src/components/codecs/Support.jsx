import { useEffect, useState } from 'react';
import { TbTable } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import { LAYERS, NAMES, SIZES, readSupport } from '../../tools/codecs/config';
import { saveText } from './format';

const modes = (hw, sw) => [hw && 'HW', sw && 'SW'].filter(Boolean).join(' + ');

function Mark({ on, text }) {
  const { t } = useI18n();
  return <span className={on ? 'codec-yes' : 'codec-no'}>{on ? (text ?? t.codecLab.yes) : t.codecLab.no}</span>;
}

function toCsv({ video, audio, images }) {
  const rows = [['kind', 'codec', 'string', 'size', 'decode', 'encode']];
  for (const row of video) for (const size of row.sizes) rows.push(['video', row.family, row.codec, size.name, modes(size.decHw, size.decSw), modes(size.encHw, size.encSw)]);
  for (const row of video) row.layers.forEach((on, i) => rows.push(['layers', row.family, LAYERS[i], '720p', '', on ? 'yes' : 'no']));
  for (const row of audio) rows.push(['audio', row.name, row.codec, '', row.decode ? 'yes' : 'no', row.encode ? 'yes' : 'no']);
  for (const row of images) rows.push(['picture', row.type, '', '', row.decode ? 'yes' : 'no', '']);
  return `${rows.map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n')}\n`;
}

export default function Support() {
  const { t } = useI18n();
  const s = t.codecLab;
  const [data, setData] = useState(null);
  useEffect(() => {
    let gone = false;
    readSupport().then((found) => !gone && setData(found));
    return () => {
      gone = true;
    };
  }, []);

  if (!data) return <p className="field-hint" role="status">{s.support.checking}</p>;
  return (
    <div className="codec-support" data-testid="codec-support">
      <div className="panel-group">
        <h2 className="panel-group__title">{s.support.video}</h2>
        <p className="field-hint">{s.support.videoHint}</p>
        <div className="codec-scroll">
          <table className="codec-table">
            <thead>
              <tr>
                <th scope="col">{s.codec}</th>
                {[s.decode, s.encode].flatMap((name) => SIZES.map(([size]) => <th key={name + size} scope="col">{`${name} ${size}`}</th>))}
              </tr>
            </thead>
            <tbody>
              {data.video.map((row) => (
                <tr key={row.family}>
                  <th scope="row">{NAMES[row.family]}</th>
                  {['dec', 'enc'].flatMap((way) => row.sizes.map((size) => <td key={way + size.name}><Mark on={size[`${way}Hw`] || size[`${way}Sw`]} text={modes(size[`${way}Hw`], size[`${way}Sw`])} /></td>))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="panel-group">
        <h2 className="panel-group__title">{s.support.layers}</h2>
        <p className="field-hint">{s.support.layersHint}</p>
        <div className="codec-scroll">
          <table className="codec-table">
            <thead>
              <tr>
                <th scope="col">{s.codec}</th>
                {LAYERS.map((name) => <th key={name} scope="col">{name}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.video.map((row) => (
                <tr key={row.family}>
                  <th scope="row">{NAMES[row.family]}</th>
                  {row.layers.map((on, i) => <td key={LAYERS[i]}><Mark on={on} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="codec-columns">
        <div className="panel-group">
          <h2 className="panel-group__title">{s.support.audio}</h2>
          <table className="codec-table">
            <thead>
              <tr>
                <th scope="col">{s.codec}</th>
                <th scope="col">{s.decode}</th>
                <th scope="col">{s.encode}</th>
              </tr>
            </thead>
            <tbody>
              {data.audio.map((row) => (
                <tr key={row.name}>
                  <th scope="row">{row.name}</th>
                  <td><Mark on={row.decode} /></td>
                  <td><Mark on={row.encode} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel-group">
          <h2 className="panel-group__title">{s.support.images}</h2>
          <table className="codec-table">
            <tbody>
              {data.images.map((row) => (
                <tr key={row.type}>
                  <th scope="row">{row.type.slice(6).toUpperCase()}</th>
                  <td><Mark on={row.decode} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel-group">
          <h2 className="panel-group__title">{s.support.interfaces}</h2>
          <table className="codec-table">
            <tbody>
              {data.interfaces.map((row) => (
                <tr key={row.name}>
                  <th scope="row"><code>{row.name}</code></th>
                  <td><Mark on={row.present} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="tool-actions">
        <button type="button" className="social-btn" onClick={() => saveText(toCsv(data), 'codec-support.csv', 'text/csv')}>
          <TbTable aria-hidden="true" /> {s.saveCsv}
        </button>
      </div>
    </div>
  );
}
