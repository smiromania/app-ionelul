import {
  TbArrowsMinimize,
  TbBackground,
  TbFileTypePdf,
  TbQrcode,
  TbResize,
  TbScan,
  TbTextScan2,
  TbTool,
  TbTransform,
} from 'react-icons/tb';

const ICONS = {
  'background-remover': TbBackground,
  'image-compressor': TbArrowsMinimize,
  'image-resizer': TbResize,
  'image-converter': TbTransform,
  ocr: TbTextScan2,
  'document-scanner': TbScan,
  'images-to-pdf': TbFileTypePdf,
  'qr-generator': TbQrcode,
};

export default function ToolIcon({ id, ...props }) {
  const Icon = ICONS[id] ?? TbTool;
  return <Icon aria-hidden="true" {...props} />;
}
