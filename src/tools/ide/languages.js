/** The languages of the online IDE, with the starter program each one opens with. */
export const LANGUAGES = [
  {
    id: 'javascript',
    label: 'JavaScript',
    file: 'main.js',
    sample: `// Lines you type in Input are read with readline().
const name = readline() ?? 'world';
console.log(\`Hello, \${name}!\`);

const squares = Array.from({ length: 5 }, (_, i) => (i + 1) ** 2);
console.log('Squares:', squares);
`,
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    file: 'main.ts',
    sample: `interface Item {
  name: string;
  price: number;
}

const cart: Item[] = [
  { name: 'Coffee', price: 12.5 },
  { name: 'Croissant', price: 8 },
];

const total = cart.reduce((sum: number, item: Item) => sum + item.price, 0);
console.log(\`Total: \${total.toFixed(2)} lei\`);
`,
  },
  {
    id: 'python',
    label: 'Python',
    file: 'main.py',
    sample: `# Lines you type in Input are read with input().
try:
    name = input()
except EOFError:
    name = "world"
print(f"Hello, {name}!")

squares = [n * n for n in range(1, 6)]
print("Squares:", squares)
`,
  },
  {
    id: 'lua',
    label: 'Lua',
    file: 'main.lua',
    sample: `-- Lines you type in Input are read with io.read().
local name = io.read() or "world"
print("Hello, " .. name .. "!")

for n = 1, 5 do
  io.write(n * n, " ")
end
print()
`,
  },
  {
    id: 'sql',
    label: 'SQL (SQLite)',
    file: 'main.sql',
    sample: `CREATE TABLE cities (name TEXT, county TEXT, population INTEGER);

INSERT INTO cities VALUES
  ('Cluj-Napoca', 'Cluj', 286598),
  ('Iasi', 'Iasi', 271692),
  ('Timisoara', 'Timis', 250849),
  ('Constanta', 'Constanta', 263688);

SELECT name, population
FROM cities
WHERE population > 260000
ORDER BY population DESC;
`,
  },
  {
    id: 'c',
    label: 'C',
    file: 'main.c',
    sample: `#include <stdio.h>

int main(void) {
    char name[64] = "world";
    // Lines you type in Input are read from stdin.
    if (scanf("%63s", name) != 1) {}
    printf("Hello, %s!\\n", name);

    for (int n = 1; n <= 5; n++) printf("%d ", n * n);
    printf("\\n");
    return 0;
}
`,
  },
  {
    id: 'cpp',
    label: 'C++',
    file: 'main.cpp',
    sample: `#include <iostream>
#include <string>
#include <vector>

int main() {
    std::string name = "world";
    // Lines you type in Input are read from std::cin.
    std::getline(std::cin, name);
    std::cout << "Hello, " << (name.empty() ? "world" : name) << "!\\n";

    std::vector<int> squares;
    for (int n = 1; n <= 5; n++) squares.push_back(n * n);
    for (int s : squares) std::cout << s << ' ';
    std::cout << '\\n';
}
`,
  },
];

export const LANGUAGE = Object.fromEntries(LANGUAGES.map((language) => [language.id, language]));

/** Languages that run in the browser's own JavaScript engine rather than in the runtime worker. */
export const IN_BROWSER = new Set(['javascript', 'typescript']);
