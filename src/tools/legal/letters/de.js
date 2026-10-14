/** Briefvorlagen auf Deutsch; Aufbau siehe en.js. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Betreff:',
    greeting: 'Sehr geehrte Damen und Herren,',
    closing: 'Mit freundlichen Grüßen',
    signature: 'Unterschrift',
    email: 'E-Mail: {value}',
    phone: 'Telefon: {value}',
    id: 'Ausweis: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Auskunftsersuchen der betroffenen Person',
      subject: 'Antrag auf Auskunft über personenbezogene Daten (Art. 15 DSGVO)',
      body: [
        'hiermit mache ich mein Auskunftsrecht nach Art. 15 der Verordnung (EU) 2016/679 (Datenschutz-Grundverordnung, DSGVO) geltend.',
        { if: 'reference', text: 'Zu meiner Identifizierung: Meine Kunden- bzw. Kontonummer bei Ihnen lautet {reference}.' },
        'Bitte bestätigen Sie mir, ob Sie mich betreffende personenbezogene Daten verarbeiten, und teilen Sie mir in diesem Fall Folgendes mit:',
        {
          list: [
            { if: 'copy', text: 'eine Kopie sämtlicher personenbezogener Daten, die Sie über mich gespeichert haben (Art. 15 Abs. 3 DSGVO);' },
            'die Verarbeitungszwecke und die Kategorien personenbezogener Daten, die verarbeitet werden;',
            'die Empfänger oder Kategorien von Empfängern, gegenüber denen die Daten offengelegt worden sind oder noch offengelegt werden, insbesondere Empfänger in Drittländern;',
            'die geplante Speicherdauer oder, falls dies nicht möglich ist, die Kriterien für die Festlegung dieser Dauer;',
            'die Herkunft der Daten, soweit sie nicht bei mir erhoben wurden;',
            'das Bestehen einer automatisierten Entscheidungsfindung einschließlich Profiling sowie aussagekräftige Informationen über die involvierte Logik.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Gemäß Art. 12 Abs. 3 DSGVO bitte ich um Antwort unverzüglich, in jedem Fall aber innerhalb eines Monats nach Eingang dieses Antrags. Nach Art. 12 Abs. 5 DSGVO sind die Informationen unentgeltlich zur Verfügung zu stellen.',
        'Sollte ich innerhalb dieser Frist keine vollständige Antwort erhalten, behalte ich mir vor, Beschwerde bei der zuständigen Datenschutzaufsichtsbehörde einzulegen.',
      ],
    },
    gdprRectification: {
      title: 'Antrag auf Berichtigung personenbezogener Daten',
      subject: 'Antrag auf Berichtigung personenbezogener Daten (Art. 16 DSGVO)',
      body: [
        'hiermit mache ich mein Recht auf Berichtigung nach Art. 16 der Verordnung (EU) 2016/679 (DSGVO) geltend.',
        { if: 'reference', text: 'Meine Kunden- bzw. Kontonummer bei Ihnen lautet {reference}.' },
        'Die folgenden personenbezogenen Daten, die Sie über mich gespeichert haben, sind unrichtig oder unvollständig:',
        '{incorrect}',
        'Bitte berichtigen Sie diese wie folgt:',
        '{correct}',
        'Gemäß Art. 19 DSGVO bitte ich Sie außerdem, allen Empfängern, denen diese Daten offengelegt wurden, die Berichtigung mitzuteilen.',
        'Bitte bestätigen Sie mir die Berichtigung unverzüglich, in jedem Fall aber innerhalb eines Monats nach Eingang dieses Antrags (Art. 12 Abs. 3 DSGVO).',
      ],
    },
    gdprErasure: {
      title: 'Antrag auf Löschung personenbezogener Daten',
      subject: 'Antrag auf Löschung personenbezogener Daten (Art. 17 DSGVO)',
      body: [
        'hiermit mache ich mein Recht auf Löschung („Recht auf Vergessenwerden“) nach Art. 17 der Verordnung (EU) 2016/679 (DSGVO) geltend.',
        { if: 'reference', text: 'Meine Kunden- bzw. Kontonummer bei Ihnen lautet {reference}.' },
        'Bitte löschen Sie unverzüglich sämtliche mich betreffenden personenbezogenen Daten. Ich stütze mich dabei auf folgende Gründe:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'Die Daten sind für die Zwecke, für die sie erhoben wurden, nicht mehr notwendig (Art. 17 Abs. 1 lit. a DSGVO);' },
            { if: 'groundConsent', text: 'ich widerrufe meine Einwilligung, auf die sich die Verarbeitung stützt, und es fehlt an einer anderweitigen Rechtsgrundlage (Art. 17 Abs. 1 lit. b DSGVO);' },
            { if: 'groundObjection', text: 'ich lege Widerspruch gegen die Verarbeitung ein und es liegen keine vorrangigen berechtigten Gründe vor, oder die Daten werden für Direktwerbung verarbeitet (Art. 17 Abs. 1 lit. c DSGVO);' },
            { if: 'groundUnlawful', text: 'die Daten wurden unrechtmäßig verarbeitet (Art. 17 Abs. 1 lit. d DSGVO).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Falls Sie diese Daten öffentlich gemacht oder Dritten offengelegt haben, bitte ich Sie, angemessene Maßnahmen zu treffen, um diese über meinen Antrag zu informieren (Art. 17 Abs. 2 und Art. 19 DSGVO).',
        'Bitte bestätigen Sie mir die Löschung unverzüglich, in jedem Fall aber innerhalb eines Monats nach Eingang dieses Antrags (Art. 12 Abs. 3 DSGVO). Sollten Sie der Auffassung sein, dass eine Ausnahme greift, bitte ich Sie, diese unter Angabe der Gründe zu benennen.',
      ],
    },
    gdprObjection: {
      title: 'Widerspruch gegen die Verarbeitung personenbezogener Daten',
      subject: 'Widerspruch gegen die Verarbeitung personenbezogener Daten (Art. 21 DSGVO)',
      body: [
        'hiermit widerspreche ich gemäß Art. 21 der Verordnung (EU) 2016/679 (DSGVO) der Verarbeitung meiner personenbezogenen Daten.',
        { if: 'reference', text: 'Meine Kunden- bzw. Kontonummer bei Ihnen lautet {reference}.' },
        { if: 'marketing', text: 'Ich widerspreche jeglicher Verarbeitung meiner personenbezogenen Daten zum Zwecke der Direktwerbung, einschließlich des damit in Verbindung stehenden Profilings. Gemäß Art. 21 Abs. 3 DSGVO dürfen Sie meine Daten für diese Zwecke nicht mehr verarbeiten.' },
        { if: 'reasons', text: 'Ich widerspreche der Verarbeitung, die auf berechtigten Interessen oder auf der Wahrnehmung einer Aufgabe im öffentlichen Interesse beruht, aus folgenden Gründen, die sich aus meiner besonderen Situation ergeben: {reasons}' },
        'Bitte stellen Sie die Verarbeitung ein und bestätigen Sie mir dies unverzüglich, in jedem Fall aber innerhalb eines Monats nach Eingang dieses Schreibens (Art. 12 Abs. 3 DSGVO).',
      ],
    },
    gdprPortability: {
      title: 'Antrag auf Datenübertragbarkeit',
      subject: 'Antrag auf Datenübertragbarkeit (Art. 20 DSGVO)',
      body: [
        'hiermit mache ich mein Recht auf Datenübertragbarkeit nach Art. 20 der Verordnung (EU) 2016/679 (DSGVO) geltend.',
        { if: 'reference', text: 'Meine Kunden- bzw. Kontonummer bei Ihnen lautet {reference}.' },
        'Bitte stellen Sie mir die mich betreffenden personenbezogenen Daten, die ich Ihnen bereitgestellt habe, in einem strukturierten, gängigen und maschinenlesbaren Format (zum Beispiel CSV, JSON oder XML) zur Verfügung.',
        { if: 'newController', text: 'Soweit technisch machbar, bitte ich Sie, diese Daten direkt an {newController} zu übermitteln (Art. 20 Abs. 2 DSGVO).' },
        'Bitte kommen Sie diesem Antrag unentgeltlich, unverzüglich und in jedem Fall innerhalb eines Monats nach seinem Eingang nach (Art. 12 Abs. 3 DSGVO).',
      ],
    },
    gdprConsent: {
      title: 'Widerruf der Einwilligung',
      subject: 'Widerruf der Einwilligung in die Verarbeitung personenbezogener Daten (Art. 7 Abs. 3 DSGVO)',
      body: [
        'gemäß Art. 7 Abs. 3 der Verordnung (EU) 2016/679 (DSGVO) widerrufe ich hiermit mit sofortiger Wirkung meine Einwilligung in die Verarbeitung meiner personenbezogenen Daten für folgenden Zweck: {processing}.',
        { if: 'reference', text: 'Meine Kunden- bzw. Kontonummer bei Ihnen lautet {reference}.' },
        'Bitte stellen Sie diese Verarbeitung ein und löschen Sie die betreffenden Daten, sofern keine anderweitige Rechtsgrundlage besteht (Art. 17 Abs. 1 lit. b DSGVO).',
        'Bitte bestätigen Sie mir die Umsetzung innerhalb eines Monats nach Eingang dieses Schreibens (Art. 12 Abs. 3 DSGVO).',
      ],
    },
    formalNotice: {
      title: 'Mahnung',
      subject: 'Mahnung und Zahlungsaufforderung über {amount}',
      body: [
        'aufgrund von {basis} schulden Sie {senderName} den Betrag von {amount}, der am {dueDate} fällig war und bis heute nicht bezahlt wurde.',
        '{senderName} fordert Sie hiermit förmlich auf, diesen Betrag innerhalb von {payDays} Tagen nach Zugang dieses Schreibens zu zahlen.',
        { if: 'iban', text: 'Bitte überweisen Sie den Betrag auf das Konto {iban}, Kontoinhaber: {senderName}.' },
        { if: 'interest', text: 'Die vertraglich oder gesetzlich vorgesehenen Verzugszinsen laufen bis zur vollständigen Zahlung weiter.' },
        'Sollte der Betrag nicht innerhalb dieser Frist eingehen, wird {senderName} ohne weitere Ankündigung gerichtliche Schritte zur Durchsetzung der Forderung einleiten und beantragen, Ihnen die Kosten des Verfahrens aufzuerlegen.',
        'Sollten Sie die Zahlung bereits geleistet haben, betrachten Sie dieses Schreiben bitte als gegenstandslos und übermitteln Sie einen Zahlungsnachweis.',
      ],
    },
    powerOfAttorney: {
      title: 'Vollmacht',
      body: [
        'Hiermit bevollmächtige ich, {senderName}, wohnhaft in {senderAddress}{senderIdText},',
        '{agentName}{agentAddressText}{agentIdText},',
        'mich in folgenden Angelegenheiten in meinem Namen und für meine Rechnung zu vertreten:',
        '{powers}',
        'Zu diesem Zweck ist die bevollmächtigte Person berechtigt, gegenüber allen Behörden und Personen sämtliche erforderlichen Schriftstücke zu unterzeichnen, einzureichen und entgegenzunehmen sowie alle erforderlichen Erklärungen abzugeben.',
        { if: 'validUntil', text: 'Diese Vollmacht gilt bis zum {validUntil}, sofern sie nicht vorher widerrufen wird.' },
        { unless: 'validUntil', text: 'Diese Vollmacht gilt bis zu ihrem schriftlichen Widerruf.' },
      ],
    },
  },
  parts: {
    senderIdText: ', ausgewiesen durch {value}',
    agentAddressText: ', wohnhaft in {value}',
    agentIdText: ', ausgewiesen durch {value}',
  },
};
