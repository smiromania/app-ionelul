import {
  TbArrowsMinimize,
  TbBackground,
  TbBarcode,
  TbBlur,
  TbIdBadge2,
  TbLineScan,
  TbMapPinOff,
  TbFileInvoice,
  TbFileTypePdf,
  TbFiles,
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
  'passport-photo': TbIdBadge2,
  'blur-faces': TbBlur,
  'image-metadata': TbMapPinOff,
  ocr: TbTextScan2,
  'document-scanner': TbScan,
  'e-factura': TbFileInvoice,
  'pdf-tools': TbFiles,
  'images-to-pdf': TbFileTypePdf,
  'qr-generator': TbQrcode,
  'qr-scanner': TbLineScan,
  'barcode-generator': TbBarcode,
};

export default function ToolIcon({ id, ...props }) {
  const Icon = ICONS[id] ?? TbTool;
  return <Icon aria-hidden="true" {...props} />;
}
