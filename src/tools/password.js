/**
 * Password, passphrase and PIN generation with the browser's cryptographic
 * random number generator (crypto.getRandomValues), without modulo bias.
 */

export const SETS = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/~',
};
/** Characters easy to confuse when read or typed: I l 1 | O 0 o and quotes. */
const AMBIGUOUS = 'Il1|O0o`\'"';

/** Uniform integer in [0, n). */
export function randomInt(n) {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

const pick = (list) => list[randomInt(list.length)];

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

/** The character pool for the chosen options, per set (empty sets dropped). */
export function pools(o) {
  const exclude = new Set([...(o.exclude ?? ''), ...(o.noAmbiguous ? AMBIGUOUS : '')]);
  return Object.keys(SETS)
    .filter((key) => o[key])
    .map((key) => [...SETS[key]].filter((ch) => !exclude.has(ch)))
    .filter((pool) => pool.length);
}

/** One character from each chosen set, the rest from all of them, shuffled. */
export function password(o) {
  const sets = pools(o);
  if (!sets.length) return '';
  const all = sets.flat();
  const chars = sets.slice(0, o.length).map(pick);
  while (chars.length < o.length) chars.push(pick(all));
  return shuffle(chars).join('');
}

export function passwordBits(o) {
  const sets = pools(o);
  const size = sets.flat().length;
  return size ? o.length * Math.log2(size) : 0;
}

export function passphrase(words, o) {
  const list = Array.from({ length: o.words }, () => {
    const word = pick(words);
    return o.capitalize ? word[0].toUpperCase() + word.slice(1) : word;
  });
  if (o.number) list[randomInt(list.length)] += String(randomInt(10));
  return list.join(o.separator);
}

export function passphraseBits(words, o) {
  let bits = o.words * Math.log2(words.length || 1);
  if (o.number) bits += Math.log2(10) + Math.log2(o.words);
  return bits;
}

export const pin = (length) => Array.from({ length }, () => randomInt(10)).join('');
export const pinBits = (length) => length * Math.log2(10);

/** Rough strength from entropy bits. */
export function strength(bits) {
  if (bits < 40) return 'weak';
  if (bits < 60) return 'fair';
  if (bits < 80) return 'good';
  if (bits < 110) return 'strong';
  return 'excellent';
}

/**
 * Average seconds to guess at `rate` guesses per second (half the space).
 * 1e10/s is an offline attack on a fast hash with a few GPUs.
 */
export const crackSeconds = (bits, rate = 1e10) => 2 ** (bits - 1) / rate;
