import { Link } from 'react-router-dom';
import useI18n from '../../i18n/useI18n';
import RelatedTools from '../RelatedTools';

/** Open-source credits per tool; libheif and libjxl are listed wherever HEIC and JXL input is accepted. */
const CREDITS = {
  jsquash: [
    { name: 'Squoosh codecs via jSquash', url: 'https://github.com/jamsinclair/jSquash', license: 'Apache-2.0' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  efactura: [
    { name: 'pdf-lib', url: 'https://github.com/cantoo-scribe/pdf-lib', license: 'MIT' },
    { name: 'IBM Plex Sans', url: 'https://github.com/IBM/plex', license: 'OFL-1.1' },
  ],
  mediapipe: [
    { name: 'MediaPipe', url: 'https://github.com/google-ai-edge/mediapipe', license: 'Apache-2.0' },
    { name: 'ormbg', url: 'https://huggingface.co/schirrmacher/ormbg', license: 'Apache-2.0' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  blur: [
    { name: 'MediaPipe', url: 'https://github.com/google-ai-edge/mediapipe', license: 'Apache-2.0' },
    { name: 'YOLOS plate detector', url: 'https://huggingface.co/nickmuchi/yolos-small-finetuned-license-plate-detection', license: 'YOLOS: Apache-2.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
  ],
  pdfCompare: [
    { name: 'PDF.js', url: 'https://github.com/mozilla/pdf.js', license: 'Apache-2.0' },
    { name: 'jsdiff', url: 'https://github.com/kpdecker/jsdiff', license: 'BSD-3-Clause' },
    { name: 'Tesseract.js', url: 'https://github.com/naptha/tesseract.js', license: 'Apache-2.0' },
    { name: 'pdf-lib', url: 'https://github.com/cantoo-scribe/pdf-lib', license: 'MIT' },
  ],
  textBehind: [
    { name: 'ormbg', url: 'https://huggingface.co/schirrmacher/ormbg', license: 'Apache-2.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
  ],
  autoSubtitles: [
    { name: 'Whisper', url: 'https://github.com/openai/whisper', license: 'MIT' },
    { name: 'pyannote segmentation', url: 'https://huggingface.co/pyannote/segmentation-3.0', license: 'MIT' },
    { name: 'WeSpeaker', url: 'https://huggingface.co/pyannote/wespeaker-voxceleb-resnet34-LM', license: 'CC-BY-4.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' },
  ],
  demucs: [
    { name: 'HTDemucs', url: 'https://github.com/facebookresearch/demucs', license: 'MIT' },
    { name: 'demucs-web', url: 'https://github.com/timcsy/demucs-web', license: 'MIT' },
    { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT' },
  ],
  depth: [
    { name: 'Depth Anything V2 Small', url: 'https://huggingface.co/onnx-community/depth-anything-v2-small', license: 'Apache-2.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' },
  ],
  supertonic: [
    { name: 'Supertonic 3', url: 'https://huggingface.co/Supertone/supertonic-3', license: 'OpenRAIL-M' },
    { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT' },
  ],
  codecLab: [{ name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' }],
  behaviour: [
    { name: 'MediaPipe Face Landmarker', url: 'https://github.com/google-ai-edge/mediapipe', license: 'Apache-2.0' },
    { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT' },
    { name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' },
    { name: 'FFmpeg via ffmpeg.wasm', url: 'https://github.com/ffmpegwasm/ffmpeg.wasm', license: 'GPL-2.0-or-later' },
  ],
  videoBackground: [
    { name: 'MediaPipe Selfie Segmentation', url: 'https://github.com/google-ai-edge/mediapipe', license: 'Apache-2.0' },
    { name: 'ormbg', url: 'https://huggingface.co/schirrmacher/ormbg', license: 'Apache-2.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' },
  ],
  videoWatermark: [
    { name: 'MI-GAN', url: 'https://github.com/Picsart-AI-Research/MI-GAN', license: 'MIT' },
    { name: 'LaMa', url: 'https://github.com/advimman/lama', license: 'Apache-2.0' },
    { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT' },
    { name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' },
  ],
  altText: [
    { name: 'Florence-2', url: 'https://huggingface.co/microsoft/Florence-2-base-ft', license: 'MIT' },
    { name: 'OPUS-MT (Helsinki-NLP)', url: 'https://github.com/Helsinki-NLP/Opus-MT', license: 'CC-BY-4.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  translator: [
    { name: 'OPUS-MT (Helsinki-NLP)', url: 'https://github.com/Helsinki-NLP/Opus-MT', license: 'CC-BY-4.0' },
    { name: 'M2M100', url: 'https://huggingface.co/facebook/m2m100_418M', license: 'MIT' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'PDF.js', url: 'https://github.com/mozilla/pdf.js', license: 'Apache-2.0' },
    { name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT' },
  ],
  photoRestorer: [
    { name: 'DeOldify', url: 'https://github.com/jantic/DeOldify', license: 'MIT' },
    { name: 'GFPGAN', url: 'https://github.com/TencentARC/GFPGAN', license: 'Apache-2.0' },
    { name: 'MI-GAN', url: 'https://github.com/Picsart-AI-Research/MI-GAN', license: 'MIT' },
    { name: 'LaMa', url: 'https://github.com/advimman/lama', license: 'Apache-2.0' },
    { name: 'MediaPipe', url: 'https://github.com/google-ai-edge/mediapipe', license: 'Apache-2.0' },
    { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  objectEraser: [
    { name: 'EdgeTAM', url: 'https://github.com/facebookresearch/EdgeTAM', license: 'Apache-2.0' },
    { name: 'MI-GAN', url: 'https://github.com/Picsart-AI-Research/MI-GAN', license: 'MIT' },
    { name: 'LaMa', url: 'https://github.com/advimman/lama', license: 'Apache-2.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  letters: [
    { name: 'pdf-lib', url: 'https://github.com/cantoo-scribe/pdf-lib', license: 'MIT' },
    { name: 'IBM Plex Sans', url: 'https://github.com/IBM/plex', license: 'OFL-1.1' },
    { name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT' },
  ],
  anonymizer: [
    { name: 'BERT multilingual NER (Davlan)', url: 'https://huggingface.co/Davlan/bert-base-multilingual-cased-ner-hrl', license: 'AFL-3.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'PDF.js', url: 'https://github.com/mozilla/pdf.js', license: 'Apache-2.0' },
    { name: 'pdf-lib', url: 'https://github.com/cantoo-scribe/pdf-lib', license: 'MIT' },
    { name: 'Tesseract.js', url: 'https://github.com/naptha/tesseract.js', license: 'Apache-2.0' },
    { name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT' },
  ],
  inpaint: [
    { name: 'MI-GAN', url: 'https://github.com/Picsart-AI-Research/MI-GAN', license: 'MIT' },
    { name: 'LaMa', url: 'https://github.com/advimman/lama', license: 'Apache-2.0' },
    { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  exifr: [
    { name: 'exifr', url: 'https://github.com/MikeKovarik/exifr', license: 'MIT' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  zxing: [
    { name: 'zxing-cpp', url: 'https://github.com/zxing-cpp/zxing-cpp', license: 'Apache-2.0' },
    { name: 'zxing-wasm', url: 'https://github.com/Sec-ant/zxing-wasm', license: 'MIT' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  nutrition: [
    { name: 'Open Food Facts', url: 'https://world.openfoodfacts.org/data', license: 'ODbL 1.0 (database), DbCL (contents)' },
    { name: 'USDA FoodData Central', url: 'https://fdc.nal.usda.gov/', license: 'CC0 1.0' },
    { name: 'zxing-cpp', url: 'https://github.com/zxing-cpp/zxing-cpp', license: 'Apache-2.0' },
    { name: 'zxing-wasm', url: 'https://github.com/Sec-ant/zxing-wasm', license: 'MIT' },
  ],
  bwip: [
    { name: 'bwip-js', url: 'https://github.com/metafloor/bwip-js', license: 'MIT' },
    { name: 'zxing-cpp', url: 'https://github.com/zxing-cpp/zxing-cpp', license: 'Apache-2.0' },
    { name: 'pdf-lib', url: 'https://github.com/cantoo-scribe/pdf-lib', license: 'MIT' },
  ],
  diff: [{ name: 'jsdiff', url: 'https://github.com/kpdecker/jsdiff', license: 'BSD-3-Clause' }],
  diacritics: [
    { name: 'FrequencyWords', url: 'https://github.com/hermitdave/FrequencyWords', license: 'CC BY-SA 4.0' },
    { name: 'hunspell ro (dictionary-ro)', url: 'https://github.com/wooorm/dictionaries', license: 'MPL-1.1' },
  ],
  eff: [{ name: 'EFF large wordlist', url: 'https://www.eff.org/dice', license: 'CC BY 3.0 US' }],
  gifenc: [{ name: 'gifenc', url: 'https://github.com/mattdesl/gifenc', license: 'MIT' }],
  gifencHeic: [
    { name: 'gifenc', url: 'https://github.com/mattdesl/gifenc', license: 'MIT' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  pptx: [
    { name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT' },
    { name: 'pdf-lib', url: 'https://github.com/cantoo-scribe/pdf-lib', license: 'MIT' },
    { name: 'IBM Plex Sans', url: 'https://github.com/IBM/plex', license: 'OFL-1.1' },
  ],
  markdown: [
    { name: 'marked', url: 'https://github.com/markedjs/marked', license: 'MIT' },
    { name: 'DOMPurify', url: 'https://github.com/cure53/DOMPurify', license: 'MPL-2.0 OR Apache-2.0' },
  ],
  latex: [
    { name: 'TeX Live (XeTeX, xdvipdfmx, LaTeX packages)', url: '/latex/LICENSES.json', license: 'free licenses, per package' },
    { name: 'BusyTeX', url: 'https://github.com/busytex/busytex', license: 'MIT' },
    { name: 'WasmTeX', url: 'https://github.com/bofeizhu/wasmtex', license: 'MIT' },
    { name: 'Linux Libertine / Biolinum', url: 'https://sourceforge.net/projects/linuxlibertine/', license: 'OFL-1.1 / GPL-2.0' },
    { name: 'PDF.js', url: 'https://github.com/mozilla/pdf.js', license: 'Apache-2.0' },
  ],
  tracer: [{ name: 'imagetracerjs', url: 'https://github.com/jankovicsandras/imagetracerjs', license: 'Unlicense' }],
  mediabunny: [{ name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' }],
  videoConverter: [
    { name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' },
    { name: 'ffmpeg.wasm', url: 'https://github.com/ffmpegwasm/ffmpeg.wasm', license: 'MIT' },
    { name: 'FFmpeg (x264, x265, libvpx, LAME, Opus, Vorbis)', url: 'https://ffmpeg.org/legal.html', license: 'GPL-2.0-or-later' },
  ],
  office: [
    { name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT' },
    { name: 'pdf-lib', url: 'https://github.com/cantoo-scribe/pdf-lib', license: 'MIT' },
    { name: 'IBM Plex Sans', url: 'https://github.com/IBM/plex', license: 'OFL-1.1' },
  ],
  pdfjs: [
    { name: 'PDF.js', url: 'https://github.com/mozilla/pdf.js', license: 'Apache-2.0' },
    { name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT' },
  ],
  fflate: [{ name: 'fflate', url: 'https://github.com/101arrowz/fflate', license: 'MIT' }],
  hashwasm: [{ name: 'hash-wasm', url: 'https://github.com/Daninet/hash-wasm', license: 'MIT' }],
  heic: [
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  videoUpscaler: [
    { name: 'Real-ESRGAN', url: 'https://github.com/xinntao/Real-ESRGAN', license: 'BSD-3-Clause' },
    { name: 'ONNX Runtime Web', url: 'https://github.com/microsoft/onnxruntime', license: 'MIT' },
    { name: 'Mediabunny', url: 'https://github.com/Vanilagy/mediabunny', license: 'MPL-2.0' },
  ],
  swin2sr: [
    { name: 'Swin2SR', url: 'https://github.com/mv-lab/swin2sr', license: 'Apache-2.0' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
  whisper: [
    { name: 'Whisper', url: 'https://github.com/openai/whisper', license: 'MIT' },
    { name: 'Transformers.js', url: 'https://github.com/huggingface/transformers.js', license: 'Apache-2.0' },
    { name: 'OPUS-MT (Helsinki-NLP)', url: 'https://github.com/Helsinki-NLP/Opus-MT', license: 'CC-BY-4.0' },
    { name: 'M2M100', url: 'https://huggingface.co/facebook/m2m100_418M', license: 'MIT' },
    { name: 'RNNoise', url: 'https://github.com/xiph/rnnoise', license: 'BSD-3-Clause' },
    { name: 'rnnoise-wasm', url: 'https://github.com/shiguredo/rnnoise-wasm', license: 'Apache-2.0' },
  ],
  rnnoise: [
    { name: 'RNNoise', url: 'https://github.com/xiph/rnnoise', license: 'BSD-3-Clause' },
    { name: 'rnnoise-wasm', url: 'https://github.com/shiguredo/rnnoise-wasm', license: 'Apache-2.0' },
  ],
  tesseract: [
    { name: 'Tesseract.js', url: 'https://github.com/naptha/tesseract.js', license: 'Apache-2.0' },
    { name: 'libheif via heic-to', url: 'https://github.com/strukturag/libheif', license: 'LGPL-3.0' },
    { name: 'libjxl via jSquash', url: 'https://github.com/libjxl/libjxl', license: 'BSD-3-Clause' },
  ],
};

/**
 * Feedback link, open-source credits, "How it works" and FAQ: the same block
 * at the bottom of every tool page.
 */
export default function ToolFooter({ tool, credits, how, faq }) {
  const { t, to } = useI18n();
  const list = Array.isArray(credits) ? credits : (CREDITS[credits] ?? []);

  return (
    <>
      <p className="tool-feedback">
        <Link to={`${to('/feedback')}?tool=${tool.id}`} className="link-normal">
          {t.tool.feedbackLink}
        </Link>
      </p>
      {list.length > 0 && (
        <p className="tool-credits">
          {t.tool.credits}{' '}
          {list.map((credit, i) => (
            <span key={credit.name}>
              {i > 0 && ' · '}
              <a href={credit.url} target="_blank" rel="noreferrer">
                {credit.name}
              </a>{' '}
              ({credit.license})
            </span>
          ))}
        </p>
      )}

      <section className="tool-info" aria-labelledby="how-heading">
        <h2 id="how-heading" className="section-heading">
          {t.tool.howHeading}
        </h2>
        <ol className="how-steps">
          {how.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <RelatedTools id={tool.id} placement="inline" />

      <section className="tool-info" aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="section-heading">
          {t.tool.faqHeading}
        </h2>
        <div className="faq">
          {faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
