/*
 * The dig: every finished run leaves a shard behind on this device — how it ended, the program that
 * made it, the first line it printed. Nothing is uploaded; the whole record lives in this browser,
 * capped and overwritten the way a notebook is, page by page.
 */

import { play } from './fx';
import { TASKS } from './tasks';
import type { Language } from './languages';

export interface RunShard {
  t: number;
  state: 'ok' | 'fail';
  label: string;
  task: string | null;
  language: Language;
  code: string;
  stdin: string;
  out: string;
}

const HISTORY_KEY = 'cpp-forge.history';
const MAX_SHARDS = 24;
const CODE_CAP = 16_000;
const STDIN_CAP = 2_000;
const OUT_CAP = 700;

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};

const sheet = $<HTMLElement>('history-sheet');
const list = $<HTMLElement>('history-list');
const clearButton = $<HTMLButtonElement>('history-clear');
const closeButton = $<HTMLButtonElement>('history-close');
const historyButton = $<HTMLButtonElement>('history');

let restore: (shard: RunShard) => void = () => {};
let notify: (text: string) => void = () => {};

/** The newest shard is the same program again: the dig keeps one line per distinct buffer, not per keypress. */
export function addShard(shard: RunShard): void {
  const capped: RunShard = {
    ...shard,
    code: shard.code.slice(0, CODE_CAP),
    stdin: shard.stdin.slice(0, STDIN_CAP),
    out: shard.out.slice(0, OUT_CAP),
  };
  const kept = shards().filter((item) => !(item.code === capped.code && item.stdin === capped.stdin));
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([capped, ...kept].slice(0, MAX_SHARDS)));
  } catch {
    /* a full storage should never interrupt the run that filled it */
  }
}

export function shards(): RunShard[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return (parsed as RunShard[]).filter((item) => typeof item?.code === 'string' && typeof item?.t === 'number');
  } catch {
    return [];
  }
}

export const isHistoryOpen = (): boolean => !sheet.hidden;

export const closeHistory = (): void => {
  sheet.hidden = true;
  historyButton.setAttribute('aria-expanded', 'false');
};

const when = (ms: number): string =>
  new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

const firstLine = (text: string): string => {
  const flat = text.split('\n').map((line) => line.trim()).find((line) => line.length) ?? '';
  return flat.length > 58 ? `${flat.slice(0, 57)}…` : flat || 'nothing';
};

function render(): void {
  const items = shards();
  list.textContent = '';

  const count = document.createElement('p');
  count.className = 'sketch-count';
  count.textContent = items.length ? `${items.length} of ${MAX_SHARDS} recent runs on this device` : 'no finished run has left a shard yet';
  list.appendChild(count);

  for (const item of items) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'history-row';

    const chip = document.createElement('span');
    chip.className = `hist-chip ${item.state === 'ok' ? 'is-ok' : 'is-fail'}`;
    chip.textContent = item.label;

    const taskTitle = item.task ? TASKS.find((task) => task.id === item.task)?.title ?? item.task : '';
    const head = document.createElement('div');
    head.className = 'history-head';
    head.append(chip, document.createTextNode(`${when(item.t)} · ${item.language.toUpperCase()}${taskTitle ? ` · ${taskTitle}` : ''}`));

    const code = document.createElement('code');
    code.className = 'history-code';
    code.textContent = firstLine(item.code);

    const out = document.createElement('span');
    out.className = 'history-out';
    out.textContent = item.out ? `→ ${firstLine(item.out)}` : '→ printed nothing';

    row.append(head, code, out);
    row.addEventListener('click', () => {
      restore(item);
      play('copy');
    });
    list.appendChild(row);
  }

  clearButton.disabled = items.length === 0;
}

export const openHistory = (): void => {
  render();
  sheet.hidden = false;
  historyButton.setAttribute('aria-expanded', 'true');
};

clearButton.addEventListener('click', () => {
  localStorage.removeItem(HISTORY_KEY);
  render();
  notify('the dig is empty again');
});
closeButton.addEventListener('click', closeHistory);
historyButton.addEventListener('click', openHistory);

export function initHistory(restoreShard: (shard: RunShard) => void, say: (text: string) => void): void {
  restore = restoreShard;
  notify = say;
}
