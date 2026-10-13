/** Szablony pism po polsku; strukturę opisano w en.js. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Dotyczy:',
    greeting: 'Szanowni Państwo,',
    closing: 'Z poważaniem,',
    signature: 'Podpis',
    email: 'E-mail: {value}',
    phone: 'Telefon: {value}',
    id: 'Dokument tożsamości: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Wniosek o dostęp do danych osobowych',
      subject: 'Wniosek o dostęp do danych osobowych (art. 15 RODO)',
      body: [
        'Na podstawie art. 15 rozporządzenia Parlamentu Europejskiego i Rady (UE) 2016/679 (ogólnego rozporządzenia o ochronie danych, RODO) korzystam z przysługującego mi prawa dostępu do danych osobowych.',
        { if: 'reference', text: 'Dla ułatwienia identyfikacji podaję mój numer klienta lub numer konta u Państwa: {reference}.' },
        'Proszę o potwierdzenie, czy przetwarzają Państwo dotyczące mnie dane osobowe, a jeżeli tak – o przekazanie mi:',
        {
          list: [
            { if: 'copy', text: 'kopii wszystkich moich danych osobowych, które Państwo posiadają (art. 15 ust. 3);' },
            'informacji o celach przetwarzania oraz o kategoriach odnośnych danych osobowych;',
            'informacji o odbiorcach lub kategoriach odbiorców, którym dane zostały lub zostaną ujawnione, w szczególności o odbiorcach w państwach trzecich;',
            'informacji o okresie, przez który dane będą przechowywane, a gdy nie jest to możliwe – o kryteriach ustalania tego okresu;',
            'wszelkich dostępnych informacji o źródle danych, jeżeli nie zostały one zebrane ode mnie;',
            'informacji o zautomatyzowanym podejmowaniu decyzji, w tym o profilowaniu, jeżeli ma ono miejsce, oraz istotnych informacji o zasadach ich podejmowania.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Zgodnie z art. 12 ust. 3 RODO proszę o udzielenie odpowiedzi bez zbędnej zwłoki, a w każdym razie w terminie miesiąca od otrzymania niniejszego wniosku. Zgodnie z art. 12 ust. 5 RODO informacje te należy przekazać nieodpłatnie.',
        'W przypadku nieotrzymania pełnej odpowiedzi w tym terminie zastrzegam sobie prawo do wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych.',
      ],
    },
    gdprRectification: {
      title: 'Wniosek o sprostowanie danych osobowych',
      subject: 'Wniosek o sprostowanie danych osobowych (art. 16 RODO)',
      body: [
        'Na podstawie art. 16 rozporządzenia (UE) 2016/679 (RODO) korzystam z przysługującego mi prawa do sprostowania danych osobowych.',
        { if: 'reference', text: 'Mój numer klienta lub numer konta u Państwa: {reference}.' },
        'Następujące dane osobowe, które Państwo posiadają na mój temat, są nieprawidłowe lub niekompletne:',
        '{incorrect}',
        'Proszę o ich sprostowanie w następujący sposób:',
        '{correct}',
        'Zgodnie z art. 19 RODO proszę również o poinformowanie o sprostowaniu każdego odbiorcy, któremu dane te zostały ujawnione.',
        'Proszę o potwierdzenie sprostowania bez zbędnej zwłoki, a w każdym razie w terminie miesiąca od otrzymania niniejszego wniosku (art. 12 ust. 3 RODO).',
      ],
    },
    gdprErasure: {
      title: 'Wniosek o usunięcie danych osobowych',
      subject: 'Wniosek o usunięcie danych osobowych (art. 17 RODO)',
      body: [
        'Na podstawie art. 17 rozporządzenia (UE) 2016/679 (RODO) korzystam z przysługującego mi prawa do usunięcia danych („prawa do bycia zapomnianym”).',
        { if: 'reference', text: 'Mój numer klienta lub numer konta u Państwa: {reference}.' },
        'Proszę o usunięcie bez zbędnej zwłoki wszystkich dotyczących mnie danych osobowych z następujących powodów:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'dane nie są już niezbędne do celów, w których zostały zebrane (art. 17 ust. 1 lit. a));' },
            { if: 'groundConsent', text: 'cofam zgodę, na której opiera się przetwarzanie, a nie istnieje inna podstawa prawna przetwarzania (art. 17 ust. 1 lit. b));' },
            { if: 'groundObjection', text: 'wnoszę sprzeciw wobec przetwarzania i nie występują nadrzędne prawnie uzasadnione podstawy przetwarzania lub dane są przetwarzane na potrzeby marketingu bezpośredniego (art. 17 ust. 1 lit. c));' },
            { if: 'groundUnlawful', text: 'dane były przetwarzane niezgodnie z prawem (art. 17 ust. 1 lit. d)).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Jeżeli upublicznili Państwo te dane lub ujawnili je innym podmiotom, proszę o podjęcie rozsądnych działań w celu poinformowania ich o niniejszym żądaniu (art. 17 ust. 2 i art. 19 RODO).',
        'Proszę o potwierdzenie usunięcia danych bez zbędnej zwłoki, a w każdym razie w terminie miesiąca od otrzymania niniejszego wniosku (art. 12 ust. 3 RODO). Jeżeli Państwa zdaniem ma zastosowanie któryś z wyjątków, proszę o jego wskazanie wraz z uzasadnieniem.',
      ],
    },
    gdprObjection: {
      title: 'Sprzeciw wobec przetwarzania danych osobowych',
      subject: 'Sprzeciw wobec przetwarzania danych osobowych (art. 21 RODO)',
      body: [
        'Na podstawie art. 21 rozporządzenia (UE) 2016/679 (RODO) wnoszę sprzeciw wobec przetwarzania moich danych osobowych.',
        { if: 'reference', text: 'Mój numer klienta lub numer konta u Państwa: {reference}.' },
        { if: 'marketing', text: 'Wnoszę sprzeciw wobec wszelkiego przetwarzania moich danych osobowych na potrzeby marketingu bezpośredniego, w tym profilowania w zakresie, w jakim jest ono związane z takim marketingiem. Zgodnie z art. 21 ust. 3 moje dane nie mogą być już przetwarzane do takich celów.' },
        { if: 'reasons', text: 'Wnoszę sprzeciw wobec przetwarzania opartego na prawnie uzasadnionym interesie lub na wykonywaniu zadania realizowanego w interesie publicznym, z przyczyn związanych z moją szczególną sytuacją: {reasons}' },
        'Proszę o zaprzestanie przetwarzania oraz o potwierdzenie tego bez zbędnej zwłoki, a w każdym razie w terminie miesiąca od otrzymania niniejszego wniosku (art. 12 ust. 3 RODO).',
      ],
    },
    gdprPortability: {
      title: 'Wniosek o przeniesienie danych',
      subject: 'Wniosek o przeniesienie danych (art. 20 RODO)',
      body: [
        'Na podstawie art. 20 rozporządzenia (UE) 2016/679 (RODO) korzystam z przysługującego mi prawa do przenoszenia danych.',
        { if: 'reference', text: 'Mój numer klienta lub numer konta u Państwa: {reference}.' },
        'Proszę o wydanie mi dotyczących mnie danych osobowych, które zostały przeze mnie Państwu dostarczone, w ustrukturyzowanym, powszechnie używanym formacie nadającym się do odczytu maszynowego (np. CSV, JSON lub XML).',
        { if: 'newController', text: 'O ile jest to technicznie możliwe, proszę o przesłanie tych danych bezpośrednio innemu administratorowi: {newController} (art. 20 ust. 2).' },
        'Proszę o nieodpłatne spełnienie żądania bez zbędnej zwłoki, a w każdym razie w terminie miesiąca od otrzymania niniejszego wniosku (art. 12 ust. 3 RODO).',
      ],
    },
    gdprConsent: {
      title: 'Cofnięcie zgody',
      subject: 'Cofnięcie zgody na przetwarzanie danych osobowych (art. 7 ust. 3 RODO)',
      body: [
        'Na podstawie art. 7 ust. 3 rozporządzenia (UE) 2016/679 (RODO) cofam, ze skutkiem natychmiastowym, zgodę na przetwarzanie moich danych osobowych w następującym celu: {processing}.',
        { if: 'reference', text: 'Mój numer klienta lub numer konta u Państwa: {reference}.' },
        'Proszę o zaprzestanie tego przetwarzania oraz – o ile nie istnieje inna podstawa prawna – o usunięcie tych danych (art. 17 ust. 1 lit. b) RODO).',
        'Proszę o potwierdzenie podjętych działań w terminie miesiąca od otrzymania niniejszego pisma (art. 12 ust. 3 RODO).',
      ],
    },
    formalNotice: {
      title: 'Przedsądowe wezwanie do zapłaty',
      subject: 'Przedsądowe wezwanie do zapłaty kwoty {amount}',
      body: [
        '{senderName} posiada wobec Państwa wymagalną wierzytelność w kwocie {amount}, płatną w dniu {dueDate}, która do dnia dzisiejszego nie została uregulowana. Podstawą wierzytelności jest {basis}.',
        'Niniejszym {senderName} wzywa Państwa do zapłaty powyższej kwoty w terminie {payDays} dni od dnia otrzymania niniejszego wezwania.',
        { if: 'iban', text: 'Zapłaty należy dokonać przelewem na rachunek bankowy nr {iban}, którego posiadaczem jest {senderName}.' },
        { if: 'interest', text: 'Do dnia zapłaty całej należności naliczane są nadal odsetki za opóźnienie przewidziane umową lub ustawą.' },
        'W przypadku bezskutecznego upływu powyższego terminu {senderName} wystąpi na drogę sądową w celu dochodzenia należności, bez dodatkowego wezwania, i wniesie o zasądzenie od Państwa zwrotu kosztów postępowania.',
        'Jeżeli zapłata została już dokonana, niniejsze wezwanie należy uznać za bezprzedmiotowe, a dowód zapłaty przesłać nadawcy.',
      ],
    },
    powerOfAttorney: {
      title: 'Pełnomocnictwo',
      body: [
        'Ja, niżej podpisany(-a) {senderName}, zam. {senderAddress}{senderIdText}, niniejszym udzielam pełnomocnictwa:',
        '{agentName}{agentAddressText}{agentIdText},',
        'do działania w moim imieniu i na moją rzecz w następującym zakresie:',
        '{powers}',
        'W tym celu pełnomocnik jest umocowany do podpisywania, składania i odbierania wszelkich dokumentów oraz do składania wszelkich niezbędnych oświadczeń przed wszelkimi organami i osobami.',
        { if: 'validUntil', text: 'Pełnomocnictwo jest ważne do dnia {validUntil}, o ile nie zostanie wcześniej odwołane.' },
        { unless: 'validUntil', text: 'Pełnomocnictwo jest ważne do czasu jego pisemnego odwołania.' },
      ],
    },
  },
  parts: {
    senderIdText: ', dokument tożsamości: {value}',
    agentAddressText: ', zam. {value}',
    agentIdText: ', dokument tożsamości: {value}',
  },
};
