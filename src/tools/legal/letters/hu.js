/** Levélsablonok magyarul; a szerkezet leírása az en.js fájlban található. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Tárgy:',
    greeting: 'Tisztelt Hölgyem/Uram!',
    closing: 'Tisztelettel:',
    signature: 'Aláírás',
    email: 'E-mail: {value}',
    phone: 'Telefon: {value}',
    id: 'Személyazonosító okmány: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Kérelem a személyes adatokhoz való hozzáférésre',
      subject: 'Kérelem a személyes adatokhoz való hozzáférésre (GDPR 15. cikk)',
      body: [
        'Az Európai Parlament és a Tanács (EU) 2016/679 rendelete (általános adatvédelmi rendelet, a továbbiakban: GDPR) 15. cikke alapján élni kívánok a személyes adataimhoz való hozzáférés jogával.',
        { if: 'reference', text: 'Azonosításom megkönnyítése érdekében közlöm, hogy az Önöknél nyilvántartott ügyfél- vagy számlaszámom: {reference}.' },
        'Kérem, tájékoztassanak arról, hogy kezelnek-e rám vonatkozó személyes adatokat, és ha igen, bocsássák rendelkezésemre az alábbiakat:',
        {
          list: [
            { if: 'copy', text: 'az Önök által rólam kezelt valamennyi személyes adat másolatát (15. cikk (3) bekezdés);' },
            'az adatkezelés céljait és az érintett személyes adatok kategóriáit;',
            'azokat a címzetteket vagy címzettek kategóriáit, akikkel a személyes adatokat közölték vagy közölni fogják, különös tekintettel a harmadik országbeli címzettekre;',
            'a személyes adatok tárolásának tervezett időtartamát, vagy ha ez nem lehetséges, ezen időtartam meghatározásának szempontjait;',
            'az adatok forrására vonatkozó minden elérhető információt, ha azokat nem tőlem gyűjtötték;',
            'annak tényét, hogy sor kerül-e automatizált döntéshozatalra, ideértve a profilalkotást is, valamint az alkalmazott logikára vonatkozó érthető információkat.',
          ],
        },
        { if: 'details', text: '{details}' },
        'A GDPR 12. cikk (3) bekezdése alapján kérem, hogy indokolatlan késedelem nélkül, de legkésőbb a kérelem kézhezvételétől számított egy hónapon belül válaszoljanak. A 12. cikk (5) bekezdése szerint a tájékoztatást díjmentesen kell megadni.',
        'Amennyiben e határidőn belül nem kapok teljes körű választ, fenntartom a jogomat, hogy panaszt tegyek a Nemzeti Adatvédelmi és Információszabadság Hatóságnál (NAIH).',
      ],
    },
    gdprRectification: {
      title: 'Kérelem személyes adatok helyesbítésére',
      subject: 'Kérelem személyes adatok helyesbítésére (GDPR 16. cikk)',
      body: [
        'Az (EU) 2016/679 rendelet (általános adatvédelmi rendelet, a továbbiakban: GDPR) 16. cikke alapján élni kívánok a helyesbítéshez való jogommal.',
        { if: 'reference', text: 'Az Önöknél nyilvántartott ügyfél- vagy számlaszámom: {reference}.' },
        'Az Önök által rólam kezelt alábbi személyes adatok pontatlanok vagy hiányosak:',
        '{incorrect}',
        'Kérem, hogy azokat az alábbiak szerint helyesbítsék:',
        '{correct}',
        'A GDPR 19. cikke alapján kérem továbbá, hogy a helyesbítésről tájékoztassanak minden olyan címzettet, akivel ezeket az adatokat közölték.',
        'Kérem, hogy a helyesbítést indokolatlan késedelem nélkül, de legkésőbb a kérelem kézhezvételétől számított egy hónapon belül erősítsék meg (GDPR 12. cikk (3) bekezdés).',
      ],
    },
    gdprErasure: {
      title: 'Kérelem személyes adatok törlésére',
      subject: 'Kérelem személyes adatok törlésére (GDPR 17. cikk)',
      body: [
        'Az (EU) 2016/679 rendelet (általános adatvédelmi rendelet, a továbbiakban: GDPR) 17. cikke alapján élni kívánok a törléshez való jogommal („az elfeledtetéshez való jog”).',
        { if: 'reference', text: 'Az Önöknél nyilvántartott ügyfél- vagy számlaszámom: {reference}.' },
        'Kérem, hogy a rám vonatkozó valamennyi személyes adatot indokolatlan késedelem nélkül töröljék, az alábbi okokból:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'a személyes adatokra már nincs szükség abból a célból, amelyből azokat gyűjtötték (17. cikk (1) bekezdés a) pont);' },
            { if: 'groundConsent', text: 'visszavonom az adatkezelés alapját képező hozzájárulásomat, és az adatkezelésnek nincs más jogalapja (17. cikk (1) bekezdés b) pont);' },
            { if: 'groundObjection', text: 'tiltakozom az adatkezelés ellen, és nincs elsőbbséget élvező jogszerű ok az adatkezelésre, vagy az adatkezelés közvetlen üzletszerzés érdekében történik (17. cikk (1) bekezdés c) pont);' },
            { if: 'groundUnlawful', text: 'a személyes adatokat jogellenesen kezelték (17. cikk (1) bekezdés d) pont).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Amennyiben ezeket az adatokat nyilvánosságra hozták vagy másokkal közölték, kérem, tegyenek észszerű lépéseket annak érdekében, hogy őket e kérelemről tájékoztassák (GDPR 17. cikk (2) bekezdés és 19. cikk).',
        'Kérem, hogy a törlést indokolatlan késedelem nélkül, de legkésőbb a kérelem kézhezvételétől számított egy hónapon belül erősítsék meg (GDPR 12. cikk (3) bekezdés). Ha álláspontjuk szerint valamely kivétel alkalmazandó, kérem, jelöljék meg azt és annak indokait.',
      ],
    },
    gdprObjection: {
      title: 'Tiltakozás személyes adatok kezelése ellen',
      subject: 'Tiltakozás személyes adatok kezelése ellen (GDPR 21. cikk)',
      body: [
        'Az (EU) 2016/679 rendelet (általános adatvédelmi rendelet, a továbbiakban: GDPR) 21. cikke alapján tiltakozom személyes adataim kezelése ellen.',
        { if: 'reference', text: 'Az Önöknél nyilvántartott ügyfél- vagy számlaszámom: {reference}.' },
        { if: 'marketing', text: 'Tiltakozom személyes adataim közvetlen üzletszerzés érdekében történő kezelése ellen, ideértve az ehhez kapcsolódó profilalkotást is. A 21. cikk (3) bekezdése értelmében személyes adataim e célból a továbbiakban nem kezelhetők.' },
        { if: 'reasons', text: 'Tiltakozom a jogos érdeken vagy közérdekű feladat végrehajtásán alapuló adatkezelés ellen, a saját helyzetemmel kapcsolatos alábbi okokból: {reasons}' },
        'Kérem, hogy az adatkezelést szüntessék meg, és ezt indokolatlan késedelem nélkül, de legkésőbb a kérelem kézhezvételétől számított egy hónapon belül erősítsék meg (GDPR 12. cikk (3) bekezdés).',
      ],
    },
    gdprPortability: {
      title: 'Kérelem az adathordozhatósághoz való jog gyakorlására',
      subject: 'Kérelem az adathordozhatósághoz való jog gyakorlására (GDPR 20. cikk)',
      body: [
        'Az (EU) 2016/679 rendelet (általános adatvédelmi rendelet, a továbbiakban: GDPR) 20. cikke alapján élni kívánok az adathordozhatósághoz való jogommal.',
        { if: 'reference', text: 'Az Önöknél nyilvántartott ügyfél- vagy számlaszámom: {reference}.' },
        'Kérem, hogy a rám vonatkozó, általam Önöknek átadott személyes adatokat tagolt, széles körben használt, géppel olvasható formátumban (például CSV, JSON vagy XML) bocsássák rendelkezésemre.',
        { if: 'newController', text: 'Amennyiben ez technikailag megvalósítható, kérem, hogy ezeket az adatokat közvetlenül a következő adatkezelőnek továbbítsák: {newController} (20. cikk (2) bekezdés).' },
        'Kérem, hogy kérelmemet díjmentesen, indokolatlan késedelem nélkül, de legkésőbb a kérelem kézhezvételétől számított egy hónapon belül teljesítsék (GDPR 12. cikk (3) bekezdés).',
      ],
    },
    gdprConsent: {
      title: 'Hozzájárulás visszavonása',
      subject: 'Személyes adatok kezeléséhez adott hozzájárulás visszavonása (GDPR 7. cikk (3) bekezdés)',
      body: [
        'Az (EU) 2016/679 rendelet (általános adatvédelmi rendelet, a továbbiakban: GDPR) 7. cikk (3) bekezdése alapján azonnali hatállyal visszavonom a személyes adataim következő célú kezeléséhez adott hozzájárulásomat: {processing}.',
        { if: 'reference', text: 'Az Önöknél nyilvántartott ügyfél- vagy számlaszámom: {reference}.' },
        'Kérem, hogy ezt az adatkezelést szüntessék meg, és amennyiben más jogalap nem áll fenn, az érintett adatokat töröljék (GDPR 17. cikk (1) bekezdés b) pont).',
        'Kérem, hogy a megtett intézkedésekről e levél kézhezvételétől számított egy hónapon belül tájékoztassanak (GDPR 12. cikk (3) bekezdés).',
      ],
    },
    formalNotice: {
      title: 'Fizetési felszólítás',
      subject: 'Fizetési felszólítás {amount} összeg megfizetésére',
      body: [
        '{senderName} {amount} összegű követeléssel rendelkezik Önnel szemben, amely {dueDate} napján esedékessé vált, és amelyet a mai napig nem egyenlített ki. A követelés jogcíme: {basis}.',
        '{senderName} ezúton felszólítja Önt, hogy ezt az összeget a jelen levél kézhezvételétől számított {payDays} napon belül fizesse meg.',
        { if: 'iban', text: 'Az összeg banki átutalással a következő bankszámlára fizethető meg: {iban} (számlatulajdonos: {senderName}).' },
        { if: 'interest', text: 'A teljes összeg megfizetéséig a szerződésben vagy jogszabályban meghatározott késedelmi kamat folyamatosan felszámításra kerül.' },
        'Amennyiben az összeg e határidőn belül nem kerül megfizetésre, {senderName} további felszólítás nélkül bírósági úton érvényesíti követelését, és kérni fogja, hogy a bíróság kötelezze Önt az eljárási költségek megfizetésére.',
        'Amennyiben a tartozást már kiegyenlítette, kérjük, tekintse e levelet tárgytalannak, és küldje meg a fizetés igazolását.',
      ],
    },
    powerOfAttorney: {
      title: 'Meghatalmazás',
      body: [
        'Alulírott {senderName} (lakcím: {senderAddress}{senderIdText}) ezennel meghatalmazást adok az alábbi személy részére:',
        '{agentName}{agentAddressText}{agentIdText},',
        'hogy nevemben és helyettem az alábbiak szerint eljárjon:',
        '{powers}',
        'E célból a meghatalmazott jogosult bármely hatóság vagy személy előtt minden szükséges iratot aláírni, benyújtani és átvenni, valamint minden szükséges nyilatkozatot megtenni.',
        { if: 'validUntil', text: 'Jelen meghatalmazás {validUntil} napjáig érvényes, kivéve, ha azt korábban visszavonom.' },
        { unless: 'validUntil', text: 'Jelen meghatalmazás írásbeli visszavonásáig érvényes.' },
      ],
    },
  },
  parts: {
    senderIdText: ', személyazonosító okmány: {value}',
    agentAddressText: ', lakcím: {value}',
    agentIdText: ', személyazonosító okmány: {value}',
  },
};
