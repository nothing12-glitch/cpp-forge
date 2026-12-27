import type { Language } from './languages';

/*
 * The trainer: small tasks with an exact expected output, so a run can decide for itself whether the
 * program is right. Every `expect` is compared after trimming every line and dropping empty ones.
 */

/** One input and the answer it must produce. `stdin` is left out when the task takes no input. */
export interface Case {
  stdin?: string;
  expect: string;
}

export interface Task {
  id: string;
  title: string;
  brief: string;
  language: Language;
  starter: string;
  hint: string;
  /**
   * Two or three of these turn a program that memorised the example into a program that is wrong: the
   * first case is the one shown in the brief, the rest run only after it passes.
   */
  cases: Case[];
}

export const TASKS: Task[] = [
  {
    id: 'greet',
    title: 'Say the name back',
    brief: 'Read one word and print `Hello, <word>!`',
    language: 'cpp',
    hint: 'std::cin >> name stops at whitespace, which is exactly what a single word needs.',
    starter: '#include <iostream>\n#include <string>\n\nint main() {\n  std::string name;\n  // read a word, then print the greeting\n}\n',
    cases: [
      { stdin: 'Arsenij\n', expect: 'Hello, Arsenij!' },
      { stdin: 'z\n', expect: 'Hello, z!' },
      { stdin: 'Oksana\n', expect: 'Hello, Oksana!' },
    ],
  },
  {
    id: 'sum-n',
    title: 'Sum of n numbers',
    brief: 'First line is `n`, second line has `n` integers. Print their sum.',
    language: 'cpp',
    hint: 'A running total in a loop is enough; keep it `long long` if the numbers can grow.',
    starter: '#include <iostream>\n\nint main() {\n  int n;\n  std::cin >> n;\n  // read n numbers and add them up\n}\n',
    cases: [
      { stdin: '5\n3 6 9 12 15\n', expect: '45' },
      { stdin: '1\n7\n', expect: '7' },
      { stdin: '4\n-2 -3 -4 -5\n', expect: '-14' },
    ],
  },
  {
    id: 'fizzbuzz',
    title: 'FizzBuzz, one line each',
    brief: 'Print 1 to 15, one value per line: multiples of 3 are `Fizz`, of 5 `Buzz`, of both `FizzBuzz`.',
    language: 'cpp',
    hint: 'Test `i % 15 == 0` before the single ones, or the answer for 15 never appears.',
    starter: '#include <iostream>\n\nint main() {\n  for (int i = 1; i <= 15; ++i) {\n    // one line per i\n  }\n}\n',
    cases: [
      {
        expect: ['1', '2', 'Fizz', '4', 'Buzz', 'Fizz', '7', '8', 'Fizz', 'Buzz', '11', 'Fizz', '13', '14', 'FizzBuzz'].join('\n'),
      },
    ],
  },
  {
    id: 'reverse',
    title: 'Reverse a line',
    brief: 'Read a whole line and print it backwards.',
    language: 'cpp',
    hint: 'std::getline reads spaces; then iterate the string from `size() - 1` down to 0.',
    starter: '#include <iostream>\n#include <string>\n\nint main() {\n  std::string line;\n  // read the whole line and print it reversed\n}\n',
    cases: [
      { stdin: 'clang wasm\n', expect: 'msaw gnalc' },
      { stdin: 'a\n', expect: 'a' },
      { stdin: '12 34 56\n', expect: '65 43 21' },
    ],
  },
  {
    id: 'primes-100',
    title: 'How many primes?',
    brief: 'Print how many primes are not greater than 100.',
    language: 'cpp',
    hint: 'A sieve of Eratosthenes over an array of 101 bools is the shortest safe way.',
    starter: '#include <iostream>\n\nint main() {\n  // count the primes up to 100 and print the count\n}\n',
    cases: [{ expect: '25' }],
  },
  {
    id: 'max-min',
    title: 'Max and min',
    brief: 'Read integers until a `0` arrives. Print `max=… min=…` of everything before it.',
    language: 'cpp',
    hint: 'Seed both with the first value read, not with 0 — otherwise a list of negatives breaks.',
    starter: '#include <iostream>\n\nint main() {\n  int x;\n  // read until 0, remember the extremes\n}\n',
    cases: [
      { stdin: '7 -3 12 4 0\n', expect: 'max=12 min=-3' },
      { stdin: '-5 -1 -9 0\n', expect: 'max=-1 min=-9' },
      { stdin: '3 3 3 0\n', expect: 'max=3 min=3' },
    ],
  },
  {
    id: 'sort-desc',
    title: 'Sort descending',
    brief: 'Read 4 integers and print them from the largest down, separated by single spaces.',
    language: 'cpp',
    hint: 'std::sort with `std::greater<int>()`, or sort ascending and walk the vector backwards.',
    starter:
      '#include <algorithm>\n#include <iostream>\n#include <vector>\n\nint main() {\n  std::vector<int> v(4);\n  for (int& x : v) std::cin >> x;\n  // sort and print\n}\n',
    cases: [
      { stdin: '5 2 9 1\n', expect: '9 5 2 1' },
      { stdin: '1 1 2 2\n', expect: '2 2 1 1' },
      { stdin: '9 8 7 6\n', expect: '9 8 7 6' },
    ],
  },
  {
    id: 'c-sieve',
    title: 'Sieve in plain C',
    brief: 'Same as the prime count, but in C: print the count of primes up to 50.',
    language: 'c',
    hint: 'Use a `char` array as flags and memset it, or initialise it with `{0}`.',
    starter: '#include <stdio.h>\n#include <string.h>\n\nint main(void) {\n  /* count the primes up to 50 */\n  return 0;\n}\n',
    cases: [{ expect: '15' }],
  },
  {
    id: 'c-struct',
    title: 'Distance between points',
    brief: 'In C: read `x1 y1 x2 y2` and print the distance rounded to two decimals.',
    language: 'c',
    hint: 'hypot from <math.h> does the square root and the squaring in one honest call.',
    starter: '#include <stdio.h>\n#include <math.h>\n\nint main(void) {\n  double x1, y1, x2, y2;\n  scanf("%lf %lf %lf %lf", &x1, &y1, &x2, &y2);\n  /* print the distance with two decimals */\n  return 0;\n}\n',
    cases: [
      { stdin: '0 0 3 4\n', expect: '5.00' },
      { stdin: '2.5 2.5 2.5 2.5\n', expect: '0.00' },
      { stdin: '0 0 -5 12\n', expect: '13.00' },
    ],
  },
  {
    id: 'transpose',
    title: 'Transpose a matrix',
    brief: 'Read a 2x3 matrix and print its 3x2 transpose, rows on separate lines.',
    language: 'cpp',
    hint: 'Print column by column: the outer loop is the column index of the input.',
    starter: '#include <iostream>\n\nint main() {\n  int a[2][3];\n  for (int i = 0; i < 2; ++i)\n    for (int j = 0; j < 3; ++j) std::cin >> a[i][j];\n  // print the transpose\n}\n',
    cases: [
      { stdin: '1 2 3\n4 5 6\n', expect: '1 4\n2 5\n3 6' },
      { stdin: '7 8 9\n1 2 3\n', expect: '7 1\n8 2\n9 3' },
    ],
  },
  {
    id: 'palindrome',
    title: 'Same forwards as back',
    brief: 'Read one word and print `yes` if it reads the same both ways, `no` otherwise.',
    language: 'cpp',
    hint: 'Compare the word with a reversed copy, or walk two indices from the ends toward the middle.',
    starter: '#include <iostream>\n#include <string>\n\nint main() {\n  std::string word;\n  std::cin >> word;\n  // print yes or no\n}\n',
    cases: [
      { stdin: 'racecar\n', expect: 'yes' },
      { stdin: 'clang\n', expect: 'no' },
      { stdin: 'a\n', expect: 'yes' },
      { stdin: 'wasmmsaw\n', expect: 'yes' },
    ],
  },
  {
    id: 'gcd',
    title: 'The greatest common divisor',
    brief: 'Read two positive integers and print their greatest common divisor.',
    language: 'cpp',
    hint: 'Euclid: while the second number is not zero, replace the pair with (second, first % second).',
    starter: '#include <iostream>\n\nint main() {\n  int a, b;\n  std::cin >> a >> b;\n  // print gcd(a, b)\n}\n',
    cases: [
      { stdin: '48 18\n', expect: '6' },
      { stdin: '7 13\n', expect: '1' },
      { stdin: '27 81\n', expect: '27' },
      { stdin: '1000000 1000\n', expect: '1000' },
    ],
  },
  {
    id: 'binary',
    title: 'Speak in base two',
    brief: 'Read an integer from 1 to 1023 and print it in binary, no leading zeros.',
    language: 'cpp',
    hint: 'Collect the remainders of repeated division by 2, then print them in the order you collected them backwards — or shift from the highest bit down.',
    starter: '#include <iostream>\n\nint main() {\n  int n;\n  std::cin >> n;\n  // print n in binary\n}\n',
    cases: [
      { stdin: '13\n', expect: '1101' },
      { stdin: '1\n', expect: '1' },
      { stdin: '64\n', expect: '1000000' },
      { stdin: '1023\n', expect: '1111111111' },
    ],
  },
  {
    id: 'c-swap',
    title: 'Swap through pointers',
    brief: 'In C: finish `swap` so it exchanges the two numbers it is given by address, then print them in the new order.',
    language: 'c',
    hint: 'The function receives addresses. Dereference with `*a` and `*b`, and keep a plain int as the temp.',
    starter: '#include <stdio.h>\n\nstatic void swap(int* a, int* b) {\n  /* exchange *a and *b */\n}\n\nint main(void) {\n  int x, y;\n  scanf("%d %d", &x, &y);\n  swap(&x, &y);\n  printf("%d %d\\n", x, y);\n  return 0;\n}\n',
    cases: [
      { stdin: '3 9\n', expect: '9 3' },
      { stdin: '-2 5\n', expect: '5 -2' },
      { stdin: '7 7\n', expect: '7 7' },
    ],
  },
  {
    id: 'word-count',
    title: 'How many words?',
    brief: 'Read a whole line and print how many words it holds. Words are separated by spaces.',
    language: 'cpp',
    hint: 'Feed the line to a std::istringstream and count the extractions; several spaces in a row then count as one gap.',
    starter: '#include <iostream>\n#include <sstream>\n#include <string>\n\nint main() {\n  std::string line;\n  std::getline(std::cin, line);\n  // print the word count\n}\n',
    cases: [
      { stdin: 'the quick brown fox\n', expect: '4' },
      { stdin: 'one\n', expect: '1' },
      { stdin: 'a  double   spaced   line\n', expect: '4' },
    ],
  },
  {
    id: 'sum-digits',
    title: 'Add up the digits',
    brief: 'Read a non-negative integer up to one billion and print the sum of its digits.',
    language: 'cpp',
    hint: 'Take the last digit with `n % 10`, drop it with `n /= 10`, and repeat while n is not zero.',
    starter: '#include <iostream>\n\nint main() {\n  long long n;\n  std::cin >> n;\n  // print the sum of the digits of n\n}\n',
    cases: [
      { stdin: '9875\n', expect: '29' },
      { stdin: '0\n', expect: '0' },
      { stdin: '1000000000\n', expect: '1' },
      { stdin: '123456789\n', expect: '45' },
    ],
  },
];

const SOLVED_KEY = 'cpp-forge.solved';
const ATTEMPTS_STORE = 'cpp-forge.attempts';
const TIMES_KEY = 'cpp-forge.times';

export const solvedIds = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SOLVED_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};

/** Failed tries on this device, all at once — drawing the board is one storage read, not one per card. */
export function attemptCounts(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(ATTEMPTS_STORE) ?? '{}');
    if (!stored || typeof stored !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
      if (typeof value === 'number' && value > 0) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** Wipe the board: what was solved, what was suffered and how fast, all of it lives only on this device. */
export function resetProgress(): void {
  localStorage.removeItem(SOLVED_KEY);
  localStorage.removeItem(ATTEMPTS_STORE);
  localStorage.removeItem(TIMES_KEY);
}

/** The fastest solve of each challenge, in whole seconds, kept nowhere but this browser. */
export function bestTimes(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(TIMES_KEY) ?? '{}');
    if (!stored || typeof stored !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
      if (typeof value === 'number' && value > 0) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** Only a faster solve rewrites the record. True when this one is the new best (or the first). */
export function recordBestTime(id: string, seconds: number): boolean {
  const times = bestTimes();
  const taken = Math.max(1, Math.round(seconds));
  const best = times[id];
  if (best !== undefined && best <= taken) return false;
  times[id] = taken;
  try {
    localStorage.setItem(TIMES_KEY, JSON.stringify(times));
  } catch {
    /* a full storage should not steal the solved tick it arrives beside */
  }
  return true;
}

export function markSolved(id: string): boolean {
  const solved = solvedIds();
  if (solved.includes(id)) return false;
  solved.push(id);
  localStorage.setItem(SOLVED_KEY, JSON.stringify(solved));
  return true;
}

/**
 * The ladder is the order of this file, so what comes next is the first task after this one that is
 * still open — and once the end is reached, the earlier ones that were skipped, rather than nothing.
 */
export function nextUnsolvedTask(currentId: string): Task | null {
  const at = TASKS.findIndex((task) => task.id === currentId);
  if (at < 0) return null;
  const solved = solvedIds();
  return [...TASKS.slice(at + 1), ...TASKS.slice(0, at)].find((task) => !solved.includes(task.id)) ?? null;
}

const cleanLines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

export interface DiffRow {
  line: number;
  expected: string;
  actual: string;
  state: 'same' | 'differ' | 'missing' | 'extra';
}

/**
 * Line-by-line view of a challenge attempt, normalised exactly the way the checker normalises, so the
 * panel never points at a difference the comparison itself ignores.
 */
export function diffOutput(expected: string, actual: string): DiffRow[] {
  const want = cleanLines(expected);
  const got = cleanLines(actual);
  const rows: DiffRow[] = [];
  for (let index = 0; index < Math.max(want.length, got.length); index += 1) {
    const left = want[index];
    const right = got[index];
    rows.push({
      line: index + 1,
      expected: left ?? '',
      actual: right ?? '',
      state: left === right ? 'same' : left === undefined ? 'extra' : right === undefined ? 'missing' : 'differ',
    });
  }
  return rows;
}

export const firstDifference = (rows: DiffRow[]): DiffRow | undefined => rows.find((row) => row.state !== 'same');

/** Line-by-line, whitespace-tolerant comparison — trailing spaces should never fail a check. */
export function caseMatches(item: Case, stdout: string): boolean {
  const want = cleanLines(item.expect);
  const got = cleanLines(stdout);
  return want.length === got.length && want.every((line, index) => line === got[index]);
}

/** What one check decided, kept so the board can show every check of the run at the same time. */
export interface CaseResult {
  index: number;
  stdin: string;
  expect: string;
  got: string;
  ok: boolean;
  why: 'wrong' | 'exit' | 'timeout';
}

export const checkWord = (count: number): string => `${count} ${count === 1 ? 'check' : 'checks'}`;

/** What a failed check actually did, in the fewest words that fit a status chip. */
export const reasonWord = (why: CaseResult['why']): string =>
  why === 'timeout' ? 'never stopped' : why === 'exit' ? 'crashed' : 'differs';

/*
 * The visitor's own tests: same shape as a built-in case, kept per task on this device. They never
 * decide whether a task is solved — they only say whether the program survives the edge the reader
 * distrusts most, the one the brief never showed.
 */

const CUSTOM_KEY = 'cpp-forge.custom';

export interface CustomCase {
  stdin: string;
  expect: string;
}

export function customCases(taskId: string): CustomCase[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? '{}');
    const list = stored && typeof stored === 'object' ? (stored as Record<string, unknown>)[taskId] : [];
    if (!Array.isArray(list)) return [];
    return list.filter((item): item is CustomCase => typeof item?.expect === 'string' && typeof item?.stdin === 'string');
  } catch {
    return [];
  }
}

export function addCustomCase(taskId: string, item: CustomCase): void {
  const store: Record<string, CustomCase[]> = (() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? '{}');
      return stored && typeof stored === 'object' ? (stored as Record<string, CustomCase[]>) : {};
    } catch {
      return {};
    }
  })();
  store[taskId] = [...customCases(taskId), item];
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(store));
}

export function removeCustomCase(taskId: string, index: number): void {
  const store: Record<string, CustomCase[]> = (() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? '{}');
      return stored && typeof stored === 'object' ? (stored as Record<string, CustomCase[]>) : {};
    } catch {
      return {};
    }
  })();
  store[taskId] = customCases(taskId).filter((_, at) => at !== index);
  if (!store[taskId].length) delete store[taskId];
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(store));
}

/** A line of console text folded short enough to sit in one row of the board. */
export const shortLine = (text: string): string => {
  const flat = text.trim().replace(/\s+/g, ' ');
  if (!flat) return 'nothing';
  return flat.length > 46 ? `${flat.slice(0, 45)}…` : flat;
};
