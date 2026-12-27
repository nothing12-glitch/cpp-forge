/*
 * The toolbelt: the small C and C++ patterns that take thirty seconds to write correctly and forever
 * to remember cold. Each card drops the idiom at the caret, filtered to the language the buffer is in,
 * and an insertion is an edit like any other — Ctrl+Z takes it back.
 */

import { play } from './fx';
import type { Language } from './languages';

interface Tool {
  id: string;
  name: string;
  blurb: string;
  language: 'c' | 'cpp' | 'any';
  code: string;
}

const TOOLS: Tool[] = [
  {
    id: 'fast-io',
    name: 'fast stdio',
    blurb: 'first two lines of any competitive main() — unties cin/cout from stdio',
    language: 'cpp',
    code: 'std::ios::sync_with_stdio(false);\nstd::cin.tie(nullptr);',
  },
  {
    id: 'gcd',
    name: 'Euclid’s gcd',
    blurb: 'the oldest algorithm still in daily use; no header needed',
    language: 'any',
    code: 'int gcd(int a, int b) {\n  while (b) { int t = a % b; a = b; b = t; }\n  return a;\n}',
  },
  {
    id: 'powmod',
    name: 'power mod m',
    blurb: 'base^exp mod m in O(log exp); keep the modulus on every multiply',
    language: 'any',
    code: 'long long power(long long base, long long exp, long long mod) {\n  long long out = 1 % mod;\n  while (exp > 0) {\n    if (exp & 1) out = out * base % mod;\n    base = base * base % mod;\n    exp >>= 1;\n  }\n  return out;\n}',
  },
  {
    id: 'read-lines',
    name: 'read every line',
    blurb: 'getline in the loop condition — ends cleanly at EOF',
    language: 'cpp',
    code: 'for (std::string line; std::getline(std::cin, line); ) {\n  // one line per turn\n}',
  },
  {
    id: 'read-until-eof',
    name: 'read until EOF',
    blurb: 'scanf returns the number of fields it got; one is exactly one number',
    language: 'any',
    code: 'int x;\nwhile (scanf("%d", &x) == 1) {\n  // one number per turn\n}',
  },
  {
    id: 'split-words',
    name: 'split a line into words',
    blurb: 'the string stream swallows runs of spaces for you',
    language: 'cpp',
    code: 'std::istringstream in(line);  // needs <sstream>\nfor (std::string word; in >> word; ) {\n  // one word per turn\n}',
  },
  {
    id: 'c-tokenize',
    name: 'strtok loop',
    blurb: 'C tokenising: first call takes the string, the rest take NULL',
    language: 'c',
    code: 'for (char* t = strtok(line, " ,;"); t; t = strtok(NULL, " ,;")) {\n  puts(t); /* one token per turn */\n}',
  },
  {
    id: 'sieve',
    name: 'sieve of Eratosthenes',
    blurb: 'count the primes up to n; start the marking at p*p',
    language: 'any',
    code: 'int n = 50, count = 0;\nchar composite[51] = {0};\nfor (int p = 2; p <= n; ++p) {\n  if (composite[p]) continue;\n  ++count;\n  for (int m = p * p; m <= n; m += p) composite[m] = 1;\n}',
  },
  {
    id: 'bfs-grid',
    name: 'BFS on a grid',
    blurb: 'shortest steps over a maze of . and #; dist stays -1 where unreachable',
    language: 'cpp',
    code: [
      'const int DX[4] = {1, -1, 0, 0}, DY[4] = {0, 0, 1, -1};  // needs <queue> <vector>',
      'std::queue<std::pair<int, int>> q;',
      'std::vector<std::vector<int>> dist(h, std::vector<int>(w, -1));',
      'dist[si][sj] = 0;',
      'q.push({si, sj});',
      'while (!q.empty()) {',
      '  auto [x, y] = q.front(); q.pop();',
      '  for (int d = 0; d < 4; ++d) {',
      '    int nx = x + DX[d], ny = y + DY[d];',
      '    if (nx < 0 || ny < 0 || nx >= h || ny >= w) continue;',
      '    if (dist[nx][ny] != -1 || grid[nx][ny] == \'#\') continue;',
      '    dist[nx][ny] = dist[x][y] + 1;',
      '    q.push({nx, ny});',
      '  }',
      '}',
    ].join('\n'),
  },
  {
    id: 'sort-desc',
    name: 'sort descending',
    blurb: 'the comparator form of std::sort',
    language: 'cpp',
    code: 'std::sort(v.begin(), v.end(), std::greater<int>());  // needs <algorithm> <functional>',
  },
  {
    id: 'qsort-struct',
    name: 'qsort by struct field',
    blurb: 'the C way: a comparator that only sees void pointers',
    language: 'c',
    code: 'struct Item { char name[32]; int score; };\nstatic int by_score(const void* a, const void* b) {  // needs <stdlib.h>\n  return ((const struct Item*)b)->score - ((const struct Item*)a)->score;\n}\n/* qsort(items, n, sizeof(struct Item), by_score); */',
  },
  {
    id: 'count-map',
    name: 'count occurrences',
    blurb: 'operator[] inserts a zero for you, so pre-increment is free',
    language: 'cpp',
    code: 'std::map<std::string, int> seen;  // needs <map> <string>\nfor (std::string word; std::cin >> word; ) ++seen[word];\nfor (const auto& [w, k] : seen) std::cout << w << \' \' << k << \'\\n\';',
  },
  {
    id: 'grow-array',
    name: 'growing int array',
    blurb: 'the C stand-in for vector: double the capacity, never shrink it',
    language: 'c',
    code: 'int* a = NULL; size_t n = 0, cap = 0;  // needs <stdlib.h>\nfor (int x; scanf("%d", &x) == 1; ) {\n  if (n == cap) { cap = cap ? cap * 2 : 16; a = realloc(a, cap * sizeof *a); }\n  a[n++] = x;\n}\n/* done with it: free(a); */',
  },
  {
    id: 'chrono-ms',
    name: 'time a block in ms',
    blurb: 'steady_clock is the one that never jumps when the wall clock is corrected',
    language: 'cpp',
    code: 'auto t0 = std::chrono::steady_clock::now();  // needs <chrono>\n/* the part to measure */\nlong long ms = std::chrono::duration_cast<std::chrono::milliseconds>(\n    std::chrono::steady_clock::now() - t0).count();',
  },
  {
    id: 'reverse-string',
    name: 'reverse a string',
    blurb: 'in place, no copy',
    language: 'cpp',
    code: 'std::reverse(s.begin(), s.end());  // needs <algorithm>',
  },
];

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};

const sheet = $<HTMLElement>('tool-sheet');
const list = $<HTMLElement>('tool-list');
const searchBox = $<HTMLInputElement>('tool-search');
const closeButton = $<HTMLButtonElement>('tool-close');
const toolbeltButton = $<HTMLButtonElement>('toolbelt');

let insertAt: (text: string) => void = () => {};
let currentLang: () => Language = () => 'cpp';
let notify: (text: string) => void = () => {};

const fits = (tool: Tool, language: Language): boolean =>
  tool.language === 'any' ? language === 'c' || language === 'cpp' : tool.language === language;

function render(): void {
  const language = currentLang();
  const query = searchBox.value.trim().toLowerCase();
  const shown = TOOLS.filter(
    (tool) =>
      fits(tool, language) &&
      (!query || `${tool.name} ${tool.blurb} ${tool.code}`.toLowerCase().includes(query)),
  );

  list.textContent = '';

  const count = document.createElement('p');
  count.className = 'sketch-count';
  count.textContent = shown.length
    ? `${shown.length} idioms that fit ${language === 'c' ? 'C' : language === 'cpp' ? 'C++' : 'this language'}`
    : `nothing here applies to ${language === 'csharp' ? 'C# yet' : `“${query}” in ${language.toUpperCase()}`}`;
  list.appendChild(count);

  for (const tool of shown) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'tool-card';

    const head = document.createElement('div');
    head.className = 'tool-head';
    const name = document.createElement('b');
    name.textContent = tool.name;
    const tag = document.createElement('i');
    tag.className = 'tool-tag';
    tag.textContent = tool.language === 'any' ? 'C · C++' : tool.language.toUpperCase();
    head.append(name, tag);

    const blurb = document.createElement('em');
    blurb.textContent = tool.blurb;

    const code = document.createElement('pre');
    const lines = tool.code.split('\n');
    code.textContent = lines.length > 4 ? `${lines.slice(0, 4).join('\n')}\n…` : tool.code;

    card.append(head, blurb, code);
    card.addEventListener('click', () => {
      insertAt(tool.code);
      closeTools();
      play('copy');
      notify(`inserted “${tool.name}” at the caret — Ctrl+Z gives it back`);
    });
    list.appendChild(card);
  }
}

export const isToolsOpen = (): boolean => !sheet.hidden;

export const closeTools = (): void => {
  sheet.hidden = true;
  toolbeltButton.setAttribute('aria-expanded', 'false');
};

export const openTools = (): void => {
  render();
  sheet.hidden = false;
  toolbeltButton.setAttribute('aria-expanded', 'true');
};

closeButton.addEventListener('click', closeTools);
toolbeltButton.addEventListener('click', openTools);
searchBox.addEventListener('input', render);

export function initTools(
  insert: (text: string) => void,
  language: () => Language,
  say: (text: string) => void,
): void {
  insertAt = insert;
  currentLang = language;
  notify = say;
}
