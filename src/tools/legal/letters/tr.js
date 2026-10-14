/** Türkçe mektup şablonları; yapı en.js dosyasında açıklanmıştır. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Konu:',
    greeting: 'Sayın Yetkili,',
    closing: 'Saygılarımla,',
    signature: 'İmza',
    email: 'E-posta: {value}',
    phone: 'Telefon: {value}',
    id: 'Kimlik bilgileri: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'İlgili kişi erişim talebi',
      subject: 'Kişisel verilere erişim talebi (GDPR madde 15)',
      body: [
        'İşbu yazı ile (AB) 2016/679 sayılı Genel Veri Koruma Tüzüğü (GDPR) madde 15 kapsamındaki erişim hakkımı kullanmaktayım.',
        { if: 'reference', text: 'Kimliğimin tespitine yardımcı olmak amacıyla belirtirim ki, nezdinizdeki müşteri veya hesap numaram {reference} şeklindedir.' },
        'Benimle ilgili kişisel verileri işleyip işlemediğinizi teyit etmenizi ve işliyorsanız bana aşağıdakileri sağlamanızı rica ederim:',
        {
          list: [
            { if: 'copy', text: 'hakkımda tuttuğunuz tüm kişisel verilerin bir kopyası (GDPR madde 15(3));' },
            'işleme amaçları ve ilgili kişisel veri kategorileri;',
            'verilerin açıklandığı veya açıklanacağı alıcılar ya da alıcı kategorileri, özellikle üçüncü ülkelerdeki alıcılar;',
            'verilerin saklanacağı süre veya bu sürenin belirlenmesinde kullanılan kriterler;',
            'verilerin benden toplanmamış olması halinde, verilerin kaynağı;',
            'profilleme dahil otomatik karar verme yapılıp yapılmadığı ve kullanılan mantığa ilişkin anlamlı bilgiler.',
          ],
        },
        { if: 'details', text: '{details}' },
        'GDPR madde 12(3) uyarınca, bu talebe gecikmeksizin ve her halükârda talebin alınmasından itibaren bir ay içinde yanıt vermenizi rica ederim. GDPR madde 12(5) uyarınca bilgilerin ücretsiz olarak sağlanması gerekmektedir.',
        'Bu süre içinde eksiksiz bir yanıt almamam halinde, yetkili veri koruma denetim makamına şikâyette bulunma hakkımı saklı tutarım.',
      ],
    },
    gdprRectification: {
      title: 'Kişisel verilerin düzeltilmesi talebi',
      subject: 'Kişisel verilerin düzeltilmesi talebi (GDPR madde 16)',
      body: [
        'İşbu yazı ile (AB) 2016/679 sayılı Genel Veri Koruma Tüzüğü (GDPR) madde 16 kapsamındaki düzeltme hakkımı kullanmaktayım.',
        { if: 'reference', text: 'Nezdinizdeki müşteri veya hesap numaram {reference} şeklindedir.' },
        'Hakkımda tuttuğunuz aşağıdaki kişisel veriler yanlış veya eksiktir:',
        '{incorrect}',
        'Bu verilerin aşağıdaki şekilde düzeltilmesini rica ederim:',
        '{correct}',
        'GDPR madde 19 uyarınca, bu verilerin açıklandığı her alıcıyı da düzeltme hakkında bilgilendirmenizi rica ederim.',
        'Düzeltmeyi gecikmeksizin ve her halükârda bu talebin alınmasından itibaren bir ay içinde teyit etmenizi rica ederim (GDPR madde 12(3)).',
      ],
    },
    gdprErasure: {
      title: 'Kişisel verilerin silinmesi talebi',
      subject: 'Kişisel verilerin silinmesi talebi (GDPR madde 17)',
      body: [
        'İşbu yazı ile (AB) 2016/679 sayılı Genel Veri Koruma Tüzüğü (GDPR) madde 17 kapsamındaki silme hakkımı (“unutulma hakkı”) kullanmaktayım.',
        { if: 'reference', text: 'Nezdinizdeki müşteri veya hesap numaram {reference} şeklindedir.' },
        'Benimle ilgili tüm kişisel verilerin aşağıdaki gerekçelerle gecikmeksizin silinmesini rica ederim:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'veriler, toplandıkları amaçlar bakımından artık gerekli değildir (GDPR madde 17(1)(a));' },
            { if: 'groundConsent', text: 'işlemenin dayandığı rızamı geri alıyorum ve işleme için başka bir hukuki dayanak bulunmamaktadır (GDPR madde 17(1)(b));' },
            { if: 'groundObjection', text: 'işlemeye itiraz ediyorum ve işleme için daha ağır basan meşru gerekçeler bulunmamaktadır ya da veriler doğrudan pazarlama amacıyla işlenmektedir (GDPR madde 17(1)(c));' },
            { if: 'groundUnlawful', text: 'veriler hukuka aykırı olarak işlenmiştir (GDPR madde 17(1)(d)).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Bu verileri kamuya açıkladıysanız veya başkalarına aktardıysanız, onları bu talep hakkında bilgilendirmek için makul adımları atmanızı rica ederim (GDPR madde 17(2) ve madde 19).',
        'Silme işlemini gecikmeksizin ve her halükârda bu talebin alınmasından itibaren bir ay içinde teyit etmenizi rica ederim (GDPR madde 12(3)). Bir istisnanın uygulandığı kanaatindeyseniz, lütfen bu istisnayı ve gerekçelerini belirtiniz.',
      ],
    },
    gdprObjection: {
      title: 'Kişisel verilerin işlenmesine itiraz',
      subject: 'Kişisel verilerin işlenmesine itiraz (GDPR madde 21)',
      body: [
        'İşbu yazı ile (AB) 2016/679 sayılı Genel Veri Koruma Tüzüğü (GDPR) madde 21 uyarınca kişisel verilerimin işlenmesine itiraz ediyorum.',
        { if: 'reference', text: 'Nezdinizdeki müşteri veya hesap numaram {reference} şeklindedir.' },
        { if: 'marketing', text: 'Kişisel verilerimin, bununla bağlantılı profilleme dahil, doğrudan pazarlama amacıyla her türlü işlenmesine itiraz ediyorum. GDPR madde 21(3) uyarınca bu işlemeyi durdurmanız gerekmektedir.' },
        { if: 'reasons', text: 'Meşru menfaatlere veya kamu yararına yürütülen bir göreve dayanan işlemeye, özel durumumla ilgili şu gerekçelerle itiraz ediyorum: {reasons}' },
        'İşlemeyi durdurmanızı ve bunu gecikmeksizin ve her halükârda bu talebin alınmasından itibaren bir ay içinde teyit etmenizi rica ederim (GDPR madde 12(3)).',
      ],
    },
    gdprPortability: {
      title: 'Veri taşınabilirliği talebi',
      subject: 'Veri taşınabilirliği talebi (GDPR madde 20)',
      body: [
        'İşbu yazı ile (AB) 2016/679 sayılı Genel Veri Koruma Tüzüğü (GDPR) madde 20 kapsamındaki veri taşınabilirliği hakkımı kullanmaktayım.',
        { if: 'reference', text: 'Nezdinizdeki müşteri veya hesap numaram {reference} şeklindedir.' },
        'Size sağlamış olduğum ve benimle ilgili olan kişisel verileri yapılandırılmış, yaygın olarak kullanılan ve makine tarafından okunabilir bir formatta (örneğin CSV, JSON veya XML) bana iletmenizi rica ederim.',
        { if: 'newController', text: 'Teknik olarak mümkün olduğu ölçüde, bu verileri doğrudan {newController} adlı veri sorumlusuna aktarmanızı rica ederim (GDPR madde 20(2)).' },
        'Bunu ücretsiz olarak, gecikmeksizin ve her halükârda bu talebin alınmasından itibaren bir ay içinde yapmanızı rica ederim (GDPR madde 12(3)).',
      ],
    },
    gdprConsent: {
      title: 'Rızanın geri alınması',
      subject: 'Kişisel verilerin işlenmesine ilişkin rızanın geri alınması (GDPR madde 7(3))',
      body: [
        '(AB) 2016/679 sayılı Genel Veri Koruma Tüzüğü (GDPR) madde 7(3) uyarınca, kişisel verilerimin şu amaçla işlenmesine ilişkin rızamı derhal geçerli olmak üzere geri alıyorum: {processing}.',
        { if: 'reference', text: 'Nezdinizdeki müşteri veya hesap numaram {reference} şeklindedir.' },
        'Bu işlemeyi durdurmanızı ve başka bir hukuki dayanak bulunmadığı sürece ilgili verileri silmenizi rica ederim (GDPR madde 17(1)(b)).',
        'Bu doğrultuda işlem yaptığınızı, bu yazının alınmasından itibaren bir ay içinde teyit etmenizi rica ederim (GDPR madde 12(3)).',
      ],
    },
    formalNotice: {
      title: 'Ödeme ihtarı',
      subject: '{amount} tutarındaki alacağın ödenmesine ilişkin ihtar',
      body: [
        '{basis} uyarınca, {senderName} adlı alacaklıya {dueDate} tarihinde ödenmesi gereken ve hâlen ödenmemiş olan {amount} tutarında borcunuz bulunmaktadır.',
        'İşbu ihtarname ile {senderName}, söz konusu tutarı bu yazının tebliğinden itibaren {payDays} gün içinde ödemenizi resmen ihtar eder.',
        { if: 'iban', text: 'Ödemeyi, hesap sahibi {senderName} olan {iban} numaralı hesaba banka havalesi yoluyla yapmanız rica olunur.' },
        { if: 'interest', text: 'Sözleşmede veya kanunda öngörülen gecikme faizi, borç tamamen ödenene kadar işlemeye devam etmektedir.' },
        'Belirtilen süre içinde ödeme yapılmaması halinde {senderName}, ayrıca bir ihtara gerek kalmaksızın alacağın tahsili için yasal yollara başvuracak olup yargılama giderlerinin tarafınıza yükletilmesini mahkemeden talep edecektir.',
        'Ödemeyi daha önce yapmış iseniz, işbu yazıyı dikkate almayarak ödeme belgesini alacaklıya iletmeniz rica olunur.',
      ],
    },
    powerOfAttorney: {
      title: 'Vekaletname',
      body: [
        'Aşağıda imzası bulunan ben, {senderName}, adres: {senderAddress}{senderIdText}, işbu vekaletname ile',
        '{agentName}{agentAddressText}{agentIdText},',
        'adlı kişiyi vekilim olarak tayin ediyor ve aşağıdaki işlerde benim adıma ve hesabıma hareket etmeye yetkili kılıyorum:',
        '{powers}',
        'Bu amaçla vekilim, her türlü makam ve kişi nezdinde gerekli her türlü belgeyi imzalamaya, sunmaya ve teslim almaya ve gerekli her türlü beyanda bulunmaya yetkilidir.',
        { if: 'validUntil', text: 'İşbu vekaletname, daha önce geri alınmadığı takdirde {validUntil} tarihine kadar geçerlidir.' },
        { unless: 'validUntil', text: 'İşbu vekaletname, yazılı olarak geri alınıncaya kadar geçerlidir.' },
      ],
    },
  },
  parts: {
    senderIdText: ', kimlik bilgileri: {value}',
    agentAddressText: ', adres: {value}',
    agentIdText: ', kimlik bilgileri: {value}',
  },
};
