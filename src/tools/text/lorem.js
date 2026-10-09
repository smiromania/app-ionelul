/** Placeholder text: classic Lorem ipsum words, assembled into sentences and paragraphs. */

const WORDS = `lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nunc pulvinar sapien ligula convallis vestibulum ante primis faucibus orci luctus ultrices posuere cubilia curae integer nec odio praesent libero suscipit cursus sodales nibh vitae aenean lectus quam sagittis vel euismod mauris bibendum varius dictum maecenas ornare arcu dui vivamus arcu felis bibendum ullamcorper diam amet porta pharetra risus tortor facilisis ac consequat mattis donec rhoncus nisl turpis blandit gravida eros semper fermentum feugiat neque etiam`.split(/\s+/);

const randomInt = (n) => Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * n);
const pick = () => WORDS[randomInt(WORDS.length)];
const capital = (word) => word[0].toUpperCase() + word.slice(1);

function sentence() {
  const length = 6 + randomInt(10);
  const words = Array.from({ length }, pick);
  // A comma in the middle of longer sentences reads more naturally.
  if (length > 9) words[Math.floor(length / 2)] += ',';
  return `${capital(words.join(' '))}.`;
}

function paragraph() {
  return Array.from({ length: 3 + randomInt(4) }, sentence).join(' ');
}

const START = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.';

/** `unit` is 'paragraphs', 'sentences' or 'words'; `classic` starts with the traditional opening. */
export function lorem(unit, count, { classic, html }) {
  if (unit === 'words') {
    const words = Array.from({ length: count }, pick);
    if (classic) words.splice(0, Math.min(5, count), ...'lorem ipsum dolor sit amet'.split(' ').slice(0, count));
    return words.join(' ');
  }
  if (unit === 'sentences') {
    const items = Array.from({ length: count }, sentence);
    if (classic) items[0] = START;
    return items.join(' ');
  }
  const items = Array.from({ length: count }, paragraph);
  if (classic) items[0] = `${START} ${items[0].split('. ').slice(1).join('. ') || sentence()}`;
  return html ? items.map((p) => `<p>${p}</p>`).join('\n') : items.join('\n\n');
}
