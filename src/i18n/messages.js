/**
 * Every user-facing string, per locale. Plain data: scripts/prerender.js reads
 * the `meta` blocks under Node to write each page's <title> and description.
 *
 * Titles stay under ~60 characters and descriptions under ~155 so Google shows
 * them whole instead of truncating mid-sentence.
 */
export const messages = {
  en: {
    meta: {
      home: {
        title: 'Free Online Tools: Background Remover, OCR & More',
        description:
          'Free browser tools by Ionel Stefan: remove image backgrounds, extract text with OCR, scan documents, compress images. No sign-up, files stay on your device.',
      },
      feedback: {
        title: 'Feedback & Feature Requests | app.ionelul.com',
        description:
          'Found a bug or missing a tool? Send a fix or feature request for the free tools on app.ionelul.com.',
      },
      notFound: {
        title: '404: Page Not Found | app.ionelul.com',
        description: 'The requested page does not exist on app.ionelul.com.',
      },
    },
    skipLink: 'Skip to content',
    nav: {
      label: 'Main',
      home: 'Tools',
      feedback: 'Feedback',
      mainSite: 'ionelul.com',
      mainSiteAria: 'ionelul.com, main site',
      logoAria: 'app.ionelul.com, home',
      language: 'Language',
    },
    boot: ['app.ionelul.com --boot', 'loading tools ... [ok]', 'mounting routes ... [ok]', 'ready.'],
    home: {
      heading: 'Free tools that run in your browser',
      lead: 'Small, focused utilities for images and documents. No sign-up, no watermarks, no limits.',
      privacy:
        'Your files are processed on your own device and are never uploaded to a server.',
      facts: ['100% free', 'Runs locally', 'No account'],
      toolsHeading: 'Tools',
      soon: 'Soon',
      open: 'Open',
      feedbackHeading: 'Missing something?',
      feedbackText:
        'Found a bug, or want a tool that is not here yet? Tell me and I will look into it.',
      feedbackCta: 'Send feedback',
    },
    categories: {
      image: 'Image',
      document: 'Documents',
      utility: 'Utilities',
    },
    tools: {
      'background-remover': {
        name: 'Background Remover',
        description: 'Cut the background out of a photo and get a transparent PNG.',
      },
      'image-compressor': {
        name: 'Image Compressor',
        description: 'Shrink JPG, PNG and WebP files with a live before/after preview.',
      },
      'image-resizer': {
        name: 'Image Resizer',
        description: 'Resize or crop images to exact pixels or a percentage.',
      },
      'image-converter': {
        name: 'Image Converter',
        description: 'Convert between PNG, JPG, WebP and more, in bulk.',
      },
      ocr: {
        name: 'OCR: Image to Text',
        description: 'Extract editable text from images and screenshots, in English or Romanian.',
      },
      'document-scanner': {
        name: 'Document Scanner',
        description: 'Turn a phone photo of a page into a clean, flat scan.',
      },
      'images-to-pdf': {
        name: 'Images to PDF',
        description: 'Combine several images into one PDF, in the order you choose.',
      },
      'qr-generator': {
        name: 'QR Code Generator',
        description: 'Make QR codes for links, text or Wi-Fi, and download them as PNG or SVG.',
      },
    },
    tool: {
      feedbackLink: 'Something not working? Send feedback',
      howHeading: 'How it works',
      faqHeading: 'FAQ',
      drop: {
        title: 'Drop an image here',
        hint: 'or click to choose a file, or paste with Ctrl+V',
        formats: 'PNG, JPG, WebP, AVIF, GIF or BMP',
        invalid: 'That file is not a supported image.',
        tooLarge: 'That image is too large (max {max} megapixels).',
      },
    },
    bgRemover: {
      lead: 'Remove the background from any photo in seconds, right in your browser. Fine-tune the edges, pick a new background and download as PNG, WebP or JPG.',
      status: {
        downloading: 'Downloading the AI model',
        modelNote: 'The model (~{size} MB) downloads once, then your browser keeps it for next time.',
        starting: 'Starting the AI model...',
        processing: 'Removing the background...',
        error: 'Could not process this image.',
        retry: 'Try again',
      },
      view: {
        compare: 'Before / after',
        original: 'Original',
        result: 'Result',
      },
      edges: {
        heading: 'Edges',
        threshold: 'Threshold',
        thresholdHint: 'Higher removes more of the background around the subject.',
        softness: 'Edge softness',
        softnessHint: 'Low gives crisp, hard edges. High keeps fine detail like hair.',
        grow: 'Shrink / grow',
        growHint: 'Pull the edge in (negative) or push it out (positive), in pixels.',
        feather: 'Feather',
        featherHint: 'Blur the edge for a smoother blend.',
        reset: 'Reset edges',
      },
      paint: {
        heading: 'Touch up',
        compare: 'Compare',
        restore: 'Restore',
        erase: 'Erase',
        hint: 'Paint on the image: Restore brings back parts the AI removed, Erase removes what it missed.',
        size: 'Brush size',
        undo: 'Undo',
        reset: 'Clear touch-ups',
      },
      background: {
        heading: 'Background',
        transparent: 'Transparent',
        color: 'Color',
        blur: 'Blurred',
        colorLabel: 'Background color',
        blurLabel: 'Blur strength',
      },
      output: {
        heading: 'Download',
        format: 'Format',
        quality: 'Quality',
        size: 'Size',
        crop: 'Crop to subject',
        jpegNote: 'JPG has no transparency, so the background becomes white.',
        download: 'Download',
        newImage: 'New image',
      },
      how: [
        {
          title: 'Pick a photo',
          text: 'Drop, paste or choose an image. It opens straight in this page and is never sent anywhere.',
        },
        {
          title: 'AI finds the subject',
          text: 'ormbg, an open-source segmentation model, runs on your device and separates the subject from the background.',
        },
        {
          title: 'Tweak and download',
          text: 'Adjust the edges and the background, fix any missed spots with the brush, then save in full resolution as PNG, WebP or JPG.',
        },
      ],
      faq: [
        {
          q: 'Is it really free?',
          a: 'Yes. No account, no watermark and no limit on the number of images or their resolution.',
        },
        {
          q: 'Are my images uploaded anywhere?',
          a: 'No. The AI model is downloaded to your browser and the image is processed on your own device. Nothing you open here leaves your computer or phone.',
        },
        {
          q: 'Why is the first image slow?',
          a: 'The first time, your browser downloads the AI model (45 to 90 MB, depending on your device). After that it is cached and starts in seconds.',
        },
        {
          q: 'Which format should I download?',
          a: 'PNG keeps transparency without any quality loss and works everywhere. WebP keeps transparency in a much smaller file. JPG is the smallest but cannot be transparent.',
        },
      ],
    },
    feedback: {
      heading: 'Feedback',
      lead: 'Report a bug, suggest a fix or ask for a new tool. Messages go straight to my inbox.',
      typeLabel: 'Type',
      types: { bug: 'Bug / fix', feature: 'Feature request', tool: 'New tool idea', other: 'Other' },
      toolLabel: 'Tool',
      toolNone: 'General / not about one tool',
      messageLabel: 'Message',
      messagePlaceholder: 'What happened, or what would you like to see?',
      emailLabel: 'Your email',
      emailHint: 'Optional, only if you want a reply.',
      submit: 'Send feedback',
      sending: 'Sending...',
      success: 'Thanks! Your message was sent.',
      error: 'Something went wrong. Please try again, or email me directly at',
      sendAnother: 'Send another',
    },
    footer: {
      feedback: 'Feedback',
    },
    notFound: {
      heading: 'System Error',
      text: 'The requested tool or page could not be found on this server.',
      back: 'Back to tools',
    },
  },

  ro: {
    meta: {
      home: {
        title: 'Unelte online gratuite: eliminare fundal, OCR și altele',
        description:
          'Unelte gratuite în browser: elimină fundalul pozelor, extrage text cu OCR, scanează documente, comprimă imagini. Fără cont, fișierele rămân pe dispozitiv.',
      },
      feedback: {
        title: 'Feedback și cereri de funcții | app.ionelul.com',
        description:
          'Ai găsit o problemă sau îți lipsește o unealtă? Trimite o cerere de reparație sau o idee nouă pentru uneltele gratuite de pe app.ionelul.com.',
      },
      notFound: {
        title: '404: Pagina nu există | app.ionelul.com',
        description: 'Pagina cerută nu există pe app.ionelul.com.',
      },
    },
    skipLink: 'Sari la conținut',
    nav: {
      label: 'Principal',
      home: 'Unelte',
      feedback: 'Feedback',
      mainSite: 'ionelul.com',
      mainSiteAria: 'ionelul.com, site-ul principal',
      logoAria: 'app.ionelul.com, acasă',
      language: 'Limbă',
    },
    boot: [
      'app.ionelul.com --boot',
      'încărcare unelte ... [ok]',
      'montare rute ... [ok]',
      'gata.',
    ],
    home: {
      heading: 'Unelte gratuite care rulează în browser',
      lead: 'Utilitare simple pentru imagini și documente. Fără cont, fără watermark, fără limite.',
      privacy: 'Fișierele tale sunt procesate pe dispozitivul tău și nu sunt urcate pe niciun server.',
      facts: ['100% gratuit', 'Rulează local', 'Fără cont'],
      toolsHeading: 'Unelte',
      soon: 'În curând',
      open: 'Deschide',
      feedbackHeading: 'Îți lipsește ceva?',
      feedbackText:
        'Ai găsit o problemă sau vrei o unealtă care nu există încă? Scrie-mi și mă ocup.',
      feedbackCta: 'Trimite feedback',
    },
    categories: {
      image: 'Imagini',
      document: 'Documente',
      utility: 'Utilitare',
    },
    tools: {
      'background-remover': {
        name: 'Eliminare fundal',
        description: 'Scoate fundalul dintr-o poză și descarcă un PNG transparent.',
      },
      'image-compressor': {
        name: 'Compresor de imagini',
        description: 'Micșorează fișiere JPG, PNG și WebP, cu previzualizare înainte/după.',
      },
      'image-resizer': {
        name: 'Redimensionare imagini',
        description: 'Redimensionează sau decupează imagini la pixeli exacți sau procente.',
      },
      'image-converter': {
        name: 'Convertor de imagini',
        description: 'Convertește între PNG, JPG, WebP și altele, mai multe deodată.',
      },
      ocr: {
        name: 'OCR: imagine în text',
        description: 'Extrage text editabil din imagini și capturi de ecran, în română sau engleză.',
      },
      'document-scanner': {
        name: 'Scanner de documente',
        description: 'Transformă poza unei pagini făcută cu telefonul într-o scanare curată.',
      },
      'images-to-pdf': {
        name: 'Imagini în PDF',
        description: 'Combină mai multe imagini într-un singur PDF, în ordinea dorită.',
      },
      'qr-generator': {
        name: 'Generator de coduri QR',
        description: 'Creează coduri QR pentru linkuri, text sau Wi-Fi și descarcă-le ca PNG sau SVG.',
      },
    },
    tool: {
      feedbackLink: 'Ceva nu merge? Trimite feedback',
      howHeading: 'Cum funcționează',
      faqHeading: 'Întrebări frecvente',
      drop: {
        title: 'Trage o imagine aici',
        hint: 'sau apasă pentru a alege un fișier, ori lipește cu Ctrl+V',
        formats: 'PNG, JPG, WebP, AVIF, GIF sau BMP',
        invalid: 'Fișierul nu este o imagine acceptată.',
        tooLarge: 'Imaginea este prea mare (maximum {max} megapixeli).',
      },
    },
    bgRemover: {
      lead: 'Elimină fundalul din orice poză în câteva secunde, direct în browser. Ajustează marginile, alege un fundal nou și descarcă în format PNG, WebP sau JPG.',
      status: {
        downloading: 'Se descarcă modelul AI',
        modelNote: 'Modelul (~{size} MB) se descarcă o singură dată, apoi browserul îl păstrează pentru data viitoare.',
        starting: 'Se pornește modelul AI...',
        processing: 'Se elimină fundalul...',
        error: 'Imaginea nu a putut fi procesată.',
        retry: 'Încearcă din nou',
      },
      view: {
        compare: 'Înainte / după',
        original: 'Original',
        result: 'Rezultat',
      },
      edges: {
        heading: 'Margini',
        threshold: 'Prag',
        thresholdHint: 'O valoare mai mare elimină mai mult din fundalul din jurul subiectului.',
        softness: 'Moliciunea marginilor',
        softnessHint: 'Mică pentru margini clare și dure. Mare pentru detalii fine, cum ar fi părul.',
        grow: 'Micșorare / extindere',
        growHint: 'Trage marginea spre interior (negativ) sau spre exterior (pozitiv), în pixeli.',
        feather: 'Estompare',
        featherHint: 'Estompează marginea pentru o îmbinare mai fină.',
        reset: 'Resetează marginile',
      },
      paint: {
        heading: 'Retușare',
        compare: 'Compară',
        restore: 'Restaurează',
        erase: 'Șterge',
        hint: 'Pictează pe imagine: Restaurează readuce părțile eliminate greșit de AI, Șterge elimină ce a scăpat.',
        size: 'Mărimea pensulei',
        undo: 'Anulează',
        reset: 'Șterge retușurile',
      },
      background: {
        heading: 'Fundal',
        transparent: 'Transparent',
        color: 'Culoare',
        blur: 'Estompat',
        colorLabel: 'Culoarea fundalului',
        blurLabel: 'Intensitatea estompării',
      },
      output: {
        heading: 'Descărcare',
        format: 'Format',
        quality: 'Calitate',
        size: 'Dimensiune',
        crop: 'Decupează pe subiect',
        jpegNote: 'JPG nu suportă transparența, așa că fundalul devine alb.',
        download: 'Descarcă',
        newImage: 'Imagine nouă',
      },
      how: [
        {
          title: 'Alege o poză',
          text: 'Trage, lipește sau alege o imagine. Se deschide direct în pagină și nu este trimisă nicăieri.',
        },
        {
          title: 'AI-ul găsește subiectul',
          text: 'ormbg, un model open-source de segmentare, rulează pe dispozitivul tău și separă subiectul de fundal.',
        },
        {
          title: 'Ajustează și descarcă',
          text: 'Reglează marginile și fundalul, corectează cu pensula zonele ratate, apoi salvează la rezoluție maximă ca PNG, WebP sau JPG.',
        },
      ],
      faq: [
        {
          q: 'Chiar este gratuit?',
          a: 'Da. Fără cont, fără watermark și fără limită la numărul de imagini sau la rezoluția lor.',
        },
        {
          q: 'Imaginile mele sunt urcate undeva?',
          a: 'Nu. Modelul AI se descarcă în browser, iar imaginea este procesată pe dispozitivul tău. Nimic din ce deschizi aici nu părăsește calculatorul sau telefonul.',
        },
        {
          q: 'De ce prima imagine durează mai mult?',
          a: 'Prima dată, browserul descarcă modelul AI (între 45 și 90 MB, în funcție de dispozitiv). După aceea rămâne salvat și pornește în câteva secunde.',
        },
        {
          q: 'Ce format ar trebui să aleg?',
          a: 'PNG păstrează transparența fără pierderi de calitate și merge peste tot. WebP păstrează transparența într-un fișier mult mai mic. JPG este cel mai mic, dar nu poate fi transparent.',
        },
      ],
    },
    feedback: {
      heading: 'Feedback',
      lead: 'Raportează o problemă, sugerează o reparație sau cere o unealtă nouă. Mesajele ajung direct la mine.',
      typeLabel: 'Tip',
      types: {
        bug: 'Problemă / reparație',
        feature: 'Cerere de funcție',
        tool: 'Idee de unealtă nouă',
        other: 'Altceva',
      },
      toolLabel: 'Unealtă',
      toolNone: 'General / nu e despre o unealtă anume',
      messageLabel: 'Mesaj',
      messagePlaceholder: 'Ce s-a întâmplat sau ce ai vrea să vezi?',
      emailLabel: 'Emailul tău',
      emailHint: 'Opțional, doar dacă vrei un răspuns.',
      submit: 'Trimite feedback',
      sending: 'Se trimite...',
      success: 'Mulțumesc! Mesajul a fost trimis.',
      error: 'Ceva n-a mers. Încearcă din nou sau scrie-mi direct la',
      sendAnother: 'Trimite altul',
    },
    footer: {
      feedback: 'Feedback',
    },
    notFound: {
      heading: 'Eroare de sistem',
      text: 'Unealta sau pagina cerută nu a fost găsită pe acest server.',
      back: 'Înapoi la unelte',
    },
  },
};
