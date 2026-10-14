/** Șabloanele în română; structura e descrisă în en.js. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Obiect:',
    greeting: 'Stimată doamnă / Stimate domn,',
    closing: 'Cu stimă,',
    signature: 'Semnătura',
    email: 'E-mail: {value}',
    phone: 'Telefon: {value}',
    id: 'Act de identitate: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Cerere de acces la datele cu caracter personal',
      subject: 'Cerere de acces la datele cu caracter personal (art. 15 din GDPR)',
      body: [
        'Subsemnatul/Subsemnata vă adresez prezenta cerere în temeiul dreptului de acces prevăzut de art. 15 din Regulamentul (UE) 2016/679 (Regulamentul general privind protecția datelor, GDPR).',
        { if: 'reference', text: 'Pentru identificare, numărul meu de client sau de cont la dumneavoastră este {reference}.' },
        'Vă rog să îmi confirmați dacă prelucrați date cu caracter personal care mă privesc și, în caz afirmativ, să îmi comunicați:',
        {
          list: [
            { if: 'copy', text: 'o copie a tuturor datelor cu caracter personal pe care le dețineți despre mine (art. 15 alin. (3));' },
            'scopurile prelucrării și categoriile de date vizate;',
            'destinatarii sau categoriile de destinatari cărora le-au fost ori le vor fi divulgate datele, în special destinatarii din țări terțe;',
            'perioada pentru care vor fi stocate datele sau criteriile folosite pentru a o stabili;',
            'sursa datelor, dacă acestea nu au fost colectate de la mine;',
            'dacă există un proces decizional automatizat, inclusiv crearea de profiluri, și informații despre logica utilizată.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Potrivit art. 12 alin. (3) din GDPR, vă rog să îmi răspundeți fără întârzieri nejustificate și în cel mult o lună de la primirea cererii. Potrivit art. 12 alin. (5), informațiile se furnizează gratuit.',
        'Dacă nu primesc un răspuns complet în acest termen, îmi rezerv dreptul de a depune o plângere la Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal (ANSPDCP).',
      ],
    },
    gdprRectification: {
      title: 'Cerere de rectificare a datelor cu caracter personal',
      subject: 'Cerere de rectificare a datelor cu caracter personal (art. 16 din GDPR)',
      body: [
        'Subsemnatul/Subsemnata vă adresez prezenta cerere în temeiul dreptului la rectificare prevăzut de art. 16 din Regulamentul (UE) 2016/679 (GDPR).',
        { if: 'reference', text: 'Numărul meu de client sau de cont la dumneavoastră este {reference}.' },
        'Următoarele date cu caracter personal pe care le dețineți despre mine sunt inexacte sau incomplete:',
        '{incorrect}',
        'Vă rog să le corectați după cum urmează:',
        '{correct}',
        'Potrivit art. 19 din GDPR, vă rog să comunicați rectificarea și fiecărui destinatar căruia i-au fost divulgate aceste date.',
        'Vă rog să îmi confirmați rectificarea fără întârzieri nejustificate și în cel mult o lună de la primirea cererii (art. 12 alin. (3) din GDPR).',
      ],
    },
    gdprErasure: {
      title: 'Cerere de ștergere a datelor cu caracter personal',
      subject: 'Cerere de ștergere a datelor cu caracter personal (art. 17 din GDPR)',
      body: [
        'Subsemnatul/Subsemnata vă adresez prezenta cerere în temeiul dreptului la ștergerea datelor („dreptul de a fi uitat”) prevăzut de art. 17 din Regulamentul (UE) 2016/679 (GDPR).',
        { if: 'reference', text: 'Numărul meu de client sau de cont la dumneavoastră este {reference}.' },
        'Vă rog să ștergeți fără întârzieri nejustificate toate datele cu caracter personal care mă privesc, pentru următoarele motive:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'datele nu mai sunt necesare pentru scopurile în care au fost colectate (art. 17 alin. (1) lit. a));' },
            { if: 'groundConsent', text: 'îmi retrag consimțământul pe baza căruia are loc prelucrarea și nu există niciun alt temei juridic pentru aceasta (art. 17 alin. (1) lit. b));' },
            { if: 'groundObjection', text: 'mă opun prelucrării și nu există motive legitime care să prevaleze sau datele sunt prelucrate în scop de marketing direct (art. 17 alin. (1) lit. c));' },
            { if: 'groundUnlawful', text: 'datele au fost prelucrate ilegal (art. 17 alin. (1) lit. d)).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Dacă ați făcut publice aceste date sau le-ați divulgat altora, vă rog să luați măsuri rezonabile pentru a-i informa despre această cerere (art. 17 alin. (2) și art. 19 din GDPR).',
        'Vă rog să îmi confirmați ștergerea fără întârzieri nejustificate și în cel mult o lună de la primirea cererii (art. 12 alin. (3) din GDPR). Dacă apreciați că se aplică o excepție, vă rog să o indicați, împreună cu motivele.',
      ],
    },
    gdprObjection: {
      title: 'Opoziție la prelucrarea datelor cu caracter personal',
      subject: 'Opoziție la prelucrarea datelor cu caracter personal (art. 21 din GDPR)',
      body: [
        'Subsemnatul/Subsemnata, în temeiul art. 21 din Regulamentul (UE) 2016/679 (GDPR), mă opun prelucrării datelor mele cu caracter personal.',
        { if: 'reference', text: 'Numărul meu de client sau de cont la dumneavoastră este {reference}.' },
        { if: 'marketing', text: 'Mă opun oricărei prelucrări a datelor mele în scop de marketing direct, inclusiv creării de profiluri legate de acesta. Potrivit art. 21 alin. (3), sunteți obligați să încetați această prelucrare.' },
        { if: 'reasons', text: 'Mă opun prelucrării întemeiate pe interesul legitim sau pe îndeplinirea unei sarcini de interes public, din următoarele motive legate de situația mea particulară: {reasons}' },
        'Vă rog să încetați prelucrarea și să îmi confirmați acest lucru fără întârzieri nejustificate și în cel mult o lună de la primirea cererii (art. 12 alin. (3) din GDPR).',
      ],
    },
    gdprPortability: {
      title: 'Cerere privind portabilitatea datelor',
      subject: 'Cerere privind portabilitatea datelor (art. 20 din GDPR)',
      body: [
        'Subsemnatul/Subsemnata vă adresez prezenta cerere în temeiul dreptului la portabilitatea datelor prevăzut de art. 20 din Regulamentul (UE) 2016/679 (GDPR).',
        { if: 'reference', text: 'Numărul meu de client sau de cont la dumneavoastră este {reference}.' },
        'Vă rog să îmi furnizați datele cu caracter personal care mă privesc și pe care vi le-am furnizat, într-un format structurat, utilizat în mod curent și care poate fi citit automat (de exemplu CSV, JSON sau XML).',
        { if: 'newController', text: 'În măsura în care este fezabil din punct de vedere tehnic, vă rog să transmiteți aceste date direct către {newController} (art. 20 alin. (2)).' },
        'Vă rog să faceți acest lucru gratuit, fără întârzieri nejustificate și în cel mult o lună de la primirea cererii (art. 12 alin. (3) din GDPR).',
      ],
    },
    gdprConsent: {
      title: 'Retragerea consimțământului',
      subject: 'Retragerea consimțământului pentru prelucrarea datelor cu caracter personal (art. 7 alin. (3) din GDPR)',
      body: [
        'Subsemnatul/Subsemnata, în temeiul art. 7 alin. (3) din Regulamentul (UE) 2016/679 (GDPR), îmi retrag, cu efect imediat, consimțământul pentru prelucrarea datelor mele cu caracter personal în următorul scop: {processing}.',
        { if: 'reference', text: 'Numărul meu de client sau de cont la dumneavoastră este {reference}.' },
        'Vă rog să încetați această prelucrare și, dacă nu există un alt temei juridic, să ștergeți datele respective (art. 17 alin. (1) lit. b) din GDPR).',
        'Vă rog să îmi confirmați aceste măsuri în cel mult o lună de la primirea scrisorii (art. 12 alin. (3) din GDPR).',
      ],
    },
    formalNotice: {
      title: 'Notificare – somație de plată',
      subject: 'Punere în întârziere și somație de plată pentru suma de {amount}',
      body: [
        'În temeiul {basis}, datorați către {senderName} suma de {amount}, scadentă la data de {dueDate} și neachitată până în prezent.',
        'Prin prezenta, în temeiul art. 1522 din Codul civil și al art. 1014 din Codul de procedură civilă, {senderName} vă pune în întârziere și vă somează să achitați această sumă în termen de {payDays} zile de la primirea notificării.',
        { if: 'iban', text: 'Plata se poate face prin transfer bancar în contul {iban}, deschis pe numele {senderName}.' },
        { if: 'interest', text: 'Până la plata integrală curg în continuare penalitățile sau dobânzile de întârziere prevăzute de contract ori de lege (OG nr. 13/2011).' },
        'În cazul în care suma nu va fi achitată în acest termen, {senderName} se va adresa instanței de judecată, inclusiv pe calea procedurii ordonanței de plată, fără o altă notificare, și va solicita obligarea dumneavoastră la plata cheltuielilor de judecată.',
        'Dacă ați efectuat deja plata, vă rugăm să considerați prezenta notificare fără obiect și să transmiteți dovada plății.',
      ],
    },
    powerOfAttorney: {
      title: 'Împuternicire',
      body: [
        'Subsemnatul/Subsemnata {senderName}, cu domiciliul în {senderAddress}{senderIdText}, împuternicesc prin prezenta pe',
        '{agentName}{agentAddressText}{agentIdText},',
        'să mă reprezinte și să acționeze în numele și pe seama mea, după cum urmează:',
        '{powers}',
        'În acest scop, mandatarul poate semna, depune și ridica orice înscrisuri și poate face orice declarații necesare, în fața oricăror autorități sau persoane.',
        { if: 'validUntil', text: 'Prezenta împuternicire este valabilă până la data de {validUntil}, dacă nu este revocată mai devreme.' },
        { unless: 'validUntil', text: 'Prezenta împuternicire este valabilă până la revocarea ei în scris.' },
      ],
    },
  },
  parts: {
    senderIdText: ', identificat(ă) cu {value}',
    agentAddressText: ', cu domiciliul în {value}',
    agentIdText: ', identificat(ă) cu {value}',
  },
};
