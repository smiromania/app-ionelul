import { TbPhotoUp } from 'react-icons/tb';
import useI18n from '../../i18n/useI18n';
import FileDrop from './FileDrop';
import useImageFiles, { IMAGE_ACCEPT } from './useImageFiles';

/**
 * Image input for the image tools. HEIC photos are converted before `onFile`
 * sees them (see ./heic.js).
 *
 * @param {object}   props
 * @param {(file: File) => void} props.onFile  Called once per accepted file.
 * @param {string}   [props.error]    Error from the tool itself, shown below.
 * @param {boolean}  [props.multiple] Accept several files at once.
 * @param {boolean}  [props.camera]   Also offer "Take a photo" on phones.
 */
export default function Dropzone({ onFile, error, multiple = false, camera = false }) {
  const { t } = useI18n();
  const { accept, converting, error: fileError } = useImageFiles(onFile);

  return (
    <FileDrop
      onFiles={accept}
      accept={IMAGE_ACCEPT}
      multiple={multiple}
      icon={TbPhotoUp}
      title={multiple ? t.tool.drop.titleMultiple : t.tool.drop.title}
      hint={t.tool.drop.hint}
      formats={t.tool.drop.formats}
      cameraLabel={camera ? t.tool.drop.camera : undefined}
      busyLabel={converting ? t.tool.drop.converting : undefined}
      error={fileError ?? error}
    />
  );
}
