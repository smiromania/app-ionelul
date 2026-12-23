# app-ionelul-mcp

The file tools from [app.ionelul.com](https://app.ionelul.com) as a local [MCP](https://modelcontextprotocol.io) server. It runs on your machine over stdio: files are read from your disk and written next to them, nothing is uploaded.

## Install

Claude Code:

```sh
claude mcp add ionelul -- npx -y app-ionelul-mcp@latest
```

Claude Desktop, Cursor and other clients (`mcpServers` in their config):

```json
{
  "mcpServers": {
    "ionelul": { "command": "npx", "args": ["-y", "app-ionelul-mcp@latest"] }
  }
}
```

Requires Node.js 20 or newer. `@latest` makes npx check for a new version each time the client starts the server.

## Tools

### PDF and documents

| Tool | What it does |
| --- | --- |
| `pdf_info` | Pages, page sizes, metadata, encryption, form fields |
| `pdf_merge` | Join PDFs, picking pages from each (`"1-3, 5, 8-"`) |
| `pdf_split` | One file per range, or every N pages |
| `pdf_organize` | Reorder, delete and rotate pages |
| `pdf_edit` | Watermark, page numbers, metadata, password protection; unlock with `password` |
| `pdf_sign` | Place a signature or stamp image on chosen pages (visible, not a certificate signature) |
| `pdf_form_read` / `pdf_form_fill` | Read and fill AcroForm fields, diacritics included |
| `pdf_to_excel` | Tables found from the text layout, to `.xlsx` or `.csv` |
| `pdf_to_word` | Editable `.docx` rebuilt from the text layer |
| `pdf_compare` | Words added, removed and changed between two versions of a PDF, with their pages; optional side-by-side PDF with the changes marked, and CSV |
| `office_to_pdf` | `.docx`, `.xlsx`, `.pptx`, `.odp` to PDF without Office |
| `document_anonymize` | Hide names, addresses, national ID numbers (CNP, PESEL, SSN…), phones, e-mails, IBANs in `.docx` or text; returns only counts, never the originals |
| `legal_deadline` | Last day of a legal term: Romanian procedure codes, Civil Code, EU Regulation 1182/71 or plain days, with public holidays of 17 countries, explained step by step |
| `legal_letter` | GDPR requests (access, rectification, erasure, objection, portability, withdrawal of consent), a formal notice to pay or a power of attorney, in 14 languages, as PDF, `.docx` or text |
| `images_to_pdf` | Images to one PDF, A4/Letter or page per image size |
| `efactura_read` | Read a Romanian e-Factura (XML or ANAF SPV `.zip`) and check its totals |
| `efactura_to_pdf` | Readable A4 PDF of each invoice |
| `invoice_to_pdf` | Invoice, proforma or quote PDF with VAT per rate and a logo, in 14 languages |
| `romanian_salary` | Romanian pay from gross, net or employer's cost: CAS, CASS, deductions, tax, CAM, for the 2026 and 2027 rules |
| `romanian_business_tax` | What is left in a year as PFA, SRL (1% or 16%) or employee from the same income |
| `cv_to_pdf` | CV typeset with XeLaTeX from structured details (Classic, Modern or Academic template, projects and awards, section titles in 14 languages) or your own `.tex` |
| `ocr_image` | Text from scans, screenshots and photos, in 14 languages |

### Images

| Tool | What it does |
| --- | --- |
| `image_convert` | Convert between JPEG, PNG, WebP and AVIF, compress, resize (Squoosh codecs) |
| `image_to_svg` | Trace a logo or drawing into SVG paths |
| `image_palette` | Main colours with their share |
| `image_metadata_read` | GPS position, camera, dates and author from EXIF, XMP and IPTC |
| `image_strip_metadata` | Lossless removal of EXIF, GPS, XMP and IPTC from JPEG, PNG, WebP |
| `favicon_create` | `favicon.ico`, PNG icons, `site.webmanifest` and the `<link>` tags |
| `logo_create` | Simple SVG logo: a shape with initials, the name and a tagline, in colour presets or your own colours |
| `gif_create` | Animated GIF from images |
| `image_upscale` | Enlarge 2× or 4× with Real-ESRGAN AI, transparency kept |
| `image_remove_background` | Cut out the subject with the ormbg AI model: transparent PNG/WebP/AVIF or a new colour, optionally cropped to the subject |
| `qr_create` | QR code (SVG with styles, or PNG) for text, links, Wi-Fi, contacts, events and more |
| `barcode_create` | EAN, UPC, ISBN, Code 128/39/93, ITF-14, GS1-128, Codabar, Data Matrix, PDF417, Aztec as SVG (mm) or PNG (DPI) |
| `code_read` | Decode every QR code and barcode in an image and explain its content |

### Video

| Tool | What it does |
| --- | --- |
| `video_convert` | Any video ffmpeg reads (AVI, WMV, FLV, H.266/VVC with ffmpeg 7+…) to MP4, MOV, MKV, WebM, MPEG-TS or AVI with H.264, H.265, AV1, VP9 or VP8, or the streams copied as they are (MKV to MP4 in seconds); the sound to MP3, M4A, OGG, WAV; compress, shrink, trim, mute |
| `video_to_gif` | Animated GIF from a clip of up to 60 s, with a palette made for that clip |
| `video_upscale` | Enlarge a clip of up to 60 s 2× or 4× with Real-ESRGAN AI, frame by frame, up to 4K; sound kept, OpenCV `mp4v` read too |
| `video_frames` | Still images every N seconds, a set number spread over the clip, one per scene change, or every frame, as PNG/JPG/WebP named by their time |
| `video_remove_background` | Key out a green/blue screen or plain wall (colour found from the frame edges, or given) into a transparent WebM (VP9 alpha) or an MP4 on a new colour; sound kept |
| `video_remove_watermark` | Remove a logo, channel watermark, date stamp or burnt-in text that stays in place: areas given in pixels or found automatically by comparing frames, filled from around them (delogo) or blurred; MP4, sound kept |
| `audio_denoise` | Remove background noise (fans, traffic, hum, keyboard) with RNNoise from any audio or video; WAV/MP3/M4A/FLAC/OGG, or the video with its sound cleaned |
| `speech_to_text` | Transcribe any audio or video with Whisper AI into text, SRT or WebVTT subtitles; about 100 languages detected automatically, or translated into English; can tell up to 6 speakers apart |
| `text_to_speech` | Text or a `.txt`/`.md` file read by natural AI voices (Supertonic 3, 31 languages, 10 voices, dialogues) into WAV/MP3/M4A/FLAC/OGG, with SRT or WebVTT subtitles |
| `audio_separate` | A song split into vocals, drums, bass and other instruments with HTDemucs: karaoke, a cappella, or a mix at your own volumes |

### Nutrition

| Tool | What it does |
| --- | --- |
| `nutrition_targets` | Daily calories, protein, carbs, fat, fibre and water from age, height, weight, activity and goal (Mifflin-St Jeor), plus BMI |
| `food_search` | About 170 everyday foods and Romanian dishes, per 100 g and per usual portion, named in 14 languages |
| `meal_nutrition` | Totals for a meal from those foods (grams or portions) and your own items |
| `food_barcode` | A packaged product's nutrition from its EAN/UPC barcode, from Open Food Facts |
| `recipe_suggest` | Built-in recipes that fit the calories and protein left in the day, with steps in 14 languages |

### Text and utilities

| Tool | What it does |
| --- | --- |
| `romanian_diacritics` | Add missing ă â î ș ț, fix ş ţ, or remove diacritics |
| `text_stats` | Words, characters, sentences, reading time, keywords |
| `text_case` | Upper, title, camel, snake, kebab… and line clean-ups |
| `text_diff` | Unified diff of two texts or files |
| `markdown_to_html` | Markdown to a styled HTML page |
| `regex_test` | Matches, groups and replacement for a regular expression |
| `regex_generate` | A regular expression from examples (and counter-examples), a description (email, IBAN, CNP, dates…) or a format like `DD.MM.YYYY`, without AI |
| `text_summarize` | Extractive summary in any language: the key sentences, word for word and in order |
| `translate` | Offline translation between 15 languages (OPUS-MT, M2M100) of text or `.txt`, `.md`, `.srt`, `.vtt`, `.csv` files, keeping lines and subtitle timings |
| `base64` | Base64 for text and files, URL encoding |
| `password_generate` | Passwords, passphrases and PINs from a secure random source, with entropy |
| `uuid` | UUID v4 / v7, or inspect one |
| `lorem_ipsum` | Placeholder text |
| `unit_convert` | Length, mass, volume, temperature, speed, data, energy and more |
| `currency_convert` | Amounts between currencies at the daily ECB reference rates |
| `timestamp_convert` | Unix timestamps and wall times across time zones |
| `color_convert` | Colour formats, WCAG contrast and the nearest passing colour |
| `file_checksum` | MD5, SHA-1/2/3, BLAKE3, CRC32, xxHash64; verify against a hash or `SHA256SUMS` |
| `archive_create` | ZIP from files and folders (level: none to maximum), or GZIP for one file |
| `archive_extract` | Extract ZIP, GZ or TGZ into a folder; `../` entries are skipped |

### Craft apps

| Tool | What it does |
| --- | --- |
| `craft_apps` | The Craft apps (photos, RAW, vectors, UI design, layout, video, motion, materials, textures, documents, spreadsheets, presentations, PDF, audio, CAD) and whether each runs here |
| `craft_tools` | One app's own tools, searchable, with their input schemas on request |
| `craft_call` | Calls one of those tools; the app stays open headless between calls |

Outputs never replace an existing file unless the call passes `overwrite: true`.

The Craft apps are [storytold](https://github.com/storytold)'s open-source editors (MIT or Apache-2.0). Each one ships a command-line build with its own MCP server: the first call for an app downloads that build from its GitHub release into `~/.cache/app-ionelul-mcp/craft` (12-90 MB) and runs it headless. The builds exist for macOS, and for PdfCraft also on Linux; elsewhere the tools say so and point to the browser version. Most apps read and write files only inside your home folder, or inside the folders listed in `CRAFT_ROOTS` (separated like `PATH`); LightCraft, GridCraft and FilmCraft have no such limit and reach any file you can open.

`cv_to_pdf` needs a LaTeX engine: the first call downloads it (~21 MB) from app.ionelul.com, checks it against the sha256 in the server, and caches it in `~/.cache/app-ionelul-mcp/latex`. Only the engine is downloaded; your CV stays on your machine. Set `IONELUL_LATEX_ASSETS` to a folder or URL to load it from somewhere else.

`video_convert`, `video_to_gif`, `video_upscale`, `video_frames`, `video_remove_background`, `video_remove_watermark`, `audio_denoise`, `speech_to_text`, `text_to_speech` and `audio_separate` use the `ffmpeg` installed on your machine (`brew install ffmpeg`, `sudo apt install ffmpeg` or `winget install ffmpeg`); set `FFMPEG_PATH` to use another binary. ffmpeg itself is not bundled or downloaded.

`image_upscale` and `video_upscale` run Real-ESRGAN on ONNX Runtime. To keep the server small, ONNX Runtime (about 113 MB) is not part of the package: the first upscale installs it with npm into `~/.cache/app-ionelul-mcp`, and the model (2.5 or 4.9 MB) is downloaded from app.ionelul.com, checked against its sha256 and cached there too. Set `IONELUL_UPSCALE_MODELS` to a folder or URL to load the models from somewhere else.

`text_to_speech` and `audio_separate` run on the same ONNX Runtime. Their models are downloaded from the Hugging Face hub on first use, checked against their sha256 and cached in `~/.cache/app-ionelul-mcp`: Supertonic 3 (398 MB, OpenRAIL-M, whose [licence](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE) forbids harmful uses such as impersonation) and HTDemucs (181 MB, MIT).

`image_remove_background`, `speech_to_text` and `translate` run the web app's AI models (ormbg, Whisper, pyannote and WeSpeaker for telling speakers apart, OPUS-MT and M2M100) with Transformers.js on ONNX Runtime. Like ONNX Runtime for upscaling, Transformers.js (about 450 MB with ONNX Runtime) is not part of the package: the first call installs it with npm into `~/.cache/app-ionelul-mcp`, and each model is downloaded from the Hugging Face hub into `~/.cache/app-ionelul-mcp/huggingface`. Your files stay on your machine.

`food_barcode` and `currency_convert` make one public request each (the barcode to Open Food Facts, the rate list from the ECB via Frankfurter); nothing else about you is sent.

`ocr_image` downloads each language's model (2-15 MB) from app.ionelul.com on first use and caches it in `~/.cache/app-ionelul-mcp/tesseract`; set `IONELUL_TESSERACT_LANG` to load them from elsewhere.

Not in the server, because they need a browser canvas, video codecs or large AI models: PDF compression, redaction, OCR of scanned PDFs (and scanned pages in `pdf_to_word`), face blurring, watermark removal, text to speech and recording, and GIF/WebP/BMP pictures inside Office files (they show as placeholders).

## License

MIT. The bundled third-party code and data keep their own licenses, listed in `dist/THIRD-PARTY-NOTICES.txt`.
