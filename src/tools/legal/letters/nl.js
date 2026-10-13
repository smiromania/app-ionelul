/** Briefsjablonen in het Nederlands; structuur in en.js. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Betreft:',
    greeting: 'Geachte heer, mevrouw,',
    closing: 'Met vriendelijke groet,',
    signature: 'Handtekening',
    email: 'E-mail: {value}',
    phone: 'Telefoon: {value}',
    id: 'Identiteitsbewijs: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Verzoek om inzage in persoonsgegevens',
      subject: 'Verzoek om inzage in persoonsgegevens (artikel 15 AVG)',
      body: [
        'Hierbij maak ik gebruik van mijn recht van inzage op grond van artikel 15 van Verordening (EU) 2016/679 (de Algemene verordening gegevensbescherming, AVG).',
        { if: 'reference', text: 'Om mij te kunnen identificeren: mijn klant- of accountnummer bij u is {reference}.' },
        'Ik verzoek u mij te laten weten of u persoonsgegevens over mij verwerkt en, zo ja, mij het volgende te verstrekken:',
        {
          list: [
            { if: 'copy', text: 'een kopie van alle persoonsgegevens die u over mij bewaart (artikel 15, lid 3);' },
            'de verwerkingsdoeleinden en de betrokken categorieën van persoonsgegevens;',
            'de ontvangers of categorieën van ontvangers aan wie de gegevens zijn of zullen worden verstrekt, met name ontvangers in derde landen;',
            'de periode gedurende welke de gegevens zullen worden opgeslagen, of de criteria om die periode te bepalen;',
            'de bron van de gegevens, indien deze niet bij mij zijn verzameld;',
            'het bestaan van geautomatiseerde besluitvorming, met inbegrip van profilering, en nuttige informatie over de onderliggende logica.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Op grond van artikel 12, lid 3, AVG verzoek ik u onverwijld en in ieder geval binnen een maand na ontvangst van dit verzoek te reageren. Op grond van artikel 12, lid 5, AVG moet de informatie kosteloos worden verstrekt.',
        'Als ik binnen deze termijn geen volledig antwoord ontvang, behoud ik mij het recht voor een klacht in te dienen bij de Autoriteit Persoonsgegevens of een andere bevoegde toezichthoudende autoriteit.',
      ],
    },
    gdprRectification: {
      title: 'Verzoek om rectificatie van persoonsgegevens',
      subject: 'Verzoek om rectificatie van persoonsgegevens (artikel 16 AVG)',
      body: [
        'Hierbij maak ik gebruik van mijn recht op rectificatie op grond van artikel 16 van Verordening (EU) 2016/679 (AVG).',
        { if: 'reference', text: 'Mijn klant- of accountnummer bij u is {reference}.' },
        'De volgende persoonsgegevens die u over mij bewaart, zijn onjuist of onvolledig:',
        '{incorrect}',
        'Ik verzoek u deze als volgt te corrigeren:',
        '{correct}',
        'Op grond van artikel 19 AVG verzoek ik u bovendien iedere ontvanger aan wie deze gegevens zijn verstrekt, van de rectificatie in kennis te stellen.',
        'Ik verzoek u de rectificatie onverwijld en in ieder geval binnen een maand na ontvangst van dit verzoek te bevestigen (artikel 12, lid 3, AVG).',
      ],
    },
    gdprErasure: {
      title: 'Verzoek om wissing van persoonsgegevens',
      subject: 'Verzoek om wissing van persoonsgegevens (artikel 17 AVG)',
      body: [
        'Hierbij maak ik gebruik van mijn recht op gegevenswissing (“recht op vergetelheid”) op grond van artikel 17 van Verordening (EU) 2016/679 (AVG).',
        { if: 'reference', text: 'Mijn klant- of accountnummer bij u is {reference}.' },
        'Ik verzoek u alle persoonsgegevens over mij onverwijld te wissen, op de volgende gronden:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'de gegevens zijn niet langer nodig voor de doeleinden waarvoor zij zijn verzameld (artikel 17, lid 1, onder a));' },
            { if: 'groundConsent', text: 'ik trek de toestemming waarop de verwerking berust in, en er is geen andere rechtsgrond voor de verwerking (artikel 17, lid 1, onder b));' },
            { if: 'groundObjection', text: 'ik maak bezwaar tegen de verwerking en er zijn geen prevalerende dwingende gerechtvaardigde gronden voor de verwerking, of de gegevens worden verwerkt voor direct marketing (artikel 17, lid 1, onder c));' },
            { if: 'groundUnlawful', text: 'de gegevens zijn onrechtmatig verwerkt (artikel 17, lid 1, onder d)).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Als u deze gegevens openbaar hebt gemaakt of aan anderen hebt verstrekt, verzoek ik u redelijke maatregelen te nemen om hen van dit verzoek op de hoogte te stellen (artikel 17, lid 2, en artikel 19 AVG).',
        'Ik verzoek u de wissing onverwijld en in ieder geval binnen een maand na ontvangst van dit verzoek te bevestigen (artikel 12, lid 3, AVG). Als u van mening bent dat een uitzondering van toepassing is, verzoek ik u die uitzondering en de redenen daarvoor te vermelden.',
      ],
    },
    gdprObjection: {
      title: 'Bezwaar tegen de verwerking van persoonsgegevens',
      subject: 'Bezwaar tegen de verwerking van persoonsgegevens (artikel 21 AVG)',
      body: [
        'Hierbij maak ik op grond van artikel 21 van Verordening (EU) 2016/679 (AVG) bezwaar tegen de verwerking van mijn persoonsgegevens.',
        { if: 'reference', text: 'Mijn klant- of accountnummer bij u is {reference}.' },
        { if: 'marketing', text: 'Ik maak bezwaar tegen iedere verwerking van mijn persoonsgegevens voor direct marketing, met inbegrip van daarmee verband houdende profilering. Op grond van artikel 21, lid 3, moet u deze verwerking staken.' },
        { if: 'reasons', text: 'Ik maak bezwaar tegen de verwerking die berust op gerechtvaardigde belangen of op de vervulling van een taak van algemeen belang, om de volgende redenen die verband houden met mijn specifieke situatie: {reasons}' },
        'Ik verzoek u de verwerking te staken en mij dit onverwijld en in ieder geval binnen een maand na ontvangst van dit verzoek te bevestigen (artikel 12, lid 3, AVG).',
      ],
    },
    gdprPortability: {
      title: 'Verzoek om overdraagbaarheid van gegevens',
      subject: 'Verzoek om overdraagbaarheid van gegevens (artikel 20 AVG)',
      body: [
        'Hierbij maak ik gebruik van mijn recht op overdraagbaarheid van gegevens op grond van artikel 20 van Verordening (EU) 2016/679 (AVG).',
        { if: 'reference', text: 'Mijn klant- of accountnummer bij u is {reference}.' },
        'Ik verzoek u mij de persoonsgegevens over mij die ik aan u heb verstrekt, te bezorgen in een gestructureerde, gangbare en machineleesbare vorm (bijvoorbeeld CSV, JSON of XML).',
        { if: 'newController', text: 'Indien dit technisch mogelijk is, verzoek ik u deze gegevens rechtstreeks door te zenden aan {newController} (artikel 20, lid 2).' },
        'Ik verzoek u dit kosteloos, onverwijld en in ieder geval binnen een maand na ontvangst van dit verzoek te doen (artikel 12, lid 3, AVG).',
      ],
    },
    gdprConsent: {
      title: 'Intrekking van toestemming',
      subject: 'Intrekking van toestemming voor de verwerking van persoonsgegevens (artikel 7, lid 3, AVG)',
      body: [
        'Op grond van artikel 7, lid 3, van Verordening (EU) 2016/679 (AVG) trek ik met onmiddellijke ingang mijn toestemming in voor de verwerking van mijn persoonsgegevens voor het volgende doel: {processing}.',
        { if: 'reference', text: 'Mijn klant- of accountnummer bij u is {reference}.' },
        'Ik verzoek u deze verwerking te staken en, tenzij een andere rechtsgrond van toepassing is, de betrokken gegevens te wissen (artikel 17, lid 1, onder b), AVG).',
        'Ik verzoek u mij binnen een maand na ontvangst van deze brief te bevestigen dat u hieraan gevolg hebt gegeven (artikel 12, lid 3, AVG).',
      ],
    },
    formalNotice: {
      title: 'Ingebrekestelling',
      subject: 'Ingebrekestelling en sommatie tot betaling van {amount}',
      body: [
        'Op grond van {basis} bent u aan {senderName} een bedrag van {amount} verschuldigd, dat op {dueDate} opeisbaar was en nog steeds niet is betaald.',
        '{senderName} stelt u hierbij formeel in gebreke en sommeert u dit bedrag binnen {payDays} dagen na ontvangst van deze brief te betalen.',
        { if: 'iban', text: 'U kunt betalen door overmaking op rekening {iban}, ten name van {senderName}.' },
        { if: 'interest', text: 'Over het bedrag blijft de contractuele of wettelijke rente wegens te late betaling verschuldigd tot de dag van volledige betaling.' },
        'Indien het bedrag niet binnen deze termijn is betaald, zal {senderName} zonder nadere aankondiging gerechtelijke stappen nemen om het te innen en de rechter verzoeken u in de proceskosten te veroordelen.',
        'Hebt u inmiddels betaald, dan kunt u deze brief als niet verzonden beschouwen; gelieve in dat geval een betalingsbewijs toe te sturen.',
      ],
    },
    powerOfAttorney: {
      title: 'Volmacht',
      body: [
        'Ondergetekende, {senderName}, wonende te {senderAddress}{senderIdText}, verleent hierbij volmacht aan',
        '{agentName}{agentAddressText}{agentIdText},',
        'om namens ondergetekende en voor diens rekening het volgende te verrichten:',
        '{powers}',
        'Daartoe kan de gevolmachtigde alle benodigde stukken ondertekenen, indienen en in ontvangst nemen en alle nodige verklaringen afleggen, tegenover iedere instantie of persoon.',
        { if: 'validUntil', text: 'Deze volmacht is geldig tot en met {validUntil}, tenzij zij eerder wordt herroepen.' },
        { unless: 'validUntil', text: 'Deze volmacht is geldig totdat zij schriftelijk wordt herroepen.' },
      ],
    },
  },
  parts: {
    senderIdText: ', zich legitimerend met {value}',
    agentAddressText: ', wonende te {value}',
    agentIdText: ', zich legitimerend met {value}',
  },
};
