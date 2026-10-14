/** Modelli di lettera in italiano; struttura in en.js. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Oggetto:',
    greeting: 'Spettabili Signori,',
    closing: 'Distinti saluti,',
    signature: 'Firma',
    email: 'E-mail: {value}',
    phone: 'Telefono: {value}',
    id: 'Documento di identità: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Richiesta di accesso ai dati personali',
      subject: 'Richiesta di accesso ai dati personali (art. 15 del GDPR)',
      body: [
        'Con la presente esercito il diritto di accesso ai sensi dell’articolo 15 del Regolamento (UE) 2016/679 (Regolamento generale sulla protezione dei dati, GDPR).',
        { if: 'reference', text: 'Per agevolare la mia identificazione, il mio numero di cliente o di conto presso di Voi è {reference}.' },
        'Vi chiedo di confermarmi se sia in corso un trattamento di dati personali che mi riguardano e, in tal caso, di fornirmi:',
        {
          list: [
            { if: 'copy', text: 'una copia di tutti i dati personali che mi riguardano in Vostro possesso (art. 15, par. 3);' },
            'le finalità del trattamento e le categorie di dati personali in questione;',
            'i destinatari o le categorie di destinatari a cui i dati sono stati o saranno comunicati, in particolare se destinatari di paesi terzi;',
            'il periodo di conservazione dei dati oppure i criteri utilizzati per determinarlo;',
            'l’origine dei dati, qualora non siano stati raccolti presso di me;',
            'l’esistenza di un processo decisionale automatizzato, compresa la profilazione, e informazioni significative sulla logica utilizzata.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Ai sensi dell’art. 12, par. 3, del GDPR, Vi chiedo di rispondere senza ingiustificato ritardo e comunque entro un mese dal ricevimento della presente richiesta. Ai sensi dell’art. 12, par. 5, le informazioni devono essere fornite gratuitamente.',
        'In mancanza di un riscontro completo entro tale termine, mi riservo il diritto di proporre reclamo al Garante per la protezione dei dati personali.',
      ],
    },
    gdprRectification: {
      title: 'Richiesta di rettifica dei dati personali',
      subject: 'Richiesta di rettifica dei dati personali (art. 16 del GDPR)',
      body: [
        'Con la presente esercito il diritto di rettifica ai sensi dell’articolo 16 del Regolamento (UE) 2016/679 (GDPR).',
        { if: 'reference', text: 'Il mio numero di cliente o di conto presso di Voi è {reference}.' },
        'I seguenti dati personali che mi riguardano, in Vostro possesso, sono inesatti o incompleti:',
        '{incorrect}',
        'Vi chiedo di rettificarli come segue:',
        '{correct}',
        'Ai sensi dell’art. 19 del GDPR, Vi chiedo inoltre di comunicare la rettifica a ciascuno dei destinatari cui tali dati sono stati trasmessi.',
        'Vi chiedo di confermarmi l’avvenuta rettifica senza ingiustificato ritardo e comunque entro un mese dal ricevimento della presente richiesta (art. 12, par. 3, del GDPR).',
      ],
    },
    gdprErasure: {
      title: 'Richiesta di cancellazione dei dati personali',
      subject: 'Richiesta di cancellazione dei dati personali (art. 17 del GDPR)',
      body: [
        'Con la presente esercito il diritto alla cancellazione («diritto all’oblio») ai sensi dell’articolo 17 del Regolamento (UE) 2016/679 (GDPR).',
        { if: 'reference', text: 'Il mio numero di cliente o di conto presso di Voi è {reference}.' },
        'Vi chiedo di cancellare senza ingiustificato ritardo tutti i dati personali che mi riguardano, per i seguenti motivi:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'i dati non sono più necessari rispetto alle finalità per le quali sono stati raccolti (art. 17, par. 1, lett. a));' },
            { if: 'groundConsent', text: 'revoco il consenso su cui si basa il trattamento e non sussiste altro fondamento giuridico per il trattamento (art. 17, par. 1, lett. b));' },
            { if: 'groundObjection', text: 'mi oppongo al trattamento e non sussiste alcun motivo legittimo prevalente per procedere, oppure i dati sono trattati per finalità di marketing diretto (art. 17, par. 1, lett. c));' },
            { if: 'groundUnlawful', text: 'i dati sono stati trattati illecitamente (art. 17, par. 1, lett. d)).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Qualora abbiate reso pubblici tali dati o li abbiate comunicati a terzi, Vi chiedo di adottare misure ragionevoli per informarli della presente richiesta (artt. 17, par. 2, e 19 del GDPR).',
        'Vi chiedo di confermarmi l’avvenuta cancellazione senza ingiustificato ritardo e comunque entro un mese dal ricevimento della presente richiesta (art. 12, par. 3, del GDPR). Qualora riteniate applicabile un’eccezione, Vi chiedo di indicarla e di esporne i motivi.',
      ],
    },
    gdprObjection: {
      title: 'Opposizione al trattamento dei dati personali',
      subject: 'Opposizione al trattamento dei dati personali (art. 21 del GDPR)',
      body: [
        'Con la presente mi oppongo, ai sensi dell’articolo 21 del Regolamento (UE) 2016/679 (GDPR), al trattamento dei miei dati personali.',
        { if: 'reference', text: 'Il mio numero di cliente o di conto presso di Voi è {reference}.' },
        { if: 'marketing', text: 'Mi oppongo a qualsiasi trattamento dei miei dati personali per finalità di marketing diretto, compresa la profilazione connessa a tale marketing. Ai sensi dell’art. 21, par. 3, siete tenuti a cessare tale trattamento.' },
        { if: 'reasons', text: 'Mi oppongo al trattamento fondato sul legittimo interesse o sull’esecuzione di un compito di interesse pubblico, per i seguenti motivi connessi alla mia situazione particolare: {reasons}' },
        'Vi chiedo di cessare il trattamento e di confermarmelo senza ingiustificato ritardo e comunque entro un mese dal ricevimento della presente richiesta (art. 12, par. 3, del GDPR).',
      ],
    },
    gdprPortability: {
      title: 'Richiesta di portabilità dei dati',
      subject: 'Richiesta di portabilità dei dati (art. 20 del GDPR)',
      body: [
        'Con la presente esercito il diritto alla portabilità dei dati ai sensi dell’articolo 20 del Regolamento (UE) 2016/679 (GDPR).',
        { if: 'reference', text: 'Il mio numero di cliente o di conto presso di Voi è {reference}.' },
        'Vi chiedo di fornirmi i dati personali che mi riguardano e che Vi ho fornito in un formato strutturato, di uso comune e leggibile da dispositivo automatico (ad esempio CSV, JSON o XML).',
        { if: 'newController', text: 'Ove tecnicamente fattibile, Vi chiedo di trasmettere tali dati direttamente a {newController} (art. 20, par. 2).' },
        'Vi chiedo di provvedere gratuitamente, senza ingiustificato ritardo e comunque entro un mese dal ricevimento della presente richiesta (art. 12, par. 3, del GDPR).',
      ],
    },
    gdprConsent: {
      title: 'Revoca del consenso',
      subject: 'Revoca del consenso al trattamento dei dati personali (art. 7, par. 3, del GDPR)',
      body: [
        'Ai sensi dell’articolo 7, paragrafo 3, del Regolamento (UE) 2016/679 (GDPR), revoco con effetto immediato il consenso al trattamento dei miei dati personali per la seguente finalità: {processing}.',
        { if: 'reference', text: 'Il mio numero di cliente o di conto presso di Voi è {reference}.' },
        'Vi chiedo di cessare tale trattamento e, salvo che sussista altro fondamento giuridico, di cancellare i dati in questione (art. 17, par. 1, lett. b), del GDPR).',
        'Vi chiedo di confermarmi di aver dato seguito alla presente entro un mese dal suo ricevimento (art. 12, par. 3, del GDPR).',
      ],
    },
    formalNotice: {
      title: 'Diffida di pagamento',
      subject: 'Diffida e messa in mora per il pagamento di {amount}',
      body: [
        'In forza di {basis}, siete debitori nei confronti di {senderName} della somma di {amount}, scaduta il {dueDate} e tuttora non pagata.',
        'Con la presente {senderName} Vi diffida formalmente e Vi costituisce in mora, intimandoVi di pagare tale somma entro {payDays} giorni dal ricevimento della presente.',
        { if: 'iban', text: 'Il pagamento potrà essere effettuato mediante bonifico bancario sul conto {iban}, intestato a {senderName}.' },
        { if: 'interest', text: 'Gli interessi di mora previsti dal contratto o dalla legge continuano a maturare fino al saldo integrale.' },
        'In mancanza di pagamento entro tale termine, {senderName} agirà in giudizio per il recupero del credito senza ulteriore avviso e chiederà al giudice di porre a Vostro carico le spese del procedimento.',
        'Qualora abbiate già provveduto al pagamento, Vi preghiamo di considerare la presente priva di effetto e di trasmettere prova dell’avvenuto pagamento.',
      ],
    },
    powerOfAttorney: {
      title: 'Procura',
      body: [
        'Il/La sottoscritto/a {senderName}, residente in {senderAddress}{senderIdText}, con la presente nomina e costituisce proprio procuratore',
        '{agentName}{agentAddressText}{agentIdText},',
        'affinché agisca in nome e per conto del/della sottoscritto/a, come segue:',
        '{powers}',
        'A tal fine, il procuratore potrà firmare, presentare e ritirare qualsiasi documento e rendere ogni dichiarazione necessaria, dinanzi a qualsiasi autorità o soggetto.',
        { if: 'validUntil', text: 'La presente procura è valida fino al {validUntil}, salvo revoca anticipata.' },
        { unless: 'validUntil', text: 'La presente procura è valida fino a revoca scritta.' },
      ],
    },
  },
  parts: {
    senderIdText: ', identificato/a mediante {value}',
    agentAddressText: ', residente in {value}',
    agentIdText: ', identificato/a mediante {value}',
  },
};
