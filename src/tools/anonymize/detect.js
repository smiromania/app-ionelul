/**
 * Finds personal data in text, for anonymizing documents. Pure functions with
 * no browser APIs, so the MCP server runs the same rules in Node.
 *
 * Two sources feed it: the rules here (numbers with check digits, contact
 * details, addresses, names after a title such as "domnul", "Mr." or
 * "Frau") and, optionally, a multilingual NER model (see ner.js) for names,
 * organizations and places anywhere in the text. Every name found is then
 * looked for again across the whole document, so "Popescu" alone is caught
 * once "Ion Popescu" was.
 *
 * A span is { start, end, type, text, key }: `key` groups the occurrences of
 * one value (one person, one IBAN) so they get the same replacement.
 */

/** In the order the options list them. */
export const TYPES = ['person', 'address', 'idNumber', 'birthDate', 'email', 'phone', 'bank', 'plate', 'ip', 'organization', 'location', 'custom'];

/** Off until switched on: companies and places are often fine to keep. */
export const OFF_BY_DEFAULT = ['organization', 'location'];

/** When two finds overlap, the higher one names the merged span. */
const PRIORITY = { custom: 12, email: 11, bank: 10, idNumber: 9, ip: 8, phone: 7, birthDate: 6, plate: 5, address: 4, person: 3, organization: 2, location: 1 };

const L = '\\p{L}';
const UP = '\\p{Lu}';
/** No letter or digit right before / after: a word boundary that knows ă, ș, ü... */
const B0 = `(?<![${L}\\d])`;
const B1 = `(?![${L}\\d])`;

const digitsOf = (text) => text.replace(/\D/g, '');

// --- Check digits ---------------------------------------------------------------------

function luhn(number) {
  let sum = 0;
  for (let i = 0; i < number.length; i++) {
    let d = Number(number[number.length - 1 - i]);
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const weighted = (digits, weights) => weights.reduce((sum, w, i) => sum + w * Number(digits[i]), 0);

function validDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Romania: CNP, 13 digits, birth date inside, weights 279146358279. */
function cnp(d) {
  const century = { 1: 1900, 2: 1900, 3: 1800, 4: 1800, 5: 2000, 6: 2000, 7: 1900, 8: 1900, 9: 1900 }[d[0]];
  if (!century) return false;
  const year = century + Number(d.slice(1, 3));
  // 7-9 (residents, foreigners) don't encode a reliable century; any valid day will do.
  if (!validDate(d[0] >= '7' ? 2000 : year, Number(d.slice(3, 5)), Number(d.slice(5, 7)))) return false;
  const rest = weighted(d, [2, 7, 9, 1, 4, 6, 3, 5, 8, 2, 7, 9]) % 11;
  return (rest === 10 ? 1 : rest) === Number(d[12]);
}

/** Bulgaria: EGN, 10 digits; months +20 (1800s) or +40 (2000s). */
function egn(d) {
  let month = Number(d.slice(2, 4));
  let year = 1900 + Number(d.slice(0, 2));
  if (month > 40) [month, year] = [month - 40, year + 100];
  else if (month > 20) [month, year] = [month - 20, year - 100];
  if (!validDate(year, month, Number(d.slice(4, 6)))) return false;
  const rest = weighted(d, [2, 4, 8, 5, 10, 9, 7, 3, 6]) % 11;
  return (rest === 10 ? 0 : rest) === Number(d[9]);
}

/** Poland: PESEL, 11 digits; months +80, +20, +40, +60 shift the century. */
function pesel(d) {
  const month = Number(d.slice(2, 4)) % 20;
  if (!validDate(2000, month, Number(d.slice(4, 6)))) return false;
  return (10 - (weighted(d, [1, 3, 7, 9, 1, 3, 7, 9, 1, 3]) % 10)) % 10 === Number(d[10]);
}

/** Turkey: T.C. Kimlik No, 11 digits. */
function tckn(d) {
  if (d[0] === '0') return false;
  const n = [...d].map(Number);
  const tenth = (((n[0] + n[2] + n[4] + n[6] + n[8]) * 7 - (n[1] + n[3] + n[5] + n[7])) % 10 + 10) % 10;
  return tenth === n[9] && n.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === n[10];
}

/** Czechia / Slovakia: rodné číslo, YYMMDD/XXXX divisible by 11. */
function rodneCislo(text) {
  const d = digitsOf(text);
  if (d.length !== 10) return false;
  const month = Number(d.slice(2, 4)) % 50 % 20;
  if (!validDate(2000, month, Number(d.slice(4, 6)))) return false;
  return BigInt(d) % 11n === 0n || (Number(d.slice(0, 9)) % 11 === 10 && d[9] === '0');
}

/** Spain: DNI (8 digits + letter) and NIE (X/Y/Z + 7 digits + letter). */
function dniNie(text) {
  const t = text.toUpperCase().replace(/[\s-]/g, '');
  const body = t.slice(0, -1).replace(/^[XYZ]/, (c) => 'XYZ'.indexOf(c));
  return 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(body) % 23] === t.at(-1);
}

/** France: NIR (sécurité sociale), 13 digits + 2-digit key; Corsica uses 2A / 2B. */
function nir(text) {
  const t = text.replace(/\s/g, '').toUpperCase();
  const body = t.slice(0, 13).replace('2A', '19').replace('2B', '18');
  return 97n - (BigInt(body) % 97n) === BigInt(t.slice(13));
}

/** US Social Security number: no 000, 666 or 9xx area, no 00 group, no 0000 serial. */
const ssn = (text) => !/^(000|666|9)/.test(text) && !/^\d{3}-00-/.test(text) && !text.endsWith('0000');

function iban(text) {
  const value = text.replace(/\s/g, '').toUpperCase();
  if (value.length < 15 || value.length > 34) return false;
  let remainder = 0;
  for (const char of value.slice(4) + value.slice(0, 4)) {
    const digits = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

// --- Patterns -----------------------------------------------------------------------

/** Turns 'domnul' into '[Dd]omnul|DOMNUL', so titles match at a sentence start or in capitals. */
function anyCase(words) {
  const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return words
    .flatMap((word) => {
      const first = word[0];
      const head = first.toLowerCase() === first.toUpperCase() ? escape(first) : `[${first.toLowerCase()}${first.toUpperCase()}]`;
      return [head + escape(word.slice(1)), escape(word.toUpperCase())];
    })
    .join('|');
}

/**
 * Words that put a name right after them. Several languages: the app is
 * translated into 14, and court papers name parties the same way.
 */
const NAME_TITLES = [
  // Romanian
  'domnul', 'domnului', 'doamna', 'doamnei', 'dl.', 'dl', 'd-l', 'dna.', 'dna', 'd-na', 'd-nei', 'd-lui', 'numitul', 'numita', 'numitului', 'numitei',
  'subsemnatul', 'subsemnata', 'reclamantul', 'reclamanta', 'reclamantului', 'reclamantei', 'pârâtul', 'pârâta', 'pârâtului', 'pârâtei',
  'inculpatul', 'inculpata', 'inculpatului', 'inculpatei', 'martorul', 'martora', 'martorului', 'martorei', 'petentul', 'petenta',
  'intimatul', 'intimata', 'apelantul', 'apelanta', 'recurentul', 'recurenta', 'contestatorul', 'contestatoarea', 'debitorul', 'debitoarea',
  'creditorul', 'creditoarea', 'minorul', 'minora', 'minorului', 'minorei', 'suspectul', 'suspecta', 'condamnatul', 'condamnata',
  'persoana vătămată', 'partea civilă', 'victima', 'defunctul', 'defuncta', 'moștenitorul', 'moștenitoarea', 'lucrătorul', 'salariatul', 'salariata',
  'avocat', 'avocatul', 'avocata', 'av.', 'judecător', 'judecătorul', 'grefier', 'grefierul', 'procuror', 'procurorul', 'notar', 'notarul',
  'executor judecătoresc', 'expert', 'expertul', 'mediator', 'consilier juridic', 'cetățeanul', 'cetățeana', 'fiul', 'fiica', 'soțul', 'soția',
  'numele', 'nume și prenume', 'prenumele', 'semnătura', 'administrator', 'administratorul', 'administratoarea', 'director', 'directorul',
  'directoarea', 'reprezentant', 'reprezentantul', 'reprezentată de', 'reprezentat de', 'reprezentată prin', 'reprezentat prin', 'mandatar',
  'împuternicit', 'împuternicitul', 'asociat', 'asociatul', 'asociat unic', 'tutore', 'tutorele', 'curator', 'curatorul', 'mama', 'tatăl',
  // English
  'mr.', 'mr', 'mrs.', 'mrs', 'ms.', 'ms', 'miss', 'dr.', 'prof.', 'sir', 'madam', 'plaintiff', 'defendant', 'claimant', 'applicant',
  'appellant', 'respondent', 'petitioner', 'witness', 'accused', 'victim', 'deceased', 'employee', 'tenant', 'landlord', 'attorney', 'counsel',
  'judge', 'justice', 'clerk', 'notary', 'full name', 'name', 'signed', 'director', 'represented by', 'guardian',
  // German
  'herr', 'herrn', 'frau', 'kläger', 'klägerin', 'beklagte', 'beklagten', 'beklagter', 'zeuge', 'zeugin', 'angeklagte', 'angeklagter',
  'rechtsanwalt', 'rechtsanwältin', 'richter', 'richterin', 'notar', 'notarin',
  // French
  'm.', 'mme', 'mlle', 'monsieur', 'madame', 'maître', 'me', 'demandeur', 'demanderesse', 'défendeur', 'défenderesse', 'témoin', 'prévenu', 'prévenue',
  // Spanish, Italian, Portuguese
  'sr.', 'sra.', 'srta.', 'señor', 'señora', 'don', 'doña', 'demandante', 'demandado', 'demandada', 'testigo', 'acusado', 'acusada',
  'sig.', 'sig.ra', 'signor', 'signora', 'dott.', 'avv.', 'attore', 'convenuto', 'convenuta', 'testimone', 'imputato', 'imputata',
  'sra', 'autor', 'autora', 'réu', 'ré', 'testemunha', 'arguido', 'arguida',
  // Dutch
  'dhr.', 'mevr.', 'de heer', 'mevrouw', 'eiser', 'eiseres', 'gedaagde', 'getuige', 'verdachte',
  // Polish, Czech
  'pan', 'pani', 'pana', 'panią', 'powód', 'powódka', 'pozwany', 'pozwana', 'świadek', 'oskarżony', 'oskarżona',
  'paní', 'žalobce', 'žalobkyně', 'žalovaný', 'žalovaná', 'svědek', 'obžalovaný', 'obžalovaná',
  // Hungarian (the title follows the name there, so only the court roles)
  'felperes', 'alperes', 'tanú', 'vádlott',
  // Turkish
  'davacı', 'davalı', 'tanık', 'sanık', 'müşteki',
  // Bulgarian, Ukrainian
  'г-н', 'г-жа', 'господин', 'госпожа', 'ищец', 'ищецът', 'ответник', 'ответникът', 'свидетел', 'подсъдим', 'подсъдимият',
  'пан', 'пані', 'позивач', 'позивачка', 'відповідач', 'відповідачка', 'свідок', 'обвинувачений', 'обвинувачена',
];

/** A name word: Ion, O'Neill, Müller-Lüdenscheidt, POPESCU, or an initial (I.). */
const NAME_WORD = `(?:${UP}[${L}'’]*(?:-${UP}[${L}'’]*)*${B1}|${UP}\\.)`;
const NAME_AFTER_TITLE = new RegExp(`${B0}(?:(?:${anyCase(NAME_TITLES)})(?:\\s*:)?[ \\t]+)+(${NAME_WORD}(?:[ \\t]+${NAME_WORD}){0,3})`, 'gu');

/** Capitalized words that follow a title but are not names. */
const NOT_NAMES = new Set(
  [
    'și', 'în', 'din', 'de', 'la', 'cu', 'pe', 'prin', 'pentru', 'care', 'a', 'al', 'ale', 'sau', 'nu', 'este', 'sunt', 'domiciliat', 'domiciliată',
    'the', 'of', 'and', 'or', 'in', 'on', 'at', 'to', 'for', 'is', 'was', 'und', 'der', 'die', 'das', 'et', 'le', 'la', 'les', 'du', 'des', 'y', 'el',
    'los', 'las', 'e', 'il', 'lo', 'gli', 'i', 'o', 'w', 'z', 'na', 'v', 've', 'ile', 'és', 'en', 'het', 'van', 'и', 'в', 'на', 'з', 'та',
    'sc', 's.c.', 'srl', 'sa', 'pfa', 'societatea', 'compania', 'firma', 'asociația', 'fundația', 'primăria', 'consiliul', 'statul', 'ministerul',
    'tribunalul', 'judecătoria', 'curtea', 'parchetul', 'instanța', 'instanței', 'ltd', 'gmbh', 'inc', 'company', 'state', 'court',
    'cnp', 'ci', 'tel', 'telefon', 'email', 'e-mail', 'nr', 'nr.', 'seria', 'avocat', 'judecător', 'grefier', 'procuror', 'domnul', 'doamna',
  ].map((word) => word.toLowerCase()),
);

/** Lower-case titles, to tell a role ("Martorul") the model took for a name. */
const TITLE_WORDS = new Set(NAME_TITLES.map((title) => title.toLowerCase().replace(/\.$/, '')));

const STREET_BEFORE = [
  // Romanian
  'str.', 'strada', 'străzii', 'bd.', 'b-dul', 'bdul.', 'bdul', 'bulevardul', 'calea', 'cal.', 'șos.', 'sos.', 'șoseaua', 'soseaua', 'aleea', 'al.',
  'piața', 'p-ța', 'splaiul', 'spl.', 'intrarea', 'intr.', 'drumul', 'prelungirea', 'fundătura', 'ulița',
  // French, Spanish, Italian, Portuguese
  'rue', 'avenue', 'boulevard', 'chemin', 'allée', 'impasse', 'quai', 'calle', 'c/', 'avenida', 'avda.', 'av.', 'paseo', 'plaza', 'camino',
  'via', 'viale', 'piazza', 'p.zza', 'corso', 'vicolo', 'largo', 'rua', 'travessa', 'praça', 'estrada', 'alameda',
  // Polish, Czech, Bulgarian, Ukrainian
  'ul.', 'ulica', 'aleja', 'al.', 'pl.', 'plac', 'os.', 'osiedle', 'nám.', 'náměstí', 'třída',
  'ул.', 'улица', 'бул.', 'булевард', 'ж.к.', 'кв.', 'вул.', 'вулиця', 'просп.', 'проспект', 'пров.', 'провулок', 'пл.', 'площа',
];
const STREET_AFTER = [
  // English (the number comes first: 221B Baker Street)
  'street', 'st.', 'road', 'rd.', 'avenue', 'ave.', 'lane', 'ln.', 'drive', 'boulevard', 'blvd.', 'court', 'ct.', 'place', 'square', 'way', 'close',
  'crescent', 'terrace', 'gardens', 'row',
  // Hungarian, Turkish
  'utca', 'u.', 'út', 'útja', 'tér', 'körút', 'krt.', 'köz', 'cadde', 'caddesi', 'cad.', 'sokak', 'sokağı', 'sk.', 'sok.', 'mahalle', 'mahallesi', 'mah.',
  'bulvar', 'bulvarı', 'blv.',
];
/** German and Dutch glue the street type to the name: Hauptstraße 5, Kalverstraat 12. */
const STREET_SUFFIX = '(?:straße|strasse|str\\.|weg|platz|allee|gasse|ring|damm|ufer|straat|laan|plein|gracht|kade|singel|dijk)';
/** What follows a street: number, block, staircase, floor, flat, sector, postcode... */
const ADDRESS_PART = [
  'nr.', 'nr', 'număr', 'numărul', 'no.', 'no', 'n°', 'nº', 'bl.', 'bl', 'bloc', 'blocul', 'sc.', 'sc', 'scara', 'et.', 'et', 'etaj', 'etajul',
  'ap.', 'ap', 'apart.', 'apartament', 'apartamentul', 'cam.', 'camera', 'sector', 'sectorul', 'cod poștal', 'apt.', 'apt', 'flat', 'suite',
  'unit', 'floor', 'piso', 'puerta', 'pta.', 'esc.', 'escalera', 'interno', 'int.', 'scala', 'piano', 'm.', 'lok.', 'lokal', 'mieszk.', 'kat',
  'daire', 'd.', 'no:', 'вх.', 'ет.', 'ап.', 'бл.', 'кв.', 'буд.', 'корп.',
];
const PART_VALUE = `(?:\\d+[\\p{L}]?(?:[/-]\\d+[\\p{L}]?)?|${UP}\\d*${B1})`;
const STREET_NAME = `(?:[${UP}\\d][${L}\\d'’.-]*|de|del|della|di|da|do|dos|das|la|le|les|du|des|lui)`;
const ADDRESS_TAIL = `(?:[ \\t]*,?[ \\t]*(?:${anyCase(ADDRESS_PART)})[ \\t]*:?[ \\t]*${PART_VALUE})*`;
const ADDRESS_PATTERNS = [
  new RegExp(`${B0}(?:${anyCase(STREET_BEFORE)})[ \\t]*${STREET_NAME}(?:[ \\t]+${STREET_NAME}){0,4}(?:[ \\t]*,?[ \\t]*(?:${anyCase(['nr.', 'nr', 'no.', 'n°', 'nº', 'număr'])})?[ \\t]*\\d+[\\p{L}]?(?:[/-]\\d+)?)?${ADDRESS_TAIL}`, 'gu'),
  new RegExp(`${B0}\\d+[\\p{L}]?,?[ \\t]+(?:${STREET_NAME}[ \\t]+){1,4}(?:${anyCase(STREET_AFTER)})(?![\\p{L}])${ADDRESS_TAIL}`, 'gu'),
  new RegExp(`${B0}(?:${STREET_NAME}[ \\t]+){0,3}${STREET_NAME}(?:${anyCase(STREET_AFTER)})?(?:[ \\t]+(?:${anyCase(STREET_AFTER)}))[ \\t]*,?[ \\t]*(?:no:?|nr\\.?|№)?[ \\t]*\\d+[\\p{L}]?${ADDRESS_TAIL}`, 'gu'),
  new RegExp(`${B0}${UP}[${L}-]*${STREET_SUFFIX}[ \\t]+\\d+[\\p{L}]?${ADDRESS_TAIL}`, 'gu'),
];

/**
 * "domiciliat în ..." and its kin: everything up to the next clause is the
 * address, street or not ("sat Vadu, comuna Bran, județul Brașov").
 */
const DOMICILE = new RegExp(
  `${B0}(?:${anyCase([
    'domiciliat în', 'domiciliată în', 'domiciliat in', 'domiciliata in', 'cu domiciliul în', 'cu domiciliul in', 'cu domiciliul procesual ales în',
    'cu reședința în', 'cu resedinta in', 'locuiește în', 'locuind în', 'domiciliul:', 'adresa:', 'adresă:', 'cu sediul în', 'cu sediul procesual ales în',
    'residing at', 'resident at', 'living at', 'address:', 'home address:', 'wohnhaft in', 'wohnhaft', 'anschrift:', 'wohnort:',
    'domicilié à', 'domiciliée à', 'demeurant à', 'demeurant', 'adresse :', 'adresse:', 'domiciliado en', 'domiciliada en', 'con domicilio en', 'domicilio:',
    'residente a', 'residente in', 'domiciliato a', 'domiciliata a', 'residente em', 'morador em', 'morada:', 'zamieszkały w', 'zamieszkała w', 'zamieszkały:',
    'adres:', 'bytem', 'bydliště:', 'trvale bytem', 'lakcím:', 'lakóhely:', 'ikamet adresi:', 'adresi:', 'wonende te', 'woonachtig te', 'adres:',
    'адрес:', 'с адрес', 'живущ в', 'проживає за адресою', 'адреса:',
  ])})[ \\t]*`,
  'gu',
);
const DOMICILE_END = new RegExp(
  `[;\\n]|,?\\s*(?:${anyCase(['cnp', 'c.n.p.', 'identificat', 'identificată', 'posesor', 'posesoare', 'având', 'născut', 'născută', 'în calitate', 'reprezentat', 'reprezentată', 'prin', 'tel', 'telefon', 'e-mail', 'email', 'cod fiscal', 'cui', 'înregistrat', 'înmatriculat', 'born', 'phone', 'geboren', 'né', 'née', 'nacido', 'nato', 'nata', 'urodzony', 'narozen', 'pesel', 'dni', 'nif', 'tel.', 'dob', 'ssn', 'id', 'phone', 'mobile', 'mobil'])})${B1}|(?<=[\\p{L}]{4,}|\\d)\\.\\s+(?=${UP}[\\p{Ll}]{2,}\\s)`,
  'u',
);

/** Labels that put a personal number right after them, whatever its format. */
const ID_LABELS = [
  'cnp', 'c.n.p.', 'cod numeric personal', 'codul numeric personal', 'personal identification number', 'personal id number', 'national id', 'national insurance number',
  'social security number', 'ssn', 'sozialversicherungsnummer', 'steuer-id', 'steuerliche identifikationsnummer', 'identifikationsnummer',
  'numéro de sécurité sociale', 'n° de sécurité sociale', 'nir', 'dni', 'nie', 'nif', 'número de identificación', 'codice fiscale', 'c.f.',
  'número de contribuinte', 'contribuinte', 'cartão de cidadão', 'pesel', 'egn', 'егн', 'ein', 'tc kimlik no', 't.c. kimlik no', 'kimlik no', 'tckn',
  'rodné číslo', 'r.č.', 'bsn', 'burgerservicenummer', 'személyi szám', 'adóazonosító jel', 'taj szám', 'рнокпп', 'іпн', 'ідентифікаційний код',
  'personal number', 'id number', 'id no.', 'cod personal',
];
const ID_AFTER_LABEL = new RegExp(`${B0}(?:${anyCase(ID_LABELS)})[ \\t]*(?:nr\\.?|no\\.?|n°|nº|№|:|-)?[ \\t]*:?[ \\t]*([A-Z0-9](?:[A-Z0-9]|[ ./-](?=[A-Z0-9])){5,19})${B1}`, 'gu');

const ID_DOCUMENTS = [
  'ci', 'c.i.', 'bi', 'b.i.', 'carte de identitate', 'cartea de identitate', 'cărții de identitate', 'act de identitate', 'actul de identitate',
  'buletin', 'buletinul', 'pașaport', 'pașaportul', 'pasaport', 'permis de conducere', 'permisul de conducere', 'carte de rezidență',
  'passport', 'passport no.', 'id card', 'identity card', "driver's license", 'driving licence', 'personalausweis', 'reisepass', 'führerschein',
  "carte d'identité", 'passeport', 'permis de conduire', 'documento de identidad', 'pasaporte', "carta d'identità", 'passaporto', 'patente',
  'cartão de cidadão', 'passaporte', 'paspoort', 'identiteitskaart', 'rijbewijs', 'dowód osobisty', 'dowodu osobistego', 'paszport', 'prawo jazdy',
  'občanský průkaz', 'op', 'cestovní pas', 'személyi igazolvány', 'útlevél', 'kimlik kartı', 'nüfus cüzdanı', 'pasaport', 'ehliyet',
  'лична карта', 'лична карта №', 'паспорт', 'посвідчення', 'id-картка',
];
const ID_DOCUMENT = new RegExp(
  `${B0}(?:${anyCase(ID_DOCUMENTS)})[ \\t]*(?:,|:|nr\\.?|no\\.?|n°|nº|№|seria|series|serie|série|ser\\.)?[ \\t]*(?:seria|series|serie|série|ser\\.)?[ \\t]*:?[ \\t]*` +
    `(([A-Z]{1,3}[ \\t]*,?[ \\t]*(?:(?:nr\\.?|no\\.?|n°|nº|număr(?:ul)?|number|č\\.|№)[ \\t]*:?[ \\t]*)?\\d{5,9})|(?:[A-Z]{0,3}\\d{5,9}[A-Z]?)|(?:[A-Z]{1,2}\\d[A-Z\\d]{4,8}))${B1}`,
  'gu',
);

const BIRTH_LABELS = [
  'născut la data de', 'născută la data de', 'născut la', 'născută la', 'născut în data de', 'născută în data de', 'născut pe', 'născută pe', 'data nașterii',
  'data naşterii', 'data nasterii', 'n. la', 'born on', 'born', 'date of birth', 'd.o.b.', 'dob', 'geboren am', 'geboren', 'geburtsdatum', 'né le', 'née le',
  'date de naissance', 'nacido el', 'nacida el', 'fecha de nacimiento', 'nato il', 'nata il', 'data di nascita', 'nascido em', 'nascida em', 'data de nascimento',
  'urodzony dnia', 'urodzona dnia', 'urodzony', 'urodzona', 'data urodzenia', 'narozen dne', 'narozena dne', 'narozen', 'narozena', 'datum narození',
  'született', 'születési idő', 'születési dátum', 'doğum tarihi', 'geboren op', 'geboortedatum', 'роден на', 'родена на', 'дата на раждане', 'народився',
  'народилася', 'дата народження',
];
const MONTH_WORD = `${UP}?[\\p{Ll}]{2,}\\.?`;
const DATE = `(?:\\d{1,2}[./-]\\d{1,2}[./-](?:\\d{4}|\\d{2})|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\.?[ \\t]+${MONTH_WORD}[ \\t]+\\d{4}|${MONTH_WORD}[ \\t]+\\d{1,2},?[ \\t]+\\d{4})`;
const BIRTH_DATE = new RegExp(`${B0}(?:${anyCase(BIRTH_LABELS)})[ \\t]*:?[ \\t]*(?:(?:the|le|el|il|em|dnia|dne|на|am|op|on)[ \\t]+)?(${DATE})${B1}`, 'gu');

const RO_COUNTIES = 'AB|AG|AR|BC|BH|BN|BR|BT|BV|BZ|CJ|CL|CS|CT|CV|DB|DJ|GJ|GL|GR|HD|HR|IF|IL|IS|MH|MM|MS|NT|OT|PH|SB|SJ|SM|SV|TL|TM|TR|VL|VN|VS';
const PLATE_RO = new RegExp(`${B0}(?:B[ \\t-]?\\d{2,3}|(?:${RO_COUNTIES})[ \\t-]?\\d{2})[ \\t-]?[A-Z]{3}${B1}`, 'g');
const PLATE_LABELS = [
  'număr de înmatriculare', 'numărul de înmatriculare', 'nr. de înmatriculare', 'nr. înmatriculare', 'înmatriculat sub nr.', 'înmatriculată sub nr.',
  'licence plate', 'license plate', 'registration number', 'reg. no.', 'kennzeichen', 'amtliches kennzeichen', 'immatriculation', 'immatriculé',
  'matrícula', 'targa', 'targato', 'matrícula n.º', 'numer rejestracyjny', 'nr rej.', 'spz', 'rz', 'rendszám', 'kenteken', 'plaka', 'регистрационен номер',
  'реєстраційний номер', 'номерний знак',
];
const PLATE_AFTER_LABEL = new RegExp(`${B0}(?:${anyCase(PLATE_LABELS)})[ \\t]*:?[ \\t]*([A-ZÄÖÜА-Я0-9]{1,4}(?:[ \\t-]?[A-ZÄÖÜА-Я0-9]{1,4}){1,3})${B1}`, 'gu');

const COMPANY_FORMS = `(?:S\\.?R\\.?L\\.?|S\\.A\\.|SA|S\\.C\\.S\\.|S\\.N\\.C\\.|PFA|P\\.F\\.A\\.|I\\.I\\.|GmbH|AG|KG|e\\.V\\.|Ltd\\.?|LLC|LLP|Inc\\.?|PLC|Corp\\.?|SAS|SARL|S\\.p\\.A\\.|S\\.r\\.l\\.|S\\.L\\.|Lda\\.?|Sp\\. z o\\.o\\.|sp\\. z o\\.o\\.|S\\.A\\.S\\.|s\\.r\\.o\\.|a\\.s\\.|Kft\\.?|Zrt\\.?|Nyrt\\.?|Bt\\.|B\\.V\\.|N\\.V\\.|A\\.Ş\\.|Ltd\\. Şti\\.|ООД|ЕООД|АД|ЕАД|ТОВ|ПрАТ)`;
const COMPANY = new RegExp(`${B0}(?:S\\.?C\\.?[ \\t]+)?[${UP}\\d][${L}\\d&'’.-]*(?:[ \\t]+[${UP}\\d&][${L}\\d&'’.-]*){0,4}[ \\t]*,?[ \\t]+${COMPANY_FORMS}(?![\\p{L}])`, 'gu');
const COMPANY_IDS = new RegExp(
  `${B0}(?:${anyCase(['cui', 'c.u.i.', 'cif', 'c.i.f.', 'cod fiscal', 'cod unic de înregistrare', 'cod de înregistrare fiscală', 'vat', 'vat no.', 'vat number', 'ust-idnr.', 'ust-id', 'n° tva', 'tva', 'nip', 'ičo', 'dič', 'p.iva', 'partita iva', 'cif/cui', 'eik', 'еик', 'єдрпоу', 'vergi no', 'adószám', 'kvk', 'regon', 'krs'])})[ \\t]*(?:nr\\.?|no\\.?|:)?[ \\t]*:?[ \\t]*((?:[A-Z]{2}[ \\t]?)?\\d[\\d .]{1,13}\\d)${B1}|${B0}[JFC]\\d{1,2}/\\d{1,8}/\\d{4}${B1}`,
  'gu',
);

/** Each simple rule: a global regex, the type it finds, an optional check and capture group. */
const RULES = [
  { type: 'email', regex: /(?<![\p{L}\d._%+-])[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}/gu },
  { type: 'bank', regex: /(?<![\p{L}\d])[A-Z]{2}\d{2}(?:[ ]?[A-Z\d]{4}){2,7}(?:[ ]?[A-Z\d]{1,4})?(?![\p{L}\d])/gu, check: iban },
  { type: 'bank', regex: /(?<![\d-])\d(?:[ -]?\d){12,18}(?![\d-])/g, check: (t) => luhn(digitsOf(t)) && !/^(\d)\1+$/.test(digitsOf(t)) },
  { type: 'idNumber', regex: /(?<!\d)[1-9]\d{12}(?!\d)/g, check: cnp },
  { type: 'idNumber', regex: /(?<!\d)\d{10}(?!\d)/g, check: (t) => egn(t) },
  { type: 'idNumber', regex: /(?<!\d)\d{11}(?!\d)/g, check: (t) => pesel(t) || tckn(t) },
  { type: 'idNumber', regex: /(?<![\d/])\d{6}\/\d{3,4}(?![\d/])/g, check: rodneCislo },
  { type: 'idNumber', regex: /(?<![\p{L}\d])(?:\d{8}|[XYZ]\d{7})[- ]?[A-Z](?![\p{L}\d])/gu, check: dniNie },
  { type: 'idNumber', regex: /(?<![\p{L}\d])[A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z](?![\p{L}\d])/gu },
  { type: 'idNumber', regex: /(?<![\p{L}\d])[12][ ]?\d{2}[ ]?\d{2}[ ]?(?:\d{2}|2A|2B)[ ]?\d{3}[ ]?\d{3}[ ]?\d{2}(?![\p{L}\d])/gu, check: nir },
  { type: 'idNumber', regex: /(?<![\d-])\d{3}-\d{2}-\d{4}(?![\d-])/g, check: ssn },
  { type: 'idNumber', regex: /(?<![\p{L}\d])[A-CEGHJ-PR-TW-Z]{2}[ ]?\d{2}[ ]?\d{2}[ ]?\d{2}[ ]?[A-D](?![\p{L}\d])/gu },
  { type: 'idNumber', regex: ID_AFTER_LABEL, group: 1, check: (t) => /\d{4}/.test(t.replace(/\D/g, '')) },
  { type: 'idNumber', regex: ID_DOCUMENT, group: 1 },
  {
    type: 'phone',
    regex: /(?<![\p{L}\d+])(?:\+|00)[1-9][\d \t()./-]{7,17}\d(?![\d])|(?<![\p{L}\d.,/-])0[1-9][\d \t()./-]{7,13}\d(?![\d.,/-]?\d)/gu,
    check: (t) => {
      const count = digitsOf(t).length;
      if (/^(?:\+|00)/.test(t)) return count >= 10 && count <= 15;
      // A date (01.02.2023) or a time range is not a phone number.
      return count >= 9 && count <= 11 && !/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(t.trim());
    },
  },
  { type: 'ip', regex: /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.]\d)/g },
  { type: 'ip', regex: /(?<![\p{L}\d:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\p{L}\d:])/giu },
  { type: 'birthDate', regex: BIRTH_DATE, group: 1 },
  { type: 'plate', regex: PLATE_RO },
  { type: 'plate', regex: PLATE_AFTER_LABEL, group: 1, check: (t) => /\d/.test(t) && /\p{L}/u.test(t) },
  { type: 'organization', regex: COMPANY },
  { type: 'organization', regex: COMPANY_IDS },
  ...ADDRESS_PATTERNS.map((regex) => ({ type: 'address', regex })),
];

// --- Finding ------------------------------------------------------------------------

/**
 * Folds one character for comparing: lower case, no diacritics, cedilla and
 * comma-below letters the same. Keeps the text's length, so offsets in the
 * folded copy are offsets in the original.
 */
function foldChar(char) {
  const base = char.normalize('NFD')[0].toLowerCase();
  return base.length === 1 ? base : char;
}
export const fold = (text) => {
  let out = '';
  for (const char of text) out += char.length === 1 ? foldChar(char) : char;
  return out;
};

/** Drops punctuation caught at the edges; a final dot stays after an initial or abbreviation (I., S.R.L.). */
function trimSpan(text, start, end) {
  for (;;) {
    while (end > start && /[\s,;:'’"(-]/.test(text[end - 1])) end--;
    if (end > start && text[end - 1] === '.' && !/(?:^|[\s.])\p{L}\.$/u.test(text.slice(start, end))) end--;
    else break;
  }
  while (start < end && /[\s,;:.'’")-]/.test(text[start])) start++;
  return [start, end];
}

function pushSpan(spans, text, start, end, type, source = 'rule') {
  [start, end] = trimSpan(text, start, end);
  if (end - start < 2) return;
  spans.push({ start, end, type, text: text.slice(start, end), source });
}

/** The span of a regex match, or of one of its capture groups. */
function matchRange(match, group) {
  if (!group) return [match.index, match.index + match[0].length];
  const value = match[group];
  if (value === undefined) return null;
  // `d` flag indices would do it, but not every engine supports them; the group is the match's tail.
  const offset = match[0].lastIndexOf(value);
  return [match.index + offset, match.index + offset + value.length];
}

function findNamesAfterTitles(text, spans) {
  for (const match of text.matchAll(NAME_AFTER_TITLE)) {
    const words = match[1].split(/[ \t]+/);
    // Stop at the first word that is not a name ("domnul Ion Popescu, în calitate de" is fine; "Mr. And" is not).
    const kept = [];
    for (const word of words) {
      if (NOT_NAMES.has(word.toLowerCase()) || NOT_NAMES.has(word.toLowerCase().replace(/\.$/, ''))) break;
      kept.push(word);
    }
    // Initials alone (I. M.) or a single short word say too little.
    if (!kept.some((word) => word.replace(/\./g, '').length >= 3)) continue;
    const start = match.index + match[0].length - match[1].length;
    let end = start;
    for (const word of kept) end = text.indexOf(word, end) + word.length;
    pushSpan(spans, text, start, end, 'person');
  }
}

/** Words that may follow a comma inside an address: "..., județul Cluj", "..., sector 3". */
const ADDRESS_WORDS = new Set(
  [
    'județul', 'judetul', 'jud.', 'comuna', 'com.', 'sat', 'satul', 'oraș', 'orașul', 'oras', 'municipiul', 'mun.', 'localitatea', 'loc.', 'sector', 'sectorul',
    'cod', 'cod poștal', 'nr.', 'bl.', 'sc.', 'et.', 'ap.', 'str.', 'strada', 'bd.', 'calea', 'aleea', 'county', 'district', 'apt.', 'flat', 'suite', 'unit',
    'floor', 'kreis', 'bezirk', 'département', 'provincia', 'prov.', 'piso', 'puerta', 'województwo', 'woj.', 'gmina', 'powiat', 'okres', 'megye', 'il', 'ilçe',
    'mah.', 'cad.', 'sk.', 'обл.', 'област', 'район', 'с.', 'гр.', 'м.', 'вул.', 'ул.',
  ].map((word) => word.toLowerCase()),
);

/**
 * "domiciliat în ..." and its kin: up to the next clause, or the next number
 * or name another rule found ("..., Brașov, a declarat că" stops at "a").
 */
function findDomiciles(text, spans) {
  const others = spans.filter((span) => span.type !== 'address').map((span) => span.start).sort((a, b) => a - b);
  for (const match of text.matchAll(DOMICILE)) {
    const start = match.index + match[0].length;
    const rest = text.slice(start, start + 220);
    const stop = rest.search(DOMICILE_END);
    let end = start + (stop === -1 ? Math.min(rest.length, 160) : stop);
    const next = others.find((at) => at >= start);
    if (next !== undefined && next < end) end = next;
    // A comma followed by an ordinary lower-case word ends the address.
    const comma = /,\s*(\p{Ll}[\p{L}.]*)/gu;
    comma.lastIndex = start;
    for (let found = comma.exec(text); found && found.index < end; found = comma.exec(text)) {
      if (!ADDRESS_WORDS.has(found[1].toLowerCase()) && !ADDRESS_WORDS.has(`${found[1]} ${text.slice(found.index + found[0].length).match(/^\s*(\S+)/)?.[1] ?? ''}`.toLowerCase())) {
        end = found.index;
        break;
      }
    }
    // Something that reads like a place, not "domiciliat în fapt la mama sa".
    if (!new RegExp(`${UP}|\\d`, 'u').test(text.slice(start, end))) continue;
    pushSpan(spans, text, start, end, 'address');
  }
}

/** Rule-based finds, before overlaps are resolved. */
export function findByRules(text) {
  const spans = [];
  for (const rule of RULES) {
    rule.regex.lastIndex = 0;
    for (const match of text.matchAll(rule.regex)) {
      const range = matchRange(match, rule.group);
      if (!range) continue;
      const value = text.slice(range[0], range[1]);
      if (rule.check && !rule.check(value)) continue;
      pushSpan(spans, text, range[0], range[1], rule.type);
    }
  }
  findNamesAfterTitles(text, spans);
  findDomiciles(text, spans);
  return spans;
}

const STREET_HINT = new RegExp(`(?:^|[\\s,])(?:${anyCase([...STREET_BEFORE, ...STREET_AFTER, ...ADDRESS_PART.filter((p) => p.length > 2)])})(?:\\s|$|\\d)|${STREET_SUFFIX}`, 'u');

/**
 * Entities from the NER model ({ start, end, label: 'PER' | 'ORG' | 'LOC' }),
 * widened to whole words (the model works on word pieces) and typed.
 */
export function fromModel(text, entities) {
  const spans = [];
  for (const entity of entities) {
    let { start, end } = entity;
    while (start > 0 && /[\p{L}\d'’]/u.test(text[start - 1])) start--;
    while (end < text.length && /[\p{L}\d]/u.test(text[end])) end++;
    const value = text.slice(start, end);
    let type;
    if (entity.label === 'PER') {
      // Names have letters and no digits; "Dl." or a lone initial alone is noise.
      const word = value.toLowerCase().replace(/\.$/, '');
      if (/\d/.test(value) || value.replace(/[^\p{L}]/gu, '').length < 2 || NOT_NAMES.has(word) || TITLE_WORDS.has(word)) continue;
      // A single word needs more certainty than a full name.
      if (!/\s/.test(value) && (entity.score ?? 1) < 0.9) continue;
      type = 'person';
    } else if (entity.label === 'ORG') type = 'organization';
    else if (entity.label === 'LOC') type = /\d/.test(value) || STREET_HINT.test(value) ? 'address' : 'location';
    else continue;
    pushSpan(spans, text, start, end, type, 'ai');
  }
  return spans;
}

// --- Merging, spreading and grouping -----------------------------------------------------

/** Overlapping finds become one span, named after the highest-priority type among them. */
export function mergeSpans(spans) {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  for (const span of sorted) {
    const last = out.at(-1);
    if (last && span.start < last.end) {
      if (span.end > last.end) last.end = span.end;
      if (PRIORITY[span.type] > PRIORITY[last.type]) last.type = span.type;
      if (span.source === 'custom') last.source = 'custom';
      continue;
    }
    out.push({ ...span });
  }
  return out;
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Name words worth looking for alone: "Popescu" yes; "Ion" yes; "de", "I." no. */
const nameParts = (name) =>
  name
    .split(/[\s]+/)
    .flatMap((word) => [word, ...(word.includes('-') ? word.split('-') : [])])
    .map((word) => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))
    .filter((word) => word.length >= 3 && !NOT_NAMES.has(word.toLowerCase()));

/** Romanian case endings on names: lui Popescului, Mariei, Ionelei. */
const NAME_ENDING = '(?:ului|lui|ul|ei|ii|lor)?';

/**
 * Looks for every name, company and custom term again across the text:
 * whole words, any case, with or without diacritics. A name part only counts
 * when it is capitalized there, so "Ion" the name is caught, "ion" the word is not.
 */
export function spread(text, spans) {
  const folded = fold(text);
  const out = [...spans];
  const seen = new Set();
  for (const span of spans) {
    if (!['person', 'organization', 'custom'].includes(span.type)) continue;
    const values = span.type === 'person' ? [span.text, ...nameParts(span.text)] : [span.text];
    for (const value of values) {
      const key = `${span.type}:${fold(value)}`;
      if (seen.has(key) || value.length < 2) continue;
      seen.add(key);
      const isPart = value !== span.text;
      const body = escapeRegExp(fold(value)).replace(/\s+/g, '\\s+');
      const regex = new RegExp(`${B0}${body}${span.type === 'person' ? NAME_ENDING : ''}${B1}`, 'gu');
      for (const match of folded.matchAll(regex)) {
        const start = match.index;
        const end = start + match[0].length;
        if (span.type !== 'custom' && !/\p{Lu}/u.test(text[start])) continue;
        out.push({ start, end, type: span.type, text: text.slice(start, end), source: isPart ? 'spread' : span.source });
      }
    }
  }
  return out;
}

const valueKey = (type, value) => `${type}:${fold(value).replace(/[^\p{L}\d@.]/gu, '')}`;

/**
 * Gives every span a `key` shared by all mentions of the same thing. Names
 * are grouped by their words: "Popescu", "Ion Popescu" and "POPESCU ION-MARIAN"
 * are one person when one's words are all in another's.
 */
export function assignKeys(spans) {
  const people = []; // { key, words: Set }
  const wordsOf = (value) => new Set(nameParts(value).map(fold));
  // "popescului" is "popescu" in the genitive.
  const sameWord = (word, known) => word === known || (word.startsWith(known) && /^(?:ului|lui|ul|ei|ii|lor)$/.test(word.slice(known.length)));
  const persons = spans.filter((span) => span.type === 'person');
  // Longest names first, so a lone surname joins the full name and not the other way round.
  for (const span of [...persons].sort((a, b) => wordsOf(b.text).size - wordsOf(a.text).size)) {
    const words = wordsOf(span.text);
    if (!words.size) {
      span.key = valueKey('person', span.text);
      continue;
    }
    const match = people.find((person) => [...words].every((word) => [...person.words].some((known) => sameWord(word, known))));
    if (match) span.key = match.key;
    else {
      span.key = `person:${people.length}`;
      people.push({ key: span.key, words });
    }
  }
  for (const span of spans) if (span.type !== 'person') span.key = valueKey(span.type, span.text);
  return spans;
}

/**
 * Everything to hide in a text.
 *
 * @param {string} text
 * @param {object} [options]
 * @param {Array} [options.modelEntities]  From the NER model, if it ran.
 * @param {string[]} [options.terms]       Always hide these.
 * @returns {Array<{ start, end, type, text, key, source }>}
 */
export function detect(text, { modelEntities = [], terms = [] } = {}) {
  const found = mergeSpans([...findByRules(text), ...fromModel(text, modelEntities)]);
  const seeds = terms.filter((term) => term.trim().length >= 2).map((term) => ({ start: 0, end: 0, type: 'custom', text: term.trim(), source: 'custom' }));
  const all = spread(text, [...found, ...seeds]).filter((span) => span.end > span.start);
  return assignKeys(mergeSpans(all).map((span) => ({ ...span, text: text.slice(span.start, span.end) })));
}

/**
 * One row per distinct thing found, in order of first appearance, with the
 * number each type's things get ("Person 1", "Person 2").
 */
export function groupSpans(spans) {
  const groups = new Map();
  const perType = {};
  for (const span of spans) {
    let group = groups.get(span.key);
    if (!group) {
      perType[span.type] = (perType[span.type] ?? 0) + 1;
      group = { key: span.key, type: span.type, text: span.text, count: 0, n: perType[span.type], variants: new Set() };
      groups.set(span.key, group);
    }
    group.count++;
    group.variants.add(span.text);
    // Show the fullest form: "Ion Popescu" rather than "Popescu".
    if (span.text.length > group.text.length && span.type === 'person') group.text = span.text;
  }
  return [...groups.values()];
}

/** P.I.M. for Popescu Ion-Marian. */
export const initials = (name) =>
  name
    .split(/[\s-]+/)
    .map((word) => word.match(/\p{L}/u)?.[0]?.toUpperCase())
    .filter(Boolean)
    .map((letter) => `${letter}.`)
    .join('');

/**
 * What each mention turns into.
 *
 * @param {'label' | 'initials' | 'mask'} style
 * @param {Record<string, string>} labels  Type -> word, e.g. { person: 'Persoana' }.
 * @returns {(span) => string}
 */
export function replacer(groups, style, labels) {
  const byKey = new Map(groups.map((group) => [group.key, group]));
  return (span) => {
    const group = byKey.get(span.key);
    if (style === 'mask') return '█'.repeat(Math.max(3, Math.min(span.text.length, 24)));
    if (style === 'initials' && span.type === 'person') return initials(group?.text ?? span.text);
    return `[${labels[span.type] ?? span.type} ${group?.n ?? ''}]`.replace(' ]', ']');
  };
}

/** The text with the spans replaced; spans must be sorted and not overlap. */
export function applyToText(text, spans, replace) {
  let out = '';
  let at = 0;
  for (const span of spans) {
    out += text.slice(at, span.start) + replace(span);
    at = span.end;
  }
  return out + text.slice(at);
}
