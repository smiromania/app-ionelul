import { expect, test } from './fixtures.js';

/** Replaces the program in the CodeMirror editor. */
async function writeCode(page, code) {
  await page.getByRole('textbox', { name: 'Code' }).fill(code);
}

test.describe('Online IDE', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/online-ide');
    await expect(page.getByRole('button', { name: 'Run' })).toBeEnabled();
  });

  test('runs JavaScript that reads its input', async ({ page }) => {
    // Given a JavaScript program that reads two lines of input
    await page.getByRole('combobox', { name: 'Language' }).selectOption('javascript');
    await writeCode(page, 'const a = Number(readline());\nconst b = Number(readline());\nconsole.log("sum", a + b, { a, b });');
    await page.getByLabel('Input (stdin)').fill('2\n40');

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then it prints the sum and the formatted object
    await expect(page.getByRole('status')).toHaveText(/Finished in/);
    await expect(page.getByRole('log')).toHaveText('sum 42 { a: 2, b: 40 }');
  });

  test('strips TypeScript types and reports a syntax error with its line', async ({ page }) => {
    // Given a TypeScript program with an interface and an enum
    await page.getByRole('combobox', { name: 'Language' }).selectOption('typescript');
    await writeCode(page, 'interface P { x: number }\nenum Dir { Up, Down }\nconst p: P = { x: 3 };\nconsole.log(p.x * 2, Dir.Down);');

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then it runs like JavaScript
    await expect(page.getByRole('log')).toHaveText('6 1');

    // When the program has a syntax error on line 2
    await writeCode(page, 'const a: number = 1;\nconst b = ;');
    await page.getByRole('button', { name: 'Run' }).click();

    // Then the error names the line and the run fails
    await expect(page.getByRole('log')).toHaveText('SyntaxError: Unexpected token (line 2, column 11)');
    await expect(page.getByRole('status')).toHaveText('Exited with code 1.');
  });

  test('runs Python with input and shows the traceback of an error', async ({ page }) => {
    // Given a Python program that reads a number and divides by it
    await page.getByRole('combobox', { name: 'Language' }).selectOption('python');
    await writeCode(page, 'n = int(input())\nprint("got", n)\nprint(10 / n)');
    await page.getByLabel('Input (stdin)').fill('0');

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then the output before the error is kept and the traceback points at the user's line
    await expect(page.getByRole('status')).toHaveText('Exited with code 1.', { timeout: 30_000 });
    const log = page.getByRole('log');
    await expect(log).toContainText('got 0');
    await expect(log).toContainText('File "main.py", line 3, in <module>');
    await expect(log).toContainText('ZeroDivisionError: division by zero');
    await expect(log).not.toContainText('_pyodide');
  });

  test('turns sys.exit() in Python into the exit code', async ({ page }) => {
    // Given a Python program that exits with code 3
    await page.getByRole('combobox', { name: 'Language' }).selectOption('python');
    await writeCode(page, 'import sys\nprint("bye")\nsys.exit(3)');

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then the run ends with that code and no error escapes to the page
    await expect(page.getByRole('status')).toHaveText('Exited with code 3.', { timeout: 30_000 });
    await expect(page.getByRole('log')).toHaveText('bye');
  });

  test('runs Lua that reads a number', async ({ page }) => {
    // Given a Lua program that reads a number and prints a table of squares
    await page.getByRole('combobox', { name: 'Language' }).selectOption('lua');
    await writeCode(page, 'local n = io.read("n")\nfor i = 1, n do io.write(i * i, " ") end\nprint()\nprint(_VERSION)');
    await page.getByLabel('Input (stdin)').fill('4');

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then it prints the squares and the Lua version
    await expect(page.getByRole('status')).toHaveText(/Finished in/);
    await expect(page.getByRole('log')).toHaveText('1 4 9 16 \nLua 5.4');
  });

  test('shows SQL results as tables and keeps them when a later statement fails', async ({ page }) => {
    // Given SQL that creates a table, queries it and then queries a missing table
    await page.getByRole('combobox', { name: 'Language' }).selectOption('sql');
    await writeCode(page, "CREATE TABLE t (name TEXT, qty INTEGER);\nINSERT INTO t VALUES ('pere', 3), ('mere', NULL);\nSELECT name, qty FROM t ORDER BY name;\nSELECT * FROM missing;");

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then the first query shows as a table, followed by the error
    await expect(page.getByRole('status')).toHaveText('Exited with code 1.');
    const table = page.getByRole('log').getByRole('table');
    await expect(table.getByRole('columnheader')).toHaveText(['name', 'qty']);
    await expect(table.getByRole('row')).toHaveText(['nameqty', 'mereNULL', 'pere3']);
    await expect(page.getByRole('log')).toContainText('no such table: missing');
  });

  test('shows the Clang diagnostics when C does not compile', async ({ page }) => {
    // Given a C program that uses an undeclared variable
    await page.getByRole('combobox', { name: 'Language' }).selectOption('c');
    await writeCode(page, '#include <stdio.h>\nint main(void) {\n    printf("%d\\n", total);\n}');

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then compilation fails with the line and the reason
    await expect(page.getByRole('status')).toHaveText('Compilation failed.', { timeout: 60_000 });
    await expect(page.getByRole('log')).toContainText("main.c:3:20: error: use of undeclared identifier 'total'");
  });

  test('compiles and runs C++ that reads from std::cin', async ({ page }) => {
    // Given a C++ program that sums the numbers on its input
    await page.getByRole('combobox', { name: 'Language' }).selectOption('cpp');
    await writeCode(page, '#include <iostream>\n#include <vector>\n#include <numeric>\nint main() {\n    std::vector<int> v;\n    for (int x; std::cin >> x;) v.push_back(x);\n    std::cout << v.size() << " numbers, sum " << std::accumulate(v.begin(), v.end(), 0) << "\\n";\n    return v.size() == 3 ? 0 : 2;\n}');
    await page.getByLabel('Input (stdin)').fill('5\n10\n27');

    // When it runs
    await page.getByRole('button', { name: 'Run' }).click();

    // Then it prints the count and the sum
    await expect(page.getByRole('status')).toHaveText(/Finished in/, { timeout: 60_000 });
    await expect(page.getByRole('log')).toHaveText('3 numbers, sum 42');
  });

  test('stops a program that never ends', async ({ page }) => {
    // Given a Python program stuck in an endless loop
    await page.getByRole('combobox', { name: 'Language' }).selectOption('python');
    await writeCode(page, 'print("start", flush=True)\nwhile True:\n    pass');
    await page.getByRole('button', { name: 'Run' }).click();
    await expect(page.getByRole('log')).toHaveText('start', { timeout: 30_000 });

    // When it is stopped
    await page.getByRole('button', { name: 'Stop' }).click();

    // Then the run ends and the next one works again
    await expect(page.getByRole('status')).toHaveText('Stopped.');
    await writeCode(page, 'print("again")');
    await page.getByRole('button', { name: 'Run' }).click();
    await expect(page.getByRole('log')).toHaveText('again', { timeout: 30_000 });
  });

  test('keeps each language’s code after a reload', async ({ page }) => {
    // Given edited Lua code and a switch back to JavaScript
    await page.getByRole('combobox', { name: 'Language' }).selectOption('lua');
    await writeCode(page, 'print("kept")');
    await page.getByRole('combobox', { name: 'Language' }).selectOption('javascript');

    // When the page is reloaded
    await page.reload();

    // Then JavaScript is still selected and the Lua code is still there
    await expect(page.getByRole('combobox', { name: 'Language' })).toHaveValue('javascript');
    await page.getByRole('combobox', { name: 'Language' }).selectOption('lua');
    await expect(page.getByRole('textbox', { name: 'Code' })).toHaveText('print("kept")');
    await expect(page.getByRole('button', { name: 'Reset example' })).toBeEnabled();
  });
});
