/**
 * Which models translate between which languages, and a light language
 * guesser. Models are Helsinki-NLP's OPUS-MT (CC-BY-4.0, ONNX by Xenova,
 * ~113 MB each in 8-bit) where one exists for the pair or for both halves of a
 * trip through English; M2M100 (Meta, MIT, ~630 MB) covers the rest.
 */
export const LANGUAGES = ['en', 'ro', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'hu', 'cs', 'bg', 'uk', 'tr', 'ru'];

const OPUS = 'Xenova/opus-mt-';
export const M2M = 'Xenova/m2m100_418M';

/** Pairs with their own model (from the Xenova OPUS-MT conversions). */
const DIRECT = new Set(['de-es', 'de-fr', 'es-de', 'es-fr', 'es-it', 'es-ru', 'fr-de', 'fr-es', 'fr-ro', 'fr-ru', 'it-es', 'it-fr', 'nl-fr', 'ro-fr', 'ru-es', 'ru-fr', 'ru-uk', 'uk-ru']);
/**
 * Into English: language -> model. Romanian and Portuguese have only the
 * shared Romance-languages model, which garbles short and legal sentences, so
 * text in them goes through M2M100 instead.
 */
const TO_EN = { de: 'de-en', fr: 'fr-en', es: 'es-en', it: 'it-en', nl: 'nl-en', pl: 'pl-en', hu: 'hu-en', cs: 'cs-en', uk: 'uk-en', tr: 'tr-en', ru: 'ru-en' };
/**
 * Phones cannot hold M2M100 (~2.6 GB in use, the tab is closed), so there
 * Romanian and Portuguese go into English with the shared Romance model.
 */
const TO_EN_PHONE = { ...TO_EN, ro: 'ROMANCE-en', pt: 'ROMANCE-en' };
/** Out of English: language -> [model, target token the model needs first]. */
const FROM_EN = { de: ['en-de'], fr: ['en-fr'], es: ['en-es'], it: ['en-it'], nl: ['en-nl'], hu: ['en-hu'], cs: ['en-cs'], uk: ['en-uk'], ru: ['en-ru'], ro: ['en-ro'], pt: ['en-ROMANCE', '>>pt<<'] };

/** Approximate download per model, MB. */
export const SIZES = { opus: 113, m2m: 632 };

/**
 * The steps from `source` to `target`: [{ model, prefix?, src?, tgt? }].
 * One OPUS model, two through English, or M2M100 for pairs OPUS lacks;
 * null on a `lowMemory` device when only M2M100 would do.
 */
export function route(source, target, { lowMemory = false } = {}) {
  if (source === target) return [];
  if (DIRECT.has(`${source}-${target}`) && source !== 'ro') return [{ model: `${OPUS}${source}-${target}` }];
  const into = source === 'en' ? null : (lowMemory ? TO_EN_PHONE : TO_EN)[source];
  const out = target === 'en' ? null : FROM_EN[target];
  const intoOk = source === 'en' || into;
  const outOk = target === 'en' || out;
  if (intoOk && outOk) {
    const steps = [];
    if (into) steps.push({ model: `${OPUS}${into}` });
    if (out) steps.push({ model: `${OPUS}${out[0]}`, prefix: out[1] });
    return steps;
  }
  return lowMemory ? null : [{ model: M2M, src: source, tgt: target }];
}

/** Total download for a route, MB (each model counted once). */
export const routeSize = (steps) => [...new Set(steps.map((step) => step.model))].reduce((sum, model) => sum + (model === M2M ? SIZES.m2m : SIZES.opus), 0);

/** Very common words per language: enough to tell languages apart in a few sentences. */
export const STOPWORDS = {
  en: 'the and of to in is that it for was with as on be are this by not have from or at but they you which his her an were their has had will would there what all can been one we if more',
  ro: 'și în de la cu că pe nu este un o se din care mai sunt pentru ca fost sau dar au fi ce le lui am ei acest această după',
  de: 'der die und in den von zu das mit sich des auf für ist im dem nicht ein eine als auch es an werden aus er hat dass sie nach wird bei einer um am sind noch wie',
  fr: 'le la les de des et en un une du est que qui dans pour pas sur au par plus ne il se ce avec sont ont mais ou son sa elle nous vous leur été aux',
  es: 'el la los las de y en que un una del es por con no para se al lo como más pero sus le ya fue este ha sí porque esta son entre cuando muy sin sobre',
  it: 'il la di e che in un una per non è del della con si le dei da al sono come anche più ma ha gli lo nel alla questo essere stato ci delle',
  pt: 'o a os as de e do da em um uma que para com não é no na por mais se como dos das ao foi mas ele ela seu sua são está também quando muito',
  nl: 'de het een en van in is dat op te zijn met voor niet aan er ook als door maar om dan bij nog wordt hij zij was worden naar deze dit uit kan',
  pl: 'i w na z się nie do to że jest jak o po co ale za od tak jego jej przez jako już są był tylko może dla ich czy był być',
  hu: 'a az és hogy nem is egy meg van de ez csak ki volt már még mint fel el azt meg kell lesz vagy minden ha ezt pedig után',
  cs: 'a v se na je že to s z do o i jako ale by k po pro jsou byl jeho jak tak není které který jsem také už nebo jen bylo',
  bg: 'и на в за да се е не от с че по са като това той тя ще но които който към при след със също беше бъде има или',
  uk: 'і в на з що не до у та це як за від він вона але є був так його її які який для або бути може також вже ще',
  tr: 've bir bu da de için ile ne çok daha gibi olarak olan ama kadar sonra en ki her ya mı var yok o ben sen biz siz onlar',
  ru: 'и в не на что с по это он как а но к из у за от так же она было бы для только его её все уже был или мы вы',
};
const WORDS = Object.fromEntries(Object.entries(STOPWORDS).map(([lang, list]) => [lang, new Set(list.split(' '))]));

/**
 * The likeliest language of `text` (one of LANGUAGES), or null when unsure.
 * Cyrillic text is told apart by its own letters (ї є ґ Ukrainian, ъ ѝ
 * Bulgarian, ы э ё Russian); Latin text by its common words and diacritics.
 */
export function detectLanguage(text) {
  const sample = text.slice(0, 4000).toLowerCase();
  const words = sample.match(/[\p{L}']+/gu) ?? [];
  if (words.length < 3) return null;
  const cyrillic = (sample.match(/[Ѐ-ӿ]/g) ?? []).length;
  const letters = (sample.match(/\p{L}/gu) ?? []).length;
  const scores = {};
  for (const lang of LANGUAGES) scores[lang] = 0;
  for (const word of words) for (const lang of LANGUAGES) if (WORDS[lang].has(word)) scores[lang]++;
  if (cyrillic > letters / 2) {
    for (const lang of ['en', 'ro', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'hu', 'cs', 'tr']) delete scores[lang];
    if (/[їєґ]/.test(sample)) scores.uk += 5;
    if (/[ыэё]/.test(sample)) scores.ru += 5;
    if (/ѝ|[ъ]\b|ът\b/.test(sample)) scores.bg += 5;
  } else {
    for (const lang of ['bg', 'uk', 'ru']) delete scores[lang];
    // Letters only some languages use.
    const marks = { ro: /[ășț]/, de: /[äöüß]/, fr: /[èêëçœ]/, es: /[ñ¿¡]/, pt: /[ãõ]/, pl: /[łąęśźżń]/, hu: /[őű]/, cs: /[ěřůčš]/, tr: /[ğışç]/ };
    for (const [lang, re] of Object.entries(marks)) if (re.test(sample)) scores[lang] += 3;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  return ranked[0][1] >= 2 ? ranked[0][0] : null;
}
