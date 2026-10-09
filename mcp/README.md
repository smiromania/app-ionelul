# app-ionelul-mcp

The file tools from [app.ionelul.com](https://app.ionelul.com) as a local [MCP](https://modelcontextprotocol.io) server. It runs on your machine over stdio: files are read from your disk and written next to them, nothing is uploaded.

## Install

Claude Code:

```sh
claude mcp add ionelul -- npx -y app-ionelul-mcp
```

Claude Desktop, Cursor and other clients (`mcpServers` in their config):

```json
{
  "mcpServers": {
    "ionelul": { "command": "npx", "args": ["-y", "app-ionelul-mcp"] }
  }
}
```

Requires Node.js 20 or newer.

## Tools

| Tool | What it does |
| --- | --- |
| `pdf_info` | Pages, page sizes, metadata, encryption, form fields |
| `pdf_merge` | Join PDFs, picking pages from each (`"1-3, 5, 8-"`) |
| `pdf_split` | One file per range, or every N pages |
| `pdf_organize` | Reorder, delete and rotate pages |
| `pdf_edit` | Watermark, page numbers, metadata, password protection; unlock with `password` |
| `pdf_form_read` / `pdf_form_fill` | Read and fill AcroForm fields, diacritics included |
| `pdf_to_excel` | Tables found from the text layout, to `.xlsx` or `.csv` |
| `pdf_to_word` | Editable `.docx` rebuilt from the text layer |
| `office_to_pdf` | `.docx`, `.xlsx`, `.pptx`, `.odp` to PDF without Office |
| `efactura_read` | Read a Romanian e-Factura (XML or ANAF SPV `.zip`) and check its totals |
| `efactura_to_pdf` | Readable A4 PDF of each invoice |
| `image_strip_metadata` | Lossless removal of EXIF, GPS, XMP and IPTC from JPEG, PNG, WebP |
| `file_checksum` | MD5, SHA-1/2/3, BLAKE3, CRC32, xxHash64; verify against a hash or `SHA256SUMS` |

Outputs never replace an existing file unless the call passes `overwrite: true`.

Not yet in the server: OCR, PDF compression, redaction, scanned pages in `pdf_to_word`, and GIF/WebP/BMP pictures inside Office files (they show as placeholders).
