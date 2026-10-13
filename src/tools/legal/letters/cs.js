/** Šablony dopisů v češtině; struktura je popsána v en.js. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Věc:',
    greeting: 'Vážení,',
    closing: 'S pozdravem,',
    signature: 'Podpis',
    email: 'E-mail: {value}',
    phone: 'Telefon: {value}',
    id: 'Doklad totožnosti: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Žádost o přístup k osobním údajům',
      subject: 'Žádost o přístup k osobním údajům (čl. 15 GDPR)',
      body: [
        'Tímto uplatňuji své právo na přístup k osobním údajům podle čl. 15 obecného nařízení o ochraně osobních údajů (nařízení Evropského parlamentu a Rady (EU) 2016/679, GDPR).',
        { if: 'reference', text: 'Pro usnadnění mé identifikace uvádím své zákaznické číslo nebo číslo účtu u Vás: {reference}.' },
        'Žádám o potvrzení, zda zpracováváte osobní údaje, které se mne týkají, a pokud ano, o poskytnutí:',
        {
          list: [
            { if: 'copy', text: 'kopie všech osobních údajů, které o mně zpracováváte (čl. 15 odst. 3);' },
            'informací o účelech zpracování a kategoriích dotčených osobních údajů;',
            'informací o příjemcích nebo kategoriích příjemců, kterým osobní údaje byly nebo budou zpřístupněny, zejména o příjemcích ve třetích zemích;',
            'informace o plánované době, po kterou budou osobní údaje uloženy, nebo není-li ji možné určit, o kritériích použitých ke stanovení této doby;',
            'veškerých dostupných informací o zdroji osobních údajů, pokud nebyly získány ode mne;',
            'informace, zda dochází k automatizovanému rozhodování, včetně profilování, a smysluplných informací o použitém postupu.',
          ],
        },
        { if: 'details', text: '{details}' },
        'V souladu s čl. 12 odst. 3 GDPR žádám o odpověď bez zbytečného odkladu, nejpozději však do jednoho měsíce od obdržení této žádosti. Podle čl. 12 odst. 5 GDPR se informace poskytují bezplatně.',
        'Pokud v této lhůtě neobdržím úplnou odpověď, vyhrazuji si právo podat stížnost u Úřadu pro ochranu osobních údajů.',
      ],
    },
    gdprRectification: {
      title: 'Žádost o opravu osobních údajů',
      subject: 'Žádost o opravu osobních údajů (čl. 16 GDPR)',
      body: [
        'Tímto uplatňuji své právo na opravu osobních údajů podle čl. 16 obecného nařízení o ochraně osobních údajů (nařízení (EU) 2016/679, GDPR).',
        { if: 'reference', text: 'Mé zákaznické číslo nebo číslo účtu u Vás: {reference}.' },
        'Následující osobní údaje, které o mně zpracováváte, jsou nepřesné nebo neúplné:',
        '{incorrect}',
        'Žádám o jejich opravu takto:',
        '{correct}',
        'V souladu s čl. 19 GDPR Vás rovněž žádám, abyste o provedené opravě informovali všechny příjemce, kterým byly tyto údaje zpřístupněny.',
        'Žádám o potvrzení provedené opravy bez zbytečného odkladu, nejpozději však do jednoho měsíce od obdržení této žádosti (čl. 12 odst. 3 GDPR).',
      ],
    },
    gdprErasure: {
      title: 'Žádost o výmaz osobních údajů',
      subject: 'Žádost o výmaz osobních údajů (čl. 17 GDPR)',
      body: [
        'Tímto uplatňuji své právo na výmaz („právo být zapomenut“) podle čl. 17 obecného nařízení o ochraně osobních údajů (nařízení (EU) 2016/679, GDPR).',
        { if: 'reference', text: 'Mé zákaznické číslo nebo číslo účtu u Vás: {reference}.' },
        'Žádám o výmaz všech osobních údajů, které se mne týkají, bez zbytečného odkladu, a to z těchto důvodů:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'osobní údaje již nejsou potřebné pro účely, pro které byly shromážděny (čl. 17 odst. 1 písm. a));' },
            { if: 'groundConsent', text: 'odvolávám souhlas, na jehož základě byly údaje zpracovány, a neexistuje žádný další právní důvod pro zpracování (čl. 17 odst. 1 písm. b));' },
            { if: 'groundObjection', text: 'vznáším námitku proti zpracování a neexistují žádné převažující oprávněné důvody pro zpracování, nebo jsou údaje zpracovávány pro účely přímého marketingu (čl. 17 odst. 1 písm. c));' },
            { if: 'groundUnlawful', text: 'osobní údaje byly zpracovány protiprávně (čl. 17 odst. 1 písm. d)).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Pokud jste tyto údaje zveřejnili nebo je zpřístupnili jiným osobám, žádám Vás, abyste přijali přiměřené kroky k jejich informování o této žádosti (čl. 17 odst. 2 a čl. 19 GDPR).',
        'Žádám o potvrzení výmazu bez zbytečného odkladu, nejpozději však do jednoho měsíce od obdržení této žádosti (čl. 12 odst. 3 GDPR). Pokud se domníváte, že se uplatní některá z výjimek, uveďte ji prosím i s odůvodněním.',
      ],
    },
    gdprObjection: {
      title: 'Námitka proti zpracování osobních údajů',
      subject: 'Námitka proti zpracování osobních údajů (čl. 21 GDPR)',
      body: [
        'Podle čl. 21 obecného nařízení o ochraně osobních údajů (nařízení (EU) 2016/679, GDPR) tímto vznáším námitku proti zpracování svých osobních údajů.',
        { if: 'reference', text: 'Mé zákaznické číslo nebo číslo účtu u Vás: {reference}.' },
        { if: 'marketing', text: 'Vznáším námitku proti jakémukoli zpracování svých osobních údajů pro účely přímého marketingu, včetně profilování, pokud se týká tohoto přímého marketingu. Podle čl. 21 odst. 3 již nesmějí být mé osobní údaje pro tyto účely zpracovávány.' },
        { if: 'reasons', text: 'Vznáším námitku proti zpracování založenému na oprávněném zájmu nebo na plnění úkolu prováděného ve veřejném zájmu, a to z důvodů týkajících se mé konkrétní situace: {reasons}' },
        'Žádám, abyste zpracování ukončili a potvrdili mi to bez zbytečného odkladu, nejpozději však do jednoho měsíce od obdržení této žádosti (čl. 12 odst. 3 GDPR).',
      ],
    },
    gdprPortability: {
      title: 'Žádost o přenositelnost údajů',
      subject: 'Žádost o přenositelnost údajů (čl. 20 GDPR)',
      body: [
        'Tímto uplatňuji své právo na přenositelnost údajů podle čl. 20 obecného nařízení o ochraně osobních údajů (nařízení (EU) 2016/679, GDPR).',
        { if: 'reference', text: 'Mé zákaznické číslo nebo číslo účtu u Vás: {reference}.' },
        'Žádám o poskytnutí osobních údajů, které se mne týkají a které jsem Vám poskytl(a), ve strukturovaném, běžně používaném a strojově čitelném formátu (například CSV, JSON nebo XML).',
        { if: 'newController', text: 'Je-li to technicky proveditelné, předejte prosím tyto údaje přímo jinému správci: {newController} (čl. 20 odst. 2).' },
        'Žádám o bezplatné vyřízení bez zbytečného odkladu, nejpozději však do jednoho měsíce od obdržení této žádosti (čl. 12 odst. 3 GDPR).',
      ],
    },
    gdprConsent: {
      title: 'Odvolání souhlasu',
      subject: 'Odvolání souhlasu se zpracováním osobních údajů (čl. 7 odst. 3 GDPR)',
      body: [
        'Podle čl. 7 odst. 3 obecného nařízení o ochraně osobních údajů (nařízení (EU) 2016/679, GDPR) tímto s okamžitou účinností odvolávám svůj souhlas se zpracováním svých osobních údajů pro tento účel: {processing}.',
        { if: 'reference', text: 'Mé zákaznické číslo nebo číslo účtu u Vás: {reference}.' },
        'Žádám, abyste toto zpracování ukončili, a pokud neexistuje jiný právní důvod, dotčené údaje vymazali (čl. 17 odst. 1 písm. b) GDPR).',
        'Žádám o potvrzení provedených kroků do jednoho měsíce od obdržení tohoto dopisu (čl. 12 odst. 3 GDPR).',
      ],
    },
    formalNotice: {
      title: 'Předžalobní výzva k zaplacení',
      subject: 'Předžalobní výzva k zaplacení částky {amount}',
      body: [
        '{senderName} má vůči Vám pohledávku ve výši {amount}, která byla splatná dne {dueDate} a dosud nebyla uhrazena. Právním důvodem pohledávky je {basis}.',
        '{senderName} Vás tímto vyzývá k zaplacení této částky ve lhůtě {payDays} dnů od doručení této výzvy.',
        { if: 'iban', text: 'Částku uhraďte bankovním převodem na účet č. {iban}, jehož majitelem je {senderName}.' },
        { if: 'interest', text: 'Až do úplného zaplacení dlužné částky nadále nabíhá úrok z prodlení podle smlouvy nebo právních předpisů.' },
        'Nebude-li částka v této lhůtě uhrazena, {senderName} bez dalšího upozornění uplatní svůj nárok soudní cestou a navrhne, aby Vám soud uložil povinnost nahradit náklady řízení.',
        'Pokud jste již zaplatili, považujte prosím tuto výzvu za bezpředmětnou a zašlete doklad o zaplacení.',
      ],
    },
    powerOfAttorney: {
      title: 'Plná moc',
      body: [
        'Já, níže podepsaný(á) {senderName}, bytem {senderAddress}{senderIdText}, tímto uděluji plnou moc zmocněnci:',
        '{agentName}{agentAddressText}{agentIdText},',
        'aby mě zastupoval(a) a jednal(a) mým jménem a na můj účet v tomto rozsahu:',
        '{powers}',
        'Za tímto účelem je zmocněnec oprávněn podepisovat, podávat a přebírat veškeré písemnosti a činit veškerá potřebná prohlášení vůči všem orgánům a osobám.',
        { if: 'validUntil', text: 'Tato plná moc je platná do {validUntil}, nebude-li dříve odvolána.' },
        { unless: 'validUntil', text: 'Tato plná moc je platná až do jejího písemného odvolání.' },
      ],
    },
  },
  parts: {
    senderIdText: ', doklad totožnosti: {value}',
    agentAddressText: ', bytem {value}',
    agentIdText: ', doklad totožnosti: {value}',
  },
};
