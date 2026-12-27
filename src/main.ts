import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completeFromList,
  completionKeymap,
  nextSnippetField,
  prevSnippetField,
  snippetCompletion,
  type Completion,
  type CompletionResult,
  type CompletionSource,
} from '@codemirror/autocomplete';
import { cpp } from '@codemirror/lang-cpp';
import {
  bracketMatching,
  foldGutter,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
  type ViewUpdate,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

import { EXAMPLES, type Example, type Language } from './examples';
import { errorPosition, errorPositions, explainErrors } from './explain';
import { cycleTheme, initDisplay, toggleFocus } from './display';
import { isRunnable, LANGUAGES, languageInfo, detectLanguage } from './languages';
import {
  addCustomCase,
  attemptCounts,
  bestTimes,
  caseMatches,
  checkWord,
  customCases,
  diffOutput,
  firstDifference,
  markSolved,
  nextUnsolvedTask,
  reasonWord,
  recordBestTime,
  removeCustomCase,
  resetProgress,
  shortLine,
  solvedIds,
  TASKS,
  type Case,
  type CaseResult,
  type DiffRow,
  type Task,
} from './tasks';
import { initFiles, type Picked } from './files';
import { buzz, flash, motionAllowed, play, setSoundEnabled, soundEnabled, spark } from './fx';
import { initLenses, closeLens } from './lenses';
import { closeLibrary, initLibrary, isLibraryOpen, openLibrary, type Draft } from './library';
import {
  addShard,
  closeHistory,
  initHistory,
  isHistoryOpen,
  type RunShard,
} from './history';
import { closeTools, initTools, isToolsOpen } from './snippets';
import { initPipeline, closePipeline } from './pipeline';
import './style.css';

type Stream = 'stdout' | 'stderr' | 'system';

type RunMessage = {
  type: 'run';
  code: string;
  stdin: string;
  language: Language;
  standard?: string;
};

type WorkerMessage =
  | { type: 'status'; status: 'loading' | 'busy' | 'ready' }
  | { type: 'output'; stream: Stream; text: string }
  | { type: 'done'; exitCode: number };

const C_STANDARDS = ['c89', 'c99', 'c11', 'c17', 'c23'];
const RUN_LIMIT_MS = 15_000;
const STORAGE_KEY = 'cpp-forge.state';
const ATTEMPTS_KEY = 'cpp-forge.attempts';
const HINT_AFTER = 3;
const LANG_KEY = 'cpp-forge.language';
const STDIN_KEY = 'cpp-forge.stdin-history';
const STDIN_HISTORY = 8;
const DETECT_KEY = 'cpp-forge.detect';
const FONT_KEY = 'cpp-forge.font';
const FONT_STEPS = [11.5, 12.5, 13.5, 15, 16.5, 18];
const DETECT_DELAY_MS = 800;
const SAVE_DELAY_MS = 400;
const DIFF_ROW_LIMIT = 24;

const forgeTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent' },
  '.cm-content': { caretColor: 'var(--mint)' },
  '.cm-gutters': { minWidth: '44px' },
});

const forgeHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword], color: 'var(--mint)' },
  { tag: [t.typeName, t.className, t.namespace], color: 'var(--line-text)' },
  { tag: [t.function(t.variableName), t.macroName], color: 'var(--hot)' },
  { tag: [t.string, t.special(t.string)], color: 'var(--ok)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--err)' },
  { tag: t.comment, class: 'tok-comment' },
  { tag: [t.operator, t.punctuation, t.separator], color: 'var(--muted)' },
  { tag: t.propertyName, color: 'var(--mint)' },
]);

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};

const languageSelect = $<HTMLSelectElement>('language');
const standardSelect = $<HTMLSelectElement>('standard');
const examplesSelect = $<HTMLSelectElement>('examples');
const stdinBox = $<HTMLTextAreaElement>('stdin');
const stdinHistoryEl = $<HTMLElement>('stdin-history');
const stdinToggle = $<HTMLButtonElement>('stdin-toggle');
const runButton = $<HTMLButtonElement>('run');
const stopButton = $<HTMLButtonElement>('stop');
const clearButton = $<HTMLButtonElement>('clear');
const shareButton = $<HTMLButtonElement>('share');
const consoleEl = $<HTMLPreElement>('console');
const statusEl = $<HTMLSpanElement>('status');
const metricsEl = $<HTMLSpanElement>('metrics');
const soundButton = $<HTMLButtonElement>('sound');
const editorHost = $<HTMLElement>('editor');
const outputPane = document.querySelector<HTMLElement>('.pane-output') ?? consoleEl.parentElement ?? consoleEl;
const workspace = $<HTMLElement>('workspace');
const toolbar = document.querySelector<HTMLElement>('.toolbar') ?? runButton.parentElement!;
const viewTabs = $<HTMLElement>('view-tabs');
const viewActions = $<HTMLElement>('view-actions');
const langGate = $<HTMLElement>('lang-gate');
const langOptions = $<HTMLElement>('lang-options');
const langChip = $<HTMLButtonElement>('lang-chip');
const autoDetectBox = $<HTMLInputElement>('auto-detect');
const shortcutsSheet = $<HTMLElement>('shortcuts');
const shortcutList = $<HTMLElement>('shortcut-list');
const shortcutsClose = $<HTMLButtonElement>('shortcuts-close');
const helpButton = $<HTMLButtonElement>('help');
const toastEl = $<HTMLElement>('toast');
const docStats = $<HTMLElement>('doc-stats');
const copyOutputButton = $<HTMLButtonElement>('copy-output');
const pipeButton = $<HTMLButtonElement>('pipe-output');
const keepButton = $<HTMLButtonElement>('keep-run');
const runDiffEl = $<HTMLElement>('run-diff');
const customCasesEl = $<HTMLElement>('custom-cases');
const customListEl = $<HTMLElement>('custom-list');
const customStdinBox = $<HTMLTextAreaElement>('custom-stdin');
const customExpectBox = $<HTMLTextAreaElement>('custom-expect');
const customAddButton = $<HTMLButtonElement>('custom-add');
const outlineButton = $<HTMLButtonElement>('outline');
const outlinePanel = $<HTMLElement>('outline-panel');
const inspectButton = $<HTMLButtonElement>('inspect');
const fontMinus = $<HTMLButtonElement>('font-minus');
const fontPlus = $<HTMLButtonElement>('font-plus');
const hintsEl = $<HTMLElement>('hints');
const tasksButton = $<HTMLButtonElement>('tasks');
const taskSheet = $<HTMLElement>('task-sheet');
const taskList = $<HTMLElement>('task-list');
const taskFlag = $<HTMLElement>('task-flag');
const taskDiffEl = $<HTMLElement>('task-diff');
const caseBoardEl = $<HTMLElement>('case-board');
const skinButton = $<HTMLButtonElement>('skin');
const focusButton = $<HTMLButtonElement>('focus');
const narrow = window.matchMedia('(max-width:760px), (max-height:500px)');
const touchScreen = window.matchMedia('(pointer: coarse)');

interface Pass {
  task: Task;
  /** Built-in cases or the visitor's own tests, in the order they are about to run. */
  items: Case[];
  index: number;
  results: CaseResult[];
  custom: boolean;
}

let toastTimer: number | undefined;
let detectTimer: number | undefined;
let saveTimer: number | undefined;
let fontIndex = Number(localStorage.getItem(FONT_KEY)) || 2;
let activeTask: Task | null = null;
/** When the open challenge was taken up; 0 means the clock is not running for anyone. */
let challengeClock = 0;
let lastStdout = '';
let keptOutput: string | null = null;
let lastCustomResults: CaseResult[] | null = null;
let outlineOpen = false;
let pass: Pass | null = null;
let capturing = false;
let capture = '';
let captureErr = '';
let restoring = true;

/** Mint ripple plus a soft click for every character the user types. */
function sparkAtCaret(update: ViewUpdate) {
  if (!motionAllowed()) return;
  // on a phone the caret hides behind the keyboard, so measuring it each keystroke buys nothing
  if (touchScreen.matches) {
    play('type');
    return;
  }
  const pos = update.state.selection.main.head;
  const box = update.view.dom.getBoundingClientRect();
  const caret = update.view.coordsAtPos(pos);
  if (!caret) return;
  const before = update.state.sliceDoc(Math.max(0, pos - 1), pos);
  spark(editorHost, caret.left - box.left, caret.top - box.top, /\s/.test(before) ? 'space' : 'type');
  play('type');
}

function onEditorUpdate(update: ViewUpdate) {
  if (!update.docChanged) return;
  if (capturing) abortQuietPass();
  updateDocStats();
  scheduleSave();
  if (update.transactions.some((tr) => tr.isUserEvent('input') || tr.isUserEvent('delete'))) {
    sparkAtCaret(update);
    scheduleDetection();
  }
  if (outlineOpen) scheduleOutline();
}

/**
 * The shapes a beginner reaches for ten times a day, offered as one word: `main` opens a whole program,
 * `forr` opens a range loop. Placeholders stay editable, so a snippet is a start, never a straitjacket.
 */
const FORGE_SNIPPETS: CompletionSource = (context): CompletionResult | null => {
  const word = context.matchBefore(/[A-Za-z#_][\w#]*/);
  if (!word && !context.explicit) return null;
  const at = word?.from ?? context.pos;
  const prefix = word?.text ?? '';
  const wanted = (label: string) => !prefix || label.startsWith(prefix);
  const options = [
    wanted('main') &&
      snippetCompletion('int main() {\n  $0\n}\n', {
        label: 'main',
        detail: 'a whole program',
        info: 'int main with the cursor inside',
        type: 'keyword',
      }),
    wanted('forr') &&
      snippetCompletion('for ($x : $items) {\n  $0\n}', {
        label: 'forr',
        detail: 'loop over a container',
        info: 'range-for: both names are placeholders you can still change',
        type: 'keyword',
      }),
    wanted('fors') &&
      snippetCompletion('for (int $i = 0; $i < $n; ++$i) {\n  $0\n}', {
        label: 'fors',
        detail: 'counted loop',
        type: 'keyword',
      }),
    wanted('inc') &&
      snippetCompletion('#include <$header>\n$0', {
        label: 'inc',
        detail: 'a header',
        info: '#include with the filename left for you to type',
        type: 'keyword',
      }),
    wanted('cout') &&
      snippetCompletion("std::cout << $value << '\\n';$0", {
        label: 'cout',
        detail: 'print a line',
        type: 'keyword',
      }),
    wanted('cin') &&
      snippetCompletion('std::cin >> $value;$0', {
        label: 'cin',
        detail: 'read a value',
        type: 'keyword',
      }),
    wanted('vec') &&
      snippetCompletion('std::vector<$int> $name;', {
        label: 'vec',
        detail: 'a growable array',
        info: 'needs #include <vector>',
        type: 'keyword',
      }),
    wanted('sort') &&
      snippetCompletion('std::sort($name.begin(), $name.end());$0', {
        label: 'sort',
        detail: 'sort a container',
        info: 'needs #include <algorithm>',
        type: 'keyword',
      }),
    wanted('ifelse') &&
      snippetCompletion('if ($cond) {\n  $0\n} else {\n\n}', {
        label: 'ifelse',
        detail: 'branch both ways',
        type: 'keyword',
      }),
  ].filter((item): item is Completion => Boolean(item));
  if (!options.length) return null;
  return { from: at, options, validFor: /^[A-Za-z#_][\w#]*$/ };
};

/** A short list of the names that carry the syntax — what the popup adds to the snippets. */
const FORGE_KEYWORDS = completeFromList([
  'alignas', 'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const', 'consteval', 'constexpr',
  'continue', 'decltype', 'default', 'delete', 'do', 'double', 'else', 'enum', 'explicit', 'extern',
  'false', 'float', 'for', 'friend', 'goto', 'if', 'inline', 'int', 'long', 'namespace', 'new', 'nullptr',
  'operator', 'override', 'private', 'protected', 'public', 'return', 'short', 'signed', 'size_t',
  'static', 'static_assert', 'std::cerr', 'std::cin', 'std::cout', 'std::endl', 'std::getline',
  'std::map', 'std::pair', 'std::sort', 'std::string', 'std::vector', 'struct', 'switch', 'template',
  'this', 'throw', 'true', 'try', 'typedef', 'union', 'unsigned', 'using', 'virtual', 'void', 'volatile', 'while',
]);

function makeEditorState() {
  return EditorState.create({
    doc: '',
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      foldGutter(),
      history(),
      drawSelection(),
      dropCursor(),
      rectangularSelection(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      autocompletion({ override: [FORGE_SNIPPETS, FORGE_KEYWORDS] }),
      cpp(),
      search(),
      highlightSelectionMatches(),
      syntaxHighlighting(forgeHighlight),
      EditorView.lineWrapping,
      forgeTheme,
      EditorView.updateListener.of(onEditorUpdate),
      keymap.of([
        ...searchKeymap,
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        ...completionKeymap,
        { key: 'Tab', run: nextSnippetField },
        { key: 'Shift-Tab', run: prevSnippetField },
        indentWithTab,
      ]),
    ],
  });
}

const editorView = new EditorView({
  state: makeEditorState(),
  parent: $('editor'),
});

// ---------- console ----------

let lastBlock: { stream: Stream; el: HTMLSpanElement } | null = null;
let scrollQueued = false;

/** Browsers read scrollTop as a layout flush; one rAF-coalesced follow serves a flood of chunks. */
function followConsole() {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => {
    scrollQueued = false;
    consoleEl.scrollTop = consoleEl.scrollHeight;
  });
}

function writeLine(stream: Stream, text: string, done = false) {
  if (!text) return;
  if (!lastBlock || lastBlock.stream !== stream) {
    const el = document.createElement('span');
    el.className = `line-${stream}`;
    consoleEl.appendChild(el);
    lastBlock = { stream, el };
  }
  lastBlock.el.textContent += text;
  if (stream === 'stdout') lastStdout += text;
  if (done) lastBlock.el.classList.add('done');
  followConsole();
}

function clearConsole() {
  consoleEl.textContent = '';
  lastBlock = null;
  lastStdout = '';
  hintsEl.hidden = true;
  hintsEl.textContent = '';
  errorSpots = [];
  errorCursor = 0;
  stepEl = null;
  metricsEl.textContent = '';
  hideTaskDiff();
  hideCaseBoard();
  hideRunDiff();
}

function setStatus(state: string, label: string) {
  statusEl.dataset.state = state;
  statusEl.textContent = label;
  document.body.dataset.phase = state;
}

// ---------- language layer, gate, toast ----------

const SHORTCUTS: [string, string][] = [
  ['Ctrl+Enter', 'compile and run'],
  ['Esc', 'stop the program, close an overlay'],
  ['Ctrl+F', 'find inside the buffer'],
  ['Ctrl+S', 'save the buffer to disk'],
  ['Ctrl+Space', 'the snippet and keyword list'],
  ['F8', 'caret to the next error'],
  ['Ctrl+/', 'this list'],
  ['Ctrl+.', 'how it compiles'],
  ['Ctrl+M', 'memory lens'],
  ['Ctrl+O', 'the -O0…-O3 ladder'],
  ['Ctrl+J', 'challenges'],
  ['Ctrl+K', 'saved sketches'],
  ['Ctrl+B', 'explain on or off'],
  ['Ctrl+L', 'clear the output'],
];

function toast(text: string, ms = 2400) {
  toastEl.textContent = text;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('is-visible'), ms);
}

function openSheet(sheet: HTMLElement) {
  sheet.hidden = false;
}

function closeSheet(sheet: HTMLElement) {
  sheet.hidden = true;
}

function closeSheets() {
  closeSheet(langGate);
  closeSheet(shortcutsSheet);
  closeSheet(taskSheet);
  closeLibrary();
  closeHistory();
  closeTools();
}

function anySheetOpen() {
  return (
    !langGate.hidden ||
    !shortcutsSheet.hidden ||
    !taskSheet.hidden ||
    isLibraryOpen() ||
    isHistoryOpen() ||
    isToolsOpen()
  );
}

/** The chip in the header always says which compiler the current buffer would get. */
function badgeText(): string {
  const info = languageInfo(currentLanguage());
  if (!info.runnable) return `${info.label} · runtime planned`;
  if (info.id === 'c') return `Clang 21 · ${standardSelect.value.toUpperCase()}`;
  return 'Clang 21 · C++20';
}

function buildLanguageSelect() {
  languageSelect.innerHTML = '';
  for (const info of LANGUAGES) {
    const option = document.createElement('option');
    option.value = info.id;
    option.textContent = info.runnable ? info.label : `${info.label} (soon)`;
    languageSelect.appendChild(option);
  }
}

/** The picker only ever offers snippets that compile in the language on screen. */
function buildExampleOptions() {
  const info = languageInfo(currentLanguage());
  examplesSelect.innerHTML = '';
  const placeholder = document.createElement('option');
  const snippets = EXAMPLES.filter((item) => item.language === info.id);
  placeholder.value = '';
  placeholder.textContent = snippets.length ? 'load example…' : `no ${info.label} snippets yet`;
  examplesSelect.appendChild(placeholder);
  examplesSelect.disabled = snippets.length === 0;
  for (const example of snippets) {
    const option = document.createElement('option');
    option.value = example.id;
    option.textContent = example.label;
    examplesSelect.appendChild(option);
  }
}

function setLanguage(next: Language, notify = false) {
  languageSelect.value = next;
  syncStandardSelect();
  buildExampleOptions();
  const info = languageInfo(next);
  langChip.textContent = badgeText();
  langChip.classList.toggle('is-soon', !info.runnable);
  runButton.disabled = !info.runnable && !busy;
  inspectButton.disabled = !info.runnable;
  $<HTMLButtonElement>('memory').disabled = !info.runnable;
  $<HTMLButtonElement>('compare').disabled = !info.runnable;
  if (!info.runnable) closeLens();
  inspectButton.title = info.runnable
    ? 'Show how clang turns this file into wasm'
    : `${info.label} is not compiled by clang, so the pipeline has nothing to show`;
  runButton.title = info.runnable
    ? 'Compile and run (Ctrl+Enter)'
    : `${info.label} is recognised, but this build has no ${info.label} compiler yet`;
  localStorage.setItem(LANG_KEY, next);
  updateDocStats();
  if (notify) toast(`${info.label} — ${info.blurb}`);
  persist();
}

function scheduleDetection() {
  if (!autoDetectBox.checked) return;
  clearTimeout(detectTimer);
  detectTimer = window.setTimeout(detectFromBuffer, DETECT_DELAY_MS);
}

function detectFromBuffer() {
  if (!autoDetectBox.checked) return;
  const found = detectLanguage(editorView.state.doc.toString());
  if (!found || found === currentLanguage()) return;
  setLanguage(found, true);
  writeLine('system', `Language switched to ${languageInfo(found).label} — recognised from the code.\n`);
}

function renderLanguageOptions() {
  langOptions.innerHTML = '';
  for (const info of LANGUAGES) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'lang-option';
    card.dataset.lang = info.id;
    card.innerHTML = `<strong>${info.label}</strong><span>${info.blurb}</span><code>${info.toolchain}</code>`;
    card.addEventListener('click', () => {
      setLanguage(info.id);
      closeSheet(langGate);
      const example = EXAMPLES.find((item) => item.language === info.id);
      if (example && !editorView.state.doc.toString().trim()) loadExample(example);
      editorView.focus();
    });
    langOptions.appendChild(card);
  }
}

// ---------- panes, font size, output helpers ----------

function setView(view: 'editor' | 'output') {
  workspace.dataset.view = view;
  for (const tab of viewTabs.querySelectorAll<HTMLElement>('.view-tab')) {
    const active = tab.dataset.view === view;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
}

/** Run and Stop have exactly one DOM node each; on phones that node lives in the bottom bar. */
function relocateActions() {
  (narrow.matches ? viewActions : toolbar).append(runButton, stopButton);
}

function applyFontSize() {
  fontIndex = Math.min(FONT_STEPS.length - 1, Math.max(0, fontIndex));
  document.documentElement.style.setProperty('--editor-size', `${FONT_STEPS[fontIndex]}px`);
  localStorage.setItem(FONT_KEY, String(fontIndex));
  fontMinus.disabled = fontIndex === 0;
  fontPlus.disabled = fontIndex === FONT_STEPS.length - 1;
}

// One encoder for the whole app: allocating it per keystroke is pure waste.
const byteEncoder = new TextEncoder();

function updateDocStats() {
  const doc = editorView.state.doc;
  const text = doc.toString();
  const bytes = byteEncoder.encode(text).length;
  docStats.textContent = `${doc.lines} lines · ${text.length} chars · ${bytes} bytes · ${languageInfo(currentLanguage()).file}`;
}

function renderShortcuts() {
  shortcutList.innerHTML = '';
  for (const [keys, label] of SHORTCUTS) {
    const item = document.createElement('li');
    const text = document.createElement('span');
    text.textContent = label;
    const kbd = document.createElement('kbd');
    kbd.textContent = keys;
    item.append(text, kbd);
    shortcutList.appendChild(item);
  }
}

function copyOutput() {
  const text = consoleEl.innerText || consoleEl.textContent || '';
  if (!text.trim()) {
    toast('nothing to copy yet — press Run first');
    return;
  }
  if (!navigator.clipboard) {
    toast('the browser blocked the clipboard — select the text instead');
    return;
  }
  navigator.clipboard
    .writeText(text)
    .then(() => {
      toast('output copied');
      play('copy');
    })
    .catch(() => toast('the browser blocked the clipboard — select the text instead'));
}

function openShortcuts() {
  renderShortcuts();
  openSheet(shortcutsSheet);
}

/** One program's answer is often the next one's question: the last stdout becomes the input box. */
function pipeOutputToStdin() {
  if (!lastStdout.trim()) {
    toast('there is no output to feed yet — press Run first');
    return;
  }
  stdinBox.value = lastStdout;
  toggleStdin(true);
  toast('the last output is now the input — Run to feed it back');
  play('copy');
  persist();
}

/**
 * The way back for a file that came from the disk, and for anything else: the buffer leaves the tab as
 * a plain source file named for the language on screen, a task keeping its own slug.
 */
function saveFile() {
  const code = editorView.state.doc.toString();
  if (!code.trim()) {
    toast('the editor is empty — nothing to save');
    return;
  }
  const file = languageInfo(currentLanguage()).file;
  const fileName = activeTask ? `${activeTask.id}${file.slice(file.indexOf('.'))}` : file;
  const url = URL.createObjectURL(new Blob([code], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  // Safari only honours a programmatic click on an anchor that is actually in the document.
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  toast(`wrote ${fileName} to your downloads`);
  play('copy');
}

// ---------- challenges ----------

function renderTaskList() {
  const solved = solvedIds();
  const counts = attemptCounts();
  const times = bestTimes();
  syncTasksButton(solved.length);
  taskList.textContent = '';
  const progress = document.createElement('p');
  progress.className = 'task-progress';
  progress.textContent = `${solved.length} / ${TASKS.length} solved on this device`;
  taskList.appendChild(progress);
  for (const task of TASKS) {
    const done = solved.includes(task.id);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'task-item';
    card.dataset.task = task.id;
    card.classList.toggle('is-solved', done);
    const title = document.createElement('strong');
    title.textContent = `${done ? '✓ ' : ''}${task.title}`;
    const brief = document.createElement('span');
    brief.textContent = task.brief;
    const meta = document.createElement('code');
    const tries = done ? 0 : counts[task.id] ?? 0;
    const best = times[task.id];
    meta.textContent = `${task.language.toUpperCase()} · ${checkWord(task.cases.length)}${best ? ` · best ${formatDuration(best)}` : ''}${tries ? ` · ${tries} ${tries === 1 ? 'try' : 'tries'}` : ''}`;
    card.append(title, brief, meta);
    card.addEventListener('click', () => startTask(task));
    taskList.appendChild(card);
  }
  addResetButton();
}

let resetArmed = false;

/** Clearing the board is one thing a visitor should not do by accident: it arms first, clears on the second press. */
function addResetButton(): void {
  const solvedOnDevice = solvedIds().length;
  const counts = attemptCounts();
  const suffered = TASKS.reduce((total, task) => total + (counts[task.id] ? 1 : 0), 0);
  if (!solvedOnDevice && !suffered) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'task-reset';
  button.textContent = resetArmed ? 'press again — this clears every tick and try on this device' : 'start over';
  button.addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      button.textContent = 'press again — this clears every tick and try on this device';
      window.setTimeout(() => {
        resetArmed = false;
        if (!taskSheet.hidden) renderTaskList();
      }, 5000);
      return;
    }
    resetArmed = false;
    resetProgress();
    renderTaskList();
    toast(`the board is empty again — ${TASKS.length} open challenges`);
  });
  taskList.appendChild(button);
}

/** The header button keeps the tally, so the board reports its state without being opened. */
function syncTasksButton(solvedCount: number): void {
  tasksButton.textContent = solvedCount ? `challenges ${solvedCount}/${TASKS.length}` : 'challenges';
}

/**
 * A run still burning against a program the visitor has left behind must end before a new buffer is
 * installed — otherwise its verdict would be judged against whichever challenge is open when it lands.
 */
function haltRunningWork(): void {
  if (!busy) return;
  abortQuietPass();
  if (!busy) return;
  clearTimeout(runDeadline ?? undefined);
  runDeadline = null;
  worker?.terminate();
  worker = null;
  endRun('idle', 'stopped', false);
}

function startTask(task: Task) {
  haltRunningWork();
  activeTask = task;
  challengeClock = performance.now();
  closeSheet(taskSheet);
  setLanguage(task.language);
  editorView.dispatch({
    changes: { from: 0, to: editorView.state.doc.length, insert: task.starter },
  });
  stdinBox.value = task.cases[0].stdin ?? '';
  toggleStdin(Boolean(task.cases[0].stdin));
  clearConsole();
  hideCaseBoard();
  hideTaskDiff();
  forgetRunContext();
  taskFlag.hidden = false;
  taskFlag.innerHTML = '';
  const label = document.createElement('b');
  label.textContent = task.title;
  taskFlag.append(label, document.createTextNode(` — ${task.brief}`));
  const extra = task.cases.length - 1;
  writeLine(
    'system',
    extra === 0
      ? `Challenge “${task.title}”. One input, one answer: press Run and the console is checked line by line.\n`
      : `Challenge “${task.title}”. The first input is in the box; when its answer is right, the same program is run again on ${extra} more ${extra === 1 ? 'input' : 'inputs'}.\n`,
  );
  if (narrow.matches) setView('editor');
  editorView.focus();
  persist();
}

function showTasks() {
  renderTaskList();
  openSheet(taskSheet);
}

// ---------- worker ----------

let worker: Worker | null = null;
let busy = false;
let runDeadline: number | null = null;
let compileStartedAt = 0;
let runStartedAt = 0;
let programStarted = false;

function workerUrl(): string {
  return new URL('engine/clang-worker.mjs', document.baseURI).href;
}

function createWorker(): Worker {
  const w = new Worker(workerUrl(), { type: 'module', name: 'clang' });
  w.addEventListener('message', (event: MessageEvent<WorkerMessage>) => onWorkerMessage(event.data));
  w.addEventListener('error', (event) => {
    writeLine('stderr', `Could not start the compiler: ${event.message}\n`);
    // A dead worker can never answer the quiet checks it was mid-way through; leave no ghost pass
    // behind, or the next run would feed its output into a capture nobody is reading.
    pass = null;
    capturing = false;
    lastCustomResults = null;
    renderCustomList();
    endRun('fail', 'failed', true);
  });
  return w;
}

function onWorkerMessage(message: WorkerMessage) {
  switch (message.type) {
    case 'status': {
      const label = capturing && pass ? `${caseTitle(pass, pass.index)} · ` : '';
      if (message.status === 'loading') setStatus('loading', `${label}downloading toolchain…`);
      if (message.status === 'busy') setStatus('compiling', `${label}compiling…`);
      if (message.status === 'ready') {
        programStarted = true;
        runStartedAt = performance.now();
        setStatus('running', `${label}running`);
        if (!capturing) armRunLimit();
      }
      break;
    }
    case 'output':
      // A quiet check is measured, not shown: nothing from it reaches the console.
      if (capturing) {
        if (message.stream === 'stdout') capture += message.text;
        if (message.stream === 'stderr') captureErr += message.text;
      } else {
        writeLine(message.stream, message.text);
      }
      break;
    case 'done':
      reportExit(message.exitCode);
      break;
  }
}

function armRunLimit() {
  clearTimeout(runDeadline ?? undefined);
  runDeadline = window.setTimeout(() => {
    if (capturing && pass) {
      timeoutPass(pass);
      return;
    }
    writeLine('system', `Stopped after ${RUN_LIMIT_MS / 1000}s — the program is still running.\n`);
    flash(outputPane, 'is-shake', 600);
    play('err');
    endRun('fail', 'timed out', true);
  }, RUN_LIMIT_MS);
}

function reportExit(exitCode: number) {
  // A quiet check ends here rather than in the ordinary feedback below.
  if (capturing && pass) {
    recordCase(pass, exitCode);
    return;
  }
  const now = performance.now();
  // A failed compile never reaches 'ready', so all of the elapsed time belongs to the compiler.
  metricsEl.textContent = programStarted
    ? `compile ${formatMs(runStartedAt - compileStartedAt)} · run ${formatMs(now - runStartedAt)} · exit ${exitCode}`
    : `compile ${formatMs(now - compileStartedAt)} · exit ${exitCode}`;
  flash(metricsEl, 'is-flash');
  if (exitCode === 0) {
    // A task owns the rest of the feedback: the first check may only be the beginning of the pass.
    if (checkTask()) return;
    flash(outputPane, 'is-bloom', 900);
    play('ok');
    buzz(35);
    if (keptOutput !== null) {
      if (keptOutput === lastStdout) {
        writeLine('system', 'byte for byte the same as the pinned run.\n');
      } else {
        writeLine('system', 'this run differs from the pinned one — press “keep run” to see the diff.\n');
      }
    }
  } else {
    flash(outputPane, 'is-shake', 600);
    play('err');
    buzz([25, 45, 25]);
    showHints(consoleEl.textContent ?? '');
  }
  endRun(exitCode === 0 ? 'ok' : 'fail', exitCode === 0 ? 'done' : `exit ${exitCode}`, false);
}

/** Plain words under the diagnostics, one card per kind of problem rather than one per run. */
function showHints(text: string) {
  errorSpots = errorPositions(text);
  errorCursor = 0;
  const { groups, hidden } = explainErrors(text);
  hintsEl.textContent = '';
  if (!groups.length) {
    hintsEl.hidden = true;
    return;
  }
  for (const group of groups) {
    const card = document.createElement('div');
    card.className = 'hint';
    const shown = group.count > 1 ? `${group.line}  ×${group.count}` : group.line;
    let line: HTMLElement;
    const at = errorPosition(group.line);
    if (at) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'hint-line';
      jump.textContent = shown;
      jump.setAttribute('aria-label', `caret to line ${at.row}, column ${at.column}`);
      jump.addEventListener('click', () => jumpTo(at));
      line = jump;
    } else {
      const plain = document.createElement('b');
      plain.textContent = shown;
      plain.title = group.line;
      line = plain;
    }
    card.append(line, document.createTextNode(group.hint));
    hintsEl.appendChild(card);
  }
  if (hidden) {
    const more = document.createElement('p');
    more.className = 'hint-more';
    more.textContent = `+ ${hidden} further ${hidden === 1 ? 'kind' : 'kinds'} of problem — clear these first, the rest usually fall with them`;
    hintsEl.appendChild(more);
  }
  if (errorSpots.length > 1) hintsEl.appendChild(stepButton());
  hintsEl.hidden = false;
}

let errorSpots: Array<{ row: number; column: number }> = [];
let errorCursor = 0;
let stepEl: HTMLButtonElement | null = null;

/** The card header of the stepper: which stop of the walk is coming next, not which was last made. */
function stepLabel(): string {
  const upcoming = (errorCursor % errorSpots.length) + 1;
  return `caret to error ${upcoming} of ${errorSpots.length} · F8`;
}

function stepButton(): HTMLButtonElement {
  if (!stepEl) {
    stepEl = Object.assign(document.createElement('button'), { type: 'button', className: 'hint-step' });
    stepEl.addEventListener('click', cycleError);
  }
  stepEl.textContent = stepLabel();
  return stepEl;
}

/** F8 walks the errors in the order clang told them, wrapping when the list runs out. */
function cycleError() {
  if (!errorSpots.length) {
    toast('no error on the board to walk — fix these and run again');
    return;
  }
  jumpTo(errorSpots[errorCursor % errorSpots.length]);
  errorCursor += 1;
  if (stepEl && !stepEl.hidden) stepEl.textContent = stepLabel();
}

/** clang hands over an address and nothing else; this is the one click that turns it into a caret. */
function jumpTo({ row, column }: { row: number; column: number }) {
  const doc = editorView.state.doc;
  const line = doc.line(Math.min(Math.max(1, row), doc.lines));
  const at = Math.min(line.from + column - 1, line.to);
  if (narrow.matches) setView('editor');
  editorView.dispatch({
    selection: { anchor: at },
    effects: EditorView.scrollIntoView(at, { y: 'center' }),
  });
  editorView.focus();
  const here = doc.lineAt(at);
  toast(`caret on line ${here.number}, column ${at - here.from + 1}`, 1400);
}

const checkTitle = (index: number, total: number): string => `check ${index + 1} of ${total}`;

/** The quiet runs speak of checks or of your own tests, and the labels must not blur the two. */
function caseTitle(p: Pass, index: number): string {
  return p.custom ? `your test ${index + 1} of ${p.items.length}` : checkTitle(index, p.items.length);
}

/**
 * The run the visitor asked for ended cleanly, so the input in the box has just been tried: that is the
 * first check. When it agrees and the task has more inputs, the rest run one after another without
 * painting anything, because an answer that only fits the example in the brief is not an answer.
 */
function checkTask(): boolean {
  if (!activeTask) return false;
  const task = activeTask;
  const first: CaseResult = {
    index: 0,
    stdin: stdinBox.value,
    expect: task.cases[0].expect,
    got: lastStdout,
    ok: caseMatches(task.cases[0], lastStdout),
    why: 'wrong',
  };
  if (!first.ok || task.cases.length === 1) {
    finishChecks(task, [first], false);
    return true;
  }
  pass = { task, items: task.cases, index: 1, results: [first], custom: false };
  verifyCase(pass, 1);
  return true;
}

/** One more check of the same task: the same buffer, a different input, nothing shown but the status. */
function verifyCase(p: Pass, index: number): void {
  const item = p.items[index];
  capturing = true;
  capture = '';
  captureErr = '';
  armRunLimit();
  setStatus('loading', `${caseTitle(p, index)}…`);
  worker ??= createWorker();
  const message: RunMessage = {
    type: 'run',
    code: editorView.state.doc.toString(),
    stdin: item.stdin ?? '',
    language: p.task.language,
  };
  if (message.language === 'c') message.standard = standardSelect.value;
  worker.postMessage(message);
}

/** A quiet run ended; record what it printed, then go on to the next input or close the pass. */
function recordCase(p: Pass, exitCode: number): void {
  const item = p.items[p.index];
  capturing = false;
  const crashed = exitCode !== 0;
  const ok = !crashed && caseMatches(item, capture);
  const why: CaseResult['why'] = crashed ? 'exit' : 'wrong';
  p.results.push({ index: p.index, stdin: item.stdin ?? '', expect: item.expect, got: capture, ok, why });
  writeLine('system', `${caseTitle(p, p.index)}: ${ok ? 'agreed' : `no — ${reasonWord(why)}`}\n`);
  if (crashed) {
    writeLine('stderr', captureErr);
    finishChecks(p.task, p.results, p.custom);
    return;
  }
  p.index += 1;
  if (p.index < p.items.length) verifyCase(p, p.index);
  else finishChecks(p.task, p.results, p.custom);
}

/** The program outlived its limit while a pass was running: the worker is gone, so the pass ends here. */
function timeoutPass(p: Pass): void {
  capturing = false;
  clearTimeout(runDeadline ?? undefined);
  runDeadline = null;
  worker?.terminate();
  worker = null;
  const item = p.items[p.index];
  p.results.push({ index: p.index, stdin: item.stdin ?? '', expect: item.expect, got: capture, ok: false, why: 'timeout' });
  writeLine('system', `${caseTitle(p, p.index)} — still running after ${RUN_LIMIT_MS / 1000}s\n`);
  finishChecks(p.task, p.results, p.custom);
}

/** Every check that got an answer is known; say what they say, once, together. */
function finishChecks(task: Task, results: CaseResult[], custom: boolean): void {
  pass = null;
  capturing = false;
  if (custom) {
    finishCustomChecks(results);
    return;
  }
  const total = task.cases.length;
  const wrong = results.find((row) => !row.ok);
  if (!wrong) {
    hideTaskDiff();
    showCaseBoard(task, results, -1, 0);
    forgetFailures(task.id);
    const firstTime = markSolved(task.id);
    // The clock only runs while a challenge was taken up from the board; a restored sketch earns no time.
    const taken = challengeClock ? (performance.now() - challengeClock) / 1000 : 0;
    const beat = taken > 0 && recordBestTime(task.id, taken);
    renderTaskList();
    flash(outputPane, 'is-bloom', 900);
    flash(taskFlag, 'is-flash');
    play('ok');
    buzz(35);
    if (firstTime) {
      toast(`solved — ${task.title}, ${checkWord(total)} agreed${beat ? ` in ${formatDuration(taken)}` : ''}`);
    } else {
      toast(beat ? `faster now — ${formatDuration(taken)} on ${task.title}` : `still correct — ${checkWord(total)} agreed`);
    }
    const customs: Case[] = customCases(task.id);
    if (customs.length) {
      // The tick is earned; the visitor's own tests run on top of it, quietly, and gate nothing.
      writeLine('system', `built-in checks agreed — running your own ${checkWord(customs.length)} now\n`);
      busy = true;
      runButton.disabled = true;
      stopButton.disabled = false;
      pass = { task, items: customs, index: 0, results: [], custom: true };
      verifyCase(pass, 0);
      return;
    }
    endRun('ok', 'done', false);
    return;
  }
  const tries = noteFailure(task.id);
  // The answer on screen just failed a hidden check, so whatever the visitor's own tests decided was
  // about the previous program; their marks go blank with it.
  lastCustomResults = null;
  renderCustomList();
  endRun('fail', `${checkTitle(wrong.index, total)} · ${reasonWord(wrong.why)}`, false);
  showCaseBoard(task, results, wrong.index, tries);
  showCaseDiff(task, wrong, tries);
  flash(outputPane, 'is-shake', 600);
  play('err');
  buzz([25, 45, 25]);
  toast(`${checkTitle(wrong.index, total)} says no — the board under the console lists every input it tried`);
}

/** The quiet pass over the visitor's own tests is over; say where each one landed, without touching the tick. */
function finishCustomChecks(results: CaseResult[]): void {
  lastCustomResults = results;
  renderCustomList();
  const wrong = results.find((row) => !row.ok);
  if (!wrong) {
    endRun('ok', 'your tests agreed', false);
    writeLine('system', `your own tests: all ${checkWord(results.length)} agreed on top of the solved task\n`);
    flash(customCasesEl, 'is-flash');
    play('ok');
    toast(`your tests agree — ${checkWord(results.length)} on top of the solved task`);
    return;
  }
  endRun('fail', `your test ${wrong.index + 1} · ${reasonWord(wrong.why)}`, false);
  const detail =
    wrong.why === 'wrong'
      ? `wanted “${shortLine(wrong.expect)}”, got “${shortLine(wrong.got)}”`
      : reasonWord(wrong.why);
  writeLine('system', `your test ${wrong.index + 1} of ${results.length} says no — ${detail}. The task itself is solved; this is the edge you distrusted.\n`);
  flash(customCasesEl, 'is-shake', 600);
  play('err');
  toast(`your test ${wrong.index + 1} says no — the row in “your own tests” turned red`);
}

/** The buffer becomes a different program: the pinned run and the last test verdicts no longer apply. */
function forgetRunContext() {
  keptOutput = null;
  lastCustomResults = null;
  syncKeepButton();
  renderCustomList();
}

/**
 * A quiet check was promised against the program that existed when Run was pressed. If the buffer is
 * replaced mid-pass — by typing or by opening something — the remaining checks would judge a program
 * nobody ran, so the pass ends where the change happens.
 */
function abortQuietPass(): void {
  if (!pass) return;
  pass = null;
  capturing = false;
  clearTimeout(runDeadline ?? undefined);
  runDeadline = null;
  worker?.terminate();
  worker = null;
  writeLine('system', 'The quiet checks end here — the program changed while one was still running.\n');
  forgetRunContext();
  endRun('idle', 'stopped', false);
}

/** While something is pinned the button admits it; otherwise the state hides inside variables. */
function syncKeepButton(): void {
  keepButton.classList.toggle('is-pinned', keptOutput !== null);
  keepButton.textContent = keptOutput === null ? 'keep run' : 'run pinned';
}

/**
 * One button, two jobs: the first press after a run pins its output, the next press opens the
 * line-by-line distance between the pinned run and whatever the buffer prints now. Experiments with
 * -O levels and refactors stop being "look, it printed something different" and become a diff.
 */
function keepOrCompare() {
  if (!lastStdout.trim()) {
    toast('nothing to keep yet — press Run first');
    return;
  }
  if (keptOutput === null) {
    keptOutput = lastStdout;
    syncKeepButton();
    toast('this run is pinned — press “keep run” again after the next one to compare');
    play('copy');
    return;
  }
  renderRunDiff();
}

function hideRunDiff() {
  runDiffEl.hidden = true;
  runDiffEl.textContent = '';
}

function renderRunDiff() {
  if (keptOutput === null) return;
  const rows = diffOutput(keptOutput, lastStdout);
  const first = firstDifference(rows);
  runDiffEl.textContent = '';

  const head = document.createElement('p');
  head.className = 'task-diff-head';
  head.append(document.createTextNode(first ? 'kept run versus this run' : 'kept run versus this run — every line matches'));
  const release = document.createElement('button');
  release.type = 'button';
  release.className = 'run-diff-release';
  release.textContent = 'release the pinned run';
  release.addEventListener('click', () => {
    keptOutput = null;
    syncKeepButton();
    hideRunDiff();
    toast('the pinned run is released');
  });
  head.appendChild(release);
  runDiffEl.appendChild(head);

  const which = document.createElement('p');
  which.className = 'task-diff-which';
  which.textContent = first
    ? `first difference on line ${first.line}: the kept run printed “${first.expected || 'nothing'}”, this run prints “${first.actual || 'nothing'}”`
    : 'the two runs print the same lines';
  runDiffEl.appendChild(which);

  const grid = document.createElement('div');
  grid.className = 'task-diff-grid';
  grid.append(diffCell('no', null, '#'), diffCell('want', null, 'kept'), diffCell('got', null, 'this run'));
  for (const row of rows.slice(0, DIFF_ROW_LIMIT)) {
    grid.append(
      diffCell('no', row, String(row.line)),
      diffCell('want', row, row.expected || '·'),
      diffCell('got', row, row.actual || '·'),
    );
  }
  runDiffEl.appendChild(grid);

  if (rows.length > DIFF_ROW_LIMIT) {
    const more = document.createElement('p');
    more.className = 'task-diff-more';
    more.textContent = `+ ${rows.length - DIFF_ROW_LIMIT} further lines`;
    runDiffEl.appendChild(more);
  }

  runDiffEl.hidden = false;
  flash(runDiffEl, 'is-flash');
}

/**
 * The visitor's test list for the task on screen: what it asked for, what it decided last time, and a
 * way to forget one. It lives as long as the task is the active one.
 */
function renderCustomList(): void {
  const task = activeTask;
  if (!task) {
    customCasesEl.hidden = true;
    return;
  }
  const items = customCases(task.id);
  customListEl.textContent = '';
  items.forEach((item, index) => {
    const result = lastCustomResults?.find((row) => row.index === index);
    const row = document.createElement('div');
    row.className = `custom-row${result ? (result.ok ? ' is-pass' : ' is-fail') : ''}`;
    const mark = document.createElement('b');
    mark.textContent = result ? (result.ok ? 'yes' : 'no') : '·';
    const text = document.createElement('span');
    text.className = 'custom-text';
    text.textContent = `${item.stdin.trim() ? `input “${shortLine(item.stdin)}”` : 'no input'} → want “${shortLine(item.expect)}”`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'custom-del';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', `remove your test ${index + 1}`);
    remove.addEventListener('click', () => {
      removeCustomCase(task.id, index);
      lastCustomResults = null;
      renderCustomList();
      toast(`test ${index + 1} removed`);
    });
    row.append(mark, text, remove);
    customListEl.appendChild(row);
  });
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'custom-empty';
    empty.textContent = 'no tests yet — add the edge case the brief forgot';
    customListEl.appendChild(empty);
  }
  customCasesEl.hidden = false;
}

// ---------- outline ----------

let outlineTimer: number | undefined;

/** Typing redraws the panel once the hand pauses, not on every keystroke that shifts a name. */
function scheduleOutline(): void {
  window.clearTimeout(outlineTimer);
  outlineTimer = window.setTimeout(renderOutline, 250);
}

const OUTLINE_SKIP = new Set(['if', 'for', 'while', 'switch', 'return', 'else', 'do', 'catch', 'sizeof', 'case', 'delete', 'throw']);
const CLASS_LINE = /^\s*(?:template\s*<[^>]*>\s*)?(class|struct)\s+([A-Za-z_]\w*)/;
const FUNC_LINE =
  /^\s*(?:static\s+|inline\s+|constexpr\s+|consteval\s+|virtual\s+|explicit\s+)*(?:[A-Za-z_][\w:<>,*&\s]*?\s)?([A-Za-z_]\w*)\s*\([^();]*\)\s*(?:const\s*)?(?:noexcept\s*)?(?:->[^{]+)?\{\s*$/;

/** Names that open a block are worth a door; the walk is line-based, so it never misreads indentation. */
function outlineEntries(): Array<{ label: string; line: number; kind: 'type' | 'func' }> {
  const doc = editorView.state.doc;
  const out: Array<{ label: string; line: number; kind: 'type' | 'func' }> = [];
  const cap = Math.min(doc.lines, 4000);
  for (let n = 1; n <= cap && out.length < 60; n += 1) {
    const raw = doc.line(n).text;
    const flat = raw.trimStart();
    if (!flat || flat.startsWith('//') || flat.startsWith('*')) continue;
    const cls = CLASS_LINE.exec(raw);
    if (cls) {
      out.push({ label: `${cls[1]} ${cls[2]}`, line: n, kind: 'type' });
      continue;
    }
    const fn = FUNC_LINE.exec(raw);
    if (fn && !OUTLINE_SKIP.has(fn[1])) out.push({ label: `${fn[1]}()`, line: n, kind: 'func' });
  }
  return out;
}

function renderOutline() {
  const entries = outlineEntries();
  outlinePanel.textContent = '';
  if (!entries.length) {
    const empty = document.createElement('p');
    empty.className = 'outline-empty';
    empty.textContent = 'nothing here reads as a function or a class yet';
    outlinePanel.appendChild(empty);
    return;
  }
  for (const entry of entries) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'outline-row';
    row.dataset.kind = entry.kind;
    const name = document.createElement('b');
    name.textContent = entry.label;
    const at = document.createElement('code');
    at.textContent = `line ${entry.line}`;
    row.append(name, at);
    row.addEventListener('click', () => jumpTo({ row: entry.line, column: 1 }));
    outlinePanel.appendChild(row);
  }
}

function hideCaseBoard(): void {
  caseBoardEl.hidden = true;
  caseBoardEl.textContent = '';
}

/**
 * The scoreboard: every input the program was tried against and what came back. One row per check, and
 * a row is a button, so the line-by-line panel below can be moved to any of them.
 */
function showCaseBoard(task: Task, results: CaseResult[], active: number, tries: number): void {
  caseBoardEl.textContent = '';
  const passed = results.filter((row) => row.ok).length;
  const total = task.cases.length;
  const title = document.createElement('p');
  title.className = 'case-title';
  title.textContent =
    results.length < total
      ? `${passed} of ${checkWord(total)} agreed — the pass stopped early, ${total - results.length} skipped`
      : `${passed} of ${checkWord(total)} agreed`;
  caseBoardEl.appendChild(title);
  for (const row of results) {
    const line = document.createElement('button');
    line.type = 'button';
    line.className = `case-row ${row.ok ? 'is-pass' : 'is-fail'}`;
    if (row.index === active) line.setAttribute('aria-current', 'true');
    const mark = document.createElement('b');
    mark.textContent = row.ok ? 'yes' : 'no';
    const input = document.createElement('span');
    input.className = 'case-in';
    input.textContent = row.stdin.trim() ? `input “${shortLine(row.stdin)}”` : 'no input';
    const answer = document.createElement('code');
    answer.textContent = row.ok ? shortLine(row.expect) : `wanted “${shortLine(row.expect)}”, got “${shortLine(row.got)}”`;
    if (row.why === 'timeout') answer.textContent = 'the program never stopped';
    if (row.why === 'exit') answer.textContent = 'the program stopped with an error';
    line.append(mark, input, answer);
    line.addEventListener('click', () => {
      showCaseBoard(task, results, row.index, tries);
      showCaseDiff(task, row, tries);
    });
    caseBoardEl.appendChild(line);
  }
  caseBoardEl.hidden = false;
  if (results.every((row) => row.ok)) suggestNext(task);
  flash(caseBoardEl, 'is-flash');
}

/** The moment a task is agreed is the moment the reader asks what next, so the board answers it. */
function suggestNext(task: Task): void {
  const next = nextUnsolvedTask(task.id);
  const line = document.createElement('button');
  line.type = 'button';
  line.className = 'case-next';
  if (!next) {
    line.disabled = true;
    line.textContent = `every challenge on this device is solved — all ${TASKS.length}`;
    caseBoardEl.appendChild(line);
    return;
  }
  const label = document.createElement('b');
  label.textContent = 'next up';
  const title = document.createElement('span');
  title.textContent = `${next.title} — ${next.brief}`;
  const meta = document.createElement('code');
  meta.textContent = `${next.language.toUpperCase()} · ${checkWord(next.cases.length)}`;
  line.append(label, title, meta);
  line.addEventListener('click', () => startTask(next));
  caseBoardEl.appendChild(line);
}

function attempts(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? '{}');
    return stored && typeof stored === 'object' ? (stored as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Counted per task on this device, so the hint arrives on the third blind try and not on the first. */
function noteFailure(id: string): number {
  const store = attempts();
  store[id] = (store[id] ?? 0) + 1;
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(store));
  return store[id];
}

function forgetFailures(id: string): void {
  const store = attempts();
  if (!(id in store)) return;
  delete store[id];
  localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(store));
}

function hideTaskDiff() {
  taskDiffEl.hidden = true;
  taskDiffEl.textContent = '';
}

function diffCell(role: 'no' | 'want' | 'got', row: DiffRow | null, text: string): HTMLElement {
  const cell = document.createElement('span');
  cell.className = row ? `d-${role} is-${row.state}` : `d-${role} d-head`;
  cell.textContent = text;
  return cell;
}

/** A run that exits 0 can still be wrong; this says which line one specific check disagreed on. */
function showCaseDiff(task: Task, result: CaseResult, tries: number) {
  const rows = diffOutput(result.expect, result.got);
  const first = firstDifference(rows);
  taskDiffEl.textContent = '';

  const head = document.createElement('p');
  head.className = 'task-diff-head';
  head.textContent = result.stdin.trim()
    ? `${checkTitle(result.index, task.cases.length)} · input “${shortLine(result.stdin)}”`
    : `${checkTitle(result.index, task.cases.length)} · no input`;
  taskDiffEl.appendChild(head);

  const which = document.createElement('p');
  which.className = 'task-diff-which';
  which.textContent = first
    ? `first difference on line ${first.line}: expected “${first.expected || 'nothing'}”, printed “${first.actual || 'nothing'}”`
    : 'the lines you printed match';
  taskDiffEl.appendChild(which);

  const grid = document.createElement('div');
  grid.className = 'task-diff-grid';
  grid.append(diffCell('no', null, '#'), diffCell('want', null, 'expected'), diffCell('got', null, 'you printed'));
  for (const row of rows.slice(0, DIFF_ROW_LIMIT)) {
    grid.append(
      diffCell('no', row, String(row.line)),
      diffCell('want', row, row.expected || '·'),
      diffCell('got', row, row.actual || '·'),
    );
  }
  taskDiffEl.appendChild(grid);

  if (rows.length > DIFF_ROW_LIMIT) {
    const more = document.createElement('p');
    more.className = 'task-diff-more';
    more.textContent = `+ ${rows.length - DIFF_ROW_LIMIT} further lines`;
    taskDiffEl.appendChild(more);
  }

  const hint = document.createElement('p');
  hint.className = 'task-diff-hint';
  const left = HINT_AFTER - tries;
  hint.textContent =
    left > 0
      ? `${left} more ${left === 1 ? 'try' : 'tries'} without the hint — the panel above already says which line goes wrong`
      : `hint — ${task.hint}`;
  taskDiffEl.appendChild(hint);

  taskDiffEl.hidden = false;
  flash(taskDiffEl, 'is-flash');
}

/**
 * A finished verdict leaves a shard in the dig: the code, the input, the first breath of output.
 * Quiet passes are the machine talking to itself and stops answer nothing, so neither is dug up.
 */
function rememberShard(state: string, label: string) {
  if (capturing || (state !== 'ok' && state !== 'fail')) return;
  addShard({
    t: Date.now(),
    state: state === 'ok' ? 'ok' : 'fail',
    label,
    task: activeTask?.id ?? null,
    language: currentLanguage(),
    code: editorView.state.doc.toString(),
    stdin: stdinBox.value,
    out: lastStdout,
  });
}

/**
 * Ends a run. The worker survives a normal exit: it fetches the toolchain and the precompiled
 * header in the background, and only a later run can reuse them. Terminating is the only way to
 * stop a busy WebAssembly program, so that is reserved for Stop, timeouts and crashes.
 */
function endRun(state: string, label: string, killed: boolean) {
  rememberShard(state, label);
  clearTimeout(runDeadline ?? undefined);
  runDeadline = null;
  if (killed) {
    worker?.terminate();
    worker = null;
  }
  busy = false;
  setStatus(state, label);
  runButton.disabled = !isRunnable(currentLanguage());
  stopButton.disabled = true;
}

function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** A solve time, told the way a stopwatch speaks: 42s, then 3m07s. */
function formatDuration(seconds: number): string {
  const total = Math.max(1, Math.round(seconds));
  if (total < 60) return `${total}s`;
  return `${Math.floor(total / 60)}m${String(total % 60).padStart(2, '0')}s`;
}

function run() {
  if (busy) return;
  if (!isRunnable(currentLanguage())) {
    toast(`${languageInfo(currentLanguage()).label} is not runnable in this build yet`);
    openSheet(langGate);
    return;
  }
  // The flag is the only thing standing between a second Ctrl+Enter and two programs writing one console.
  busy = true;
  if (narrow.matches) setView('output');
  closePipeline();
  closeLens();
  clearConsole();
  // No pass may survive into a fresh run: an old capture would swallow this output whole.
  pass = null;
  capturing = false;
  programStarted = false;
  compileStartedAt = performance.now();
  runStartedAt = compileStartedAt;
  runButton.disabled = true;
  stopButton.disabled = false;
  setStatus('loading', 'starting…');
  play('run');
  rememberStdin();

  worker ??= createWorker();
  const message: RunMessage = {
    type: 'run',
    code: editorView.state.doc.toString(),
    stdin: stdinBox.value,
    language: currentLanguage(),
  };
  if (message.language === 'c') message.standard = standardSelect.value;
  worker.postMessage(message);
  persist();
}

function stop() {
  const wasPassing = Boolean(pass);
  pass = null;
  capturing = false;
  writeLine('system', wasPassing ? 'Stopped — the extra checks are gone with it.\n' : 'Stopped.\n');
  endRun('idle', 'stopped', true);
}

// ---------- state in the URL and localStorage ----------

interface SavedState {
  language: Language;
  standard: string;
  code: string;
  stdin: string;
  task?: string;
}

function currentLanguage(): Language {
  const value = languageSelect.value;
  return value === 'c' || value === 'csharp' ? value : 'cpp';
}

/** Clang is the only compiler in this build, so the inspector never sees the C# buffer. */
function clangLanguage(): 'c' | 'cpp' {
  return currentLanguage() === 'c' ? 'c' : 'cpp';
}

function readState(): SavedState {
  return {
    language: currentLanguage(),
    standard: standardSelect.value,
    code: editorView.state.doc.toString(),
    stdin: stdinBox.value,
    task: activeTask?.id,
  };
}

function encodeBase64Url(text: string): string {
  const bytes = byteEncoder.encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(value: string): string {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(persist, SAVE_DELAY_MS);
}

/** A closing tab must not drop the keystrokes still sitting inside the debounce window. */
function flushSave() {
  clearTimeout(saveTimer);
  persist();
}

function persist() {
  // Startup sets the language before the saved session is read; writing then would erase it.
  if (restoring) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(readState()));
}

function applyState(state: Partial<SavedState>) {
  if (state.language) setLanguage(state.language);
  else syncStandardSelect();
  if (state.standard) standardSelect.value = state.standard;
  if (state.code !== undefined) editorView.dispatch({ changes: { from: 0, to: editorView.state.doc.length, insert: state.code } });
  if (state.stdin !== undefined) {
    stdinBox.value = state.stdin;
    if (state.stdin) toggleStdin(true);
  }
  if (state.task) {
    const task = TASKS.find((item) => item.id === state.task);
    if (task) {
      activeTask = task;
      taskFlag.hidden = false;
      taskFlag.innerHTML = '';
      const label = document.createElement('b');
      label.textContent = task.title;
      taskFlag.append(label, document.createTextNode(` — ${task.brief}`));
    }
  }
  forgetRunContext();
  langChip.textContent = badgeText();
}

function shareLink() {
  const payload = encodeBase64Url(JSON.stringify(readState()));
  const url = new URL(location.href);
  url.hash = `code=${payload}`;
  window.history.replaceState(null, '', url);

  if (!navigator.clipboard) {
    setStatus('idle', 'link ready — copy it from the address bar');
    return;
  }
  navigator.clipboard
    .writeText(url.href)
    .then(() => {
      setStatus('ok', 'link copied');
      play('copy');
    })
    .catch(() => setStatus('fail', 'copy blocked — use the address bar'));
}

function restoreFromLocation(): boolean {
  const match = /code=([^&]+)/.exec(location.hash);
  if (match) {
    try {
      applyState(JSON.parse(decodeBase64Url(match[1])));
      return true;
    } catch {
      writeLine('stderr', 'The link is malformed; starting from the saved session instead.\n');
    }
  }
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      applyState(JSON.parse(saved));
      return true;
    } catch {
      /* fall through to the default example */
    }
  }
  return false;
}

// ---------- controls ----------

function syncStandardSelect() {
  const isC = currentLanguage() === 'c';
  standardSelect.hidden = !isC;
  if (!isC) return;
  standardSelect.innerHTML = '';
  for (const standard of C_STANDARDS) {
    const option = document.createElement('option');
    option.value = standard;
    option.textContent = standard;
    standardSelect.appendChild(option);
  }
  standardSelect.value = 'c17';
}

function toggleStdin(open?: boolean) {
  const expanded = open ?? stdinBox.hidden;
  stdinBox.hidden = !expanded;
  stdinToggle.setAttribute('aria-expanded', String(expanded));
}

function stdinHistory(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STDIN_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : [];
  } catch {
    return [];
  }
}

/** What the box held when Run was pressed is worth remembering — the next program usually wants it too. */
function rememberStdin() {
  const value = stdinBox.value;
  if (!value.trim()) return;
  const list = [value, ...stdinHistory().filter((item) => item !== value)].slice(0, STDIN_HISTORY);
  localStorage.setItem(STDIN_KEY, JSON.stringify(list));
  renderStdinHistory();
}

function renderStdinHistory() {
  const items = stdinHistory();
  stdinHistoryEl.textContent = '';
  for (const item of items) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'stdin-chip';
    chip.textContent = shortLine(item);
    chip.title = item.length > 60 ? `${item.slice(0, 60)}…` : item;
    chip.addEventListener('click', () => {
      stdinBox.value = item;
      toggleStdin(true);
      scheduleSave();
      play('copy');
    });
    stdinHistoryEl.appendChild(chip);
  }
  const wipe = document.createElement('button');
  wipe.type = 'button';
  wipe.className = 'stdin-chip stdin-wipe';
  wipe.textContent = 'clear';
  wipe.title = 'forget every remembered input';
  wipe.addEventListener('click', () => {
    localStorage.removeItem(STDIN_KEY);
    renderStdinHistory();
    toast('the remembered inputs are gone');
  });
  stdinHistoryEl.appendChild(wipe);
  stdinHistoryEl.hidden = items.length === 0;
}

function loadExample(example: Example) {
  haltRunningWork();
  activeTask = null;
  challengeClock = 0;
  taskFlag.hidden = true;
  setLanguage(example.language);
  editorView.dispatch({
    changes: { from: 0, to: editorView.state.doc.length, insert: example.code },
  });
  stdinBox.value = example.stdin ?? '';
  toggleStdin(Boolean(example.stdin));
  clearConsole();
  forgetRunContext();
  writeLine('system', `Loaded “${example.label}”. Press Run.\n`);
  updateDocStats();
  persist();
}

/** Opening a sketch restores buffer, language and stdin — nothing runs by itself. */
function openDraft(draft: Draft) {
  haltRunningWork();
  activeTask = null;
  challengeClock = 0;
  taskFlag.hidden = true;
  applyState(draft);
  clearConsole();
  forgetRunContext();
  writeLine('system', 'Sketch loaded — press Run.\n');
  updateDocStats();
  persist();
  if (narrow.matches) setView('editor');
}

/** A file from this computer: the buffer becomes it, language comes from its extension, nothing runs. */
function openPicked(picked: Picked) {
  haltRunningWork();
  activeTask = null;
  challengeClock = 0;
  taskFlag.hidden = true;
  setLanguage(picked.language);
  editorView.dispatch({
    selection: { anchor: 0 },
    changes: { from: 0, to: editorView.state.doc.length, insert: picked.code },
  });
  clearConsole();
  forgetRunContext();
  writeLine('system', `Opened ${picked.name} from this computer. Nothing was uploaded.\n`);
  updateDocStats();
  persist();
  if (narrow.matches) setView('editor');
  editorView.focus();
}

/** Opening a shard lifts the whole scene back: buffer, language, input box and the challenge it belonged to. */
function restoreShard(shard: RunShard) {
  haltRunningWork();
  activeTask = TASKS.find((task) => task.id === shard.task) ?? null;
  challengeClock = 0;
  if (activeTask) {
    taskFlag.hidden = false;
    taskFlag.innerHTML = '';
    const label = document.createElement('b');
    label.textContent = activeTask.title;
    taskFlag.append(label, document.createTextNode(` — ${activeTask.brief}`));
  } else {
    taskFlag.hidden = true;
  }
  setLanguage(shard.language);
  editorView.dispatch({
    selection: { anchor: 0 },
    changes: { from: 0, to: editorView.state.doc.length, insert: shard.code },
  });
  stdinBox.value = shard.stdin;
  toggleStdin(Boolean(shard.stdin));
  clearConsole();
  hideCaseBoard();
  hideTaskDiff();
  forgetRunContext();
  const when = new Date(shard.t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  writeLine('system', `Dug up the run of ${when} — the same program and the same input. Press Run to repeat it.\n`);
  updateDocStats();
  persist();
  closeHistory();
  if (narrow.matches) setView('editor');
  editorView.focus();
}

/** A toolbelt idiom lands at the caret: after a full line it starts on a fresh one, and undo takes it away. */
function insertTool(text: string) {
  const { from, to } = editorView.state.selection.main;
  const line = editorView.state.doc.lineAt(from);
  const pad = from === to && line.text.trim() !== '' ? '\n' : '';
  const change = `${pad}${text}\n`;
  editorView.dispatch({
    changes: { from, to, insert: change },
    selection: { anchor: from + change.length },
  });
  updateDocStats();
  persist();
  editorView.focus();
}

function syncSoundButton() {
  soundButton.setAttribute('aria-pressed', String(soundEnabled()));
  soundButton.textContent = soundEnabled() ? 'sound on' : 'sound off';
}

runButton.addEventListener('click', run);
stopButton.addEventListener('click', stop);
initDisplay(skinButton, focusButton);
initHistory(restoreShard, toast);
initTools(insertTool, currentLanguage, toast);
syncSoundButton();
syncTasksButton(solvedIds().length);
syncKeepButton();
soundButton.addEventListener('click', () => {
  setSoundEnabled(!soundEnabled());
  syncSoundButton();
  if (soundEnabled()) play('copy');
});
clearButton.addEventListener('click', clearConsole);
$<HTMLButtonElement>('save-file').addEventListener('click', saveFile);
shareButton.addEventListener('click', shareLink);
copyOutputButton.addEventListener('click', copyOutput);
pipeButton.addEventListener('click', pipeOutputToStdin);
keepButton.addEventListener('click', keepOrCompare);
customAddButton.addEventListener('click', () => {
  if (!activeTask) {
    toast('open a challenge first — your tests live beside its brief');
    return;
  }
  const expect = customExpectBox.value;
  if (!expect.trim()) {
    toast('a test needs the exact output you expect');
    return;
  }
  addCustomCase(activeTask.id, { stdin: customStdinBox.value, expect });
  customStdinBox.value = '';
  customExpectBox.value = '';
  lastCustomResults = null;
  renderCustomList();
  play('copy');
  toast('test kept — it runs quietly after the hidden checks');
});
outlineButton.addEventListener('click', () => {
  outlineOpen = !outlineOpen;
  outlinePanel.hidden = !outlineOpen;
  outlineButton.setAttribute('aria-expanded', String(outlineOpen));
  outlineButton.classList.toggle('is-open', outlineOpen);
  if (outlineOpen) renderOutline();
});
stdinToggle.addEventListener('click', () => toggleStdin());
stdinBox.addEventListener('input', scheduleSave);
window.addEventListener('pagehide', flushSave);
initPipeline(() => ({
  code: editorView.state.doc.toString(),
  language: clangLanguage(),
  standard: standardSelect.value,
}));
initLenses(
  () => ({
    code: editorView.state.doc.toString(),
    language: clangLanguage(),
    standard: standardSelect.value,
    stdin: stdinBox.value,
  }),
  () => {
    if (narrow.matches) setView('output');
  },
);
inspectButton.addEventListener('click', closeLens);
initLibrary(
  () => ({
    language: currentLanguage(),
    standard: standardSelect.value,
    code: editorView.state.doc.toString(),
    stdin: stdinBox.value,
  }),
  openDraft,
  toast,
);
initFiles(openPicked, toast);
languageSelect.addEventListener('change', () => {
  setLanguage(currentLanguage());
  editorView.focus();
});
standardSelect.addEventListener('change', () => {
  langChip.textContent = badgeText();
  persist();
});
examplesSelect.addEventListener('change', () => {
  const example = EXAMPLES.find((item) => item.id === examplesSelect.value);
  if (example) loadExample(example);
  examplesSelect.value = '';
});

langChip.addEventListener('click', () => openSheet(langGate));
langGate.addEventListener('click', (event) => {
  if (event.target === langGate) closeSheet(langGate);
});
shortcutsClose.addEventListener('click', () => closeSheet(shortcutsSheet));
shortcutsSheet.addEventListener('click', (event) => {
  if (event.target === shortcutsSheet) closeSheet(shortcutsSheet);
});
helpButton.addEventListener('click', openShortcuts);
tasksButton.addEventListener('click', showTasks);
taskSheet.addEventListener('click', (event) => {
  if (event.target === taskSheet) closeSheet(taskSheet);
});
autoDetectBox.addEventListener('change', () => {
  localStorage.setItem(DETECT_KEY, autoDetectBox.checked ? 'on' : 'off');
  toast(autoDetectBox.checked ? 'language detection is on' : 'language detection is off');
  if (autoDetectBox.checked) scheduleDetection();
});
fontMinus.addEventListener('click', () => {
  fontIndex -= 1;
  applyFontSize();
  toast(`editor text ${FONT_STEPS[Math.max(0, fontIndex)]}px`, 1400);
});
fontPlus.addEventListener('click', () => {
  fontIndex += 1;
  applyFontSize();
  toast(`editor text ${FONT_STEPS[Math.min(FONT_STEPS.length - 1, fontIndex)]}px`, 1400);
});
skinButton.addEventListener('click', () => {
  toast(`colors — ${cycleTheme(skinButton)}`, 1400);
});
focusButton.addEventListener('click', () => {
  toast(toggleFocus(focusButton) ? 'focus: only the code and its output' : 'back to explaining', 1600);
});
viewTabs.addEventListener('click', (event) => {
  const tab = (event.target as HTMLElement).closest<HTMLElement>('.view-tab');
  if (tab?.dataset.view) setView(tab.dataset.view as 'editor' | 'output');
});
/* turning the phone sideways must not throw you back to the pane you were not reading */
narrow.addEventListener('change', relocateActions);

window.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    run();
  } else if ((event.ctrlKey || event.metaKey) && event.key === '/') {
    event.preventDefault();
    if (shortcutsSheet.hidden) openShortcuts();
    else closeSheet(shortcutsSheet);
  } else if ((event.ctrlKey || event.metaKey) && event.key === '.') {
    event.preventDefault();
    if (isRunnable(currentLanguage())) $('inspect').click();
    else toast('the compile pipeline only covers C and C++');
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'm') {
    event.preventDefault();
    if (isRunnable(currentLanguage())) $('memory').click();
    else toast('the memory lens needs a compiler this build has');
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
    event.preventDefault();
    if (isRunnable(currentLanguage())) $('compare').click();
    else toast('the optimisation ladder needs a compiler this build has');
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'j') {
    event.preventDefault();
    if (taskSheet.hidden) showTasks();
    else closeSheet(taskSheet);
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (isLibraryOpen()) closeLibrary();
    else openLibrary();
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
    event.preventDefault();
    toast(toggleFocus(focusButton) ? 'focus: only the code and its output' : 'back to explaining', 1600);
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
    event.preventDefault();
    clearConsole();
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    saveFile();
  } else if (event.key === 'F8') {
    event.preventDefault();
    cycleError();
  } else if (event.key === 'Escape') {
    if (anySheetOpen()) closeSheets();
    else if (busy) stop();
  }
});

// ---------- start ----------

buildLanguageSelect();
renderLanguageOptions();
autoDetectBox.checked = localStorage.getItem(DETECT_KEY) !== 'off';
applyFontSize();
renderStdinHistory();
relocateActions();
setView('editor');
const storedLanguage = localStorage.getItem(LANG_KEY);
const arrivedWithLink = /code=/.test(location.hash);
setLanguage((storedLanguage as Language | null) ?? 'cpp');
if (!restoreFromLocation()) {
  loadExample(EXAMPLES.find((item) => item.language === currentLanguage()) ?? EXAMPLES[0]);
}
updateDocStats();
restoring = false;
persist();
if (!storedLanguage && !arrivedWithLink) openSheet(langGate);
editorView.focus();
