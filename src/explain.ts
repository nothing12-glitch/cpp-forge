/*
 * Compiler output is honest but dense. This maps the diagnostics that students hit most often to a
 * second line in plain words. Only the message text is matched, never line numbers, so a hint is
 * shown next to the error it belongs to rather than instead of it.
 */

interface Rule {
  test: RegExp;
  hint: string;
}

const RULES: Rule[] = [
  {
    test: /expected ';'/,
    hint: 'A statement is missing its semicolon. Look at the line above the one clang points at — the mistake is usually one line earlier.',
  },
  {
    test: /expected '}'/,
    hint: 'A closing brace is missing. Count your `{` and `}` — the compiler stopped looking for the pair of the brace it opened first.',
  },
  {
    test: /no matching function for call to|too (few|many) arguments/,
    hint: 'The function exists, but the arguments do not fit: wrong count or wrong types. Check the declaration above the call.',
  },
  {
    test: /use of undeclared identifier/,
    hint: 'That name was never declared, or it is declared later than this line, or it belongs to a namespace you did not open (`std::`).',
  },
  {
    test: /no member named/,
    hint: 'The object has no such member — a typo, or the wrong type. `xs.lenght` is the classic one: it is `length`.',
  },
  {
    test: /cannot (be converted|initialize)/,
    hint: 'The types do not fit. A `char` is not a string, and an array cannot be assigned after it is declared.',
  },
  {
    test: /undefined reference to|undefined symbol/,
    hint: 'The function is declared but has no body: a missing definition, or a signature that differs from the declaration by one type.',
  },
  {
    test: /declaration does not declare anything|expected unqualified-id/,
    hint: 'A keyword is in the wrong place, or a stray symbol ended the previous line. Read the line before the error too.',
  },
  {
    test: /subscripts filtered|invalid operands to binary|invalid type/,
    hint: 'You are indexing something that is not an array — often a pointer that was never given a size.',
  },
  {
    test: /control reaches end of non-void function/,
    hint: 'A path through the function returns nothing. Every branch needs a `return`, including the fall-through at the end.',
  },
  {
    test: /incompatible pointer types/,
    hint: 'Two pointers of different types met. `&x` where `x` is already an array adds one level of indirection too many.',
  },
  {
    test: /excess elements in scalar initializer/,
    hint: 'Several values went into one plain variable. `int xs = {1, 2, 3}` needs an array: `int xs[3] = {1, 2, 3}`.',
  },
  {
    test: /member reference base type .* is not a structure or union/,
    hint: 'The dot is used on something that is not a struct or a class, so it cannot have members. Check what the variable actually holds.',
  },
  {
    test: /expected expression|expected unqualified-id/,
    hint: 'A statement is cut in half — usually a missing operand, a stray symbol, or the line before it never ended.',
  },
  {
    test: /implicit instantiation of undefined template/,
    hint: 'The template is named but never defined here — a missing `#include`, or the angle brackets do not match the declaration.',
  },
  {
    test: /redefinition of|already declared|redeclaration of/,
    hint: 'The same name is declared twice — often the same variable in one loop, or a function body pasted twice.',
  },
  {
    test: /file not found/,
    hint: 'That header is not in the toolchain under that spelling. `#include <vector>` needs no path or extension, and a name like `vector.h` belongs to another compiler.',
  },
  {
    test: /did you mean/,
    hint: 'clang is guessing the name you meant — it is almost always right. Take the suggestion instead of rereading the line three times.',
  },
  {
    test: /implicit declaration of function/,
    hint: 'In C a function must be known before it is called: it lives in a header you did not include, or the name is misspelled.',
  },
  {
    test: /no viable conversion from|could not convert/,
    hint: 'The value cannot quietly become the type on the left. Read both types in the message — usually one is `std::string` where a `char` is asked, or the reverse.',
  },
  {
    test: /expected ';' after/,
    hint: 'The thing the message names has to end with a semicolon — a class, a struct or a using-declaration is not finished without one.',
  },
  {
    test: /no matching constructor for initialization/,
    hint: 'The class exists, but not with the arguments you gave it. Compare the call with the constructors declared in the class body.',
  },
  {
    test: /too many errors emitted/,
    hint: 'clang stopped counting, not because the damage grew but because the first lines explain the rest. Fix what is above and run again.',
  },
];

const GENERIC =
  'clang reports the first error it can prove, and the rest usually cascade from it. Fix this line and run again — the count of errors falling is the signal you are looking for.';

/** Six different kinds of problem is already a wall of text; the seventh is told as a number. */
const HINT_LIMIT = 6;

export interface HintGroup {
  line: string;
  hint: string;
  count: number;
}

export interface Diagnosis {
  groups: HintGroup[];
  hidden: number;
}

/**
 * Every diagnostic in this console text, folded so that the same complaint reported four times is one
 * card that says four. Only the message text is matched, never the line number, so a hint sits under
 * the error it belongs to rather than in place of it.
 */
export function explainErrors(text: string): Diagnosis {
  const errors = text
    .split('\n')
    .map((raw) => raw.trim())
    .filter((line) => line.includes('error:'));
  const groups: HintGroup[] = [];
  const byHint = new Map<string, HintGroup>();
  for (const line of errors) {
    const rule = RULES.find((candidate) => candidate.test.test(line));
    const hint = rule?.hint ?? GENERIC;
    const seen = byHint.get(hint);
    if (seen) {
      seen.count += 1;
      continue;
    }
    const group: HintGroup = { line, hint, count: 1 };
    byHint.set(hint, group);
    groups.push(group);
  }
  return { groups: groups.slice(0, HINT_LIMIT), hidden: Math.max(0, groups.length - HINT_LIMIT) };
}

/**
 * The place a diagnostic points at, when it names one at all. The worker always compiles the buffer as
 * `main.c` or `main.cpp`, so the address in front of the message is the only coordinate the page gets.
 */
export function errorPosition(line: string): { row: number; column: number } | null {
  const found = /(?:^|\s)main\.\w+:(\d+):(\d+):/.exec(line);
  if (!found) return null;
  const row = Number(found[1]);
  const column = Number(found[2]);
  return row > 0 && column > 0 ? { row, column } : null;
}

/**
 * Every place a diagnostic pointed at, in the order clang reported them, with repeats folded away —
 * one caret step per real complaint rather than one per echo of it.
 */
export function errorPositions(text: string): Array<{ row: number; column: number }> {
  const seen = new Set<string>();
  const spots: Array<{ row: number; column: number }> = [];
  for (const raw of text.split('\n')) {
    if (!raw.includes('error:')) continue;
    const at = errorPosition(raw.trim());
    if (!at) continue;
    const key = `${at.row}:${at.column}`;
    if (seen.has(key)) continue;
    seen.add(key);
    spots.push(at);
  }
  return spots;
}
