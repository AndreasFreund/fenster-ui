import type { ReactNode } from 'react';

/** A choice in a `select` column. Cells hold the `id` and show the `label`. */
export interface SheetOption { id: string; label: string }

export interface SheetColumn<T extends object> {
  /** The row property this column edits. */
  id: keyof T & string;
  header: ReactNode;
  /**
   * Compact pixels: the width in the compact density at the default text size. It grows with the text size, and in
   * the comfortable density with its larger text and padding. @default 120
   */
  width?: number;
  /** Compact pixels: the narrowest the user can make the column with `resizableColumns`. @default 40 */
  minWidth?: number;
  /**
   * `text` holds a string. `number` holds a number, `null` when empty, or the entered text when it is not a number.
   * `select` holds an option's id, or the entered text when no option matches.
   * `checkbox` holds `true` or `false`, with `isTristate` also `null` for mixed, or the entered text when it is neither
   * `true`, `false`, `1` nor `0`; `parse` adds the words the app's users write for yes and no.
   * @default 'select' with `options`, else 'text'
   */
  kind?: 'text' | 'number' | 'select' | 'checkbox';
  /** A `checkbox` cell also takes a third, mixed state, held as `null`. A click goes from off to on to mixed. */
  isTristate?: boolean;
  /** The choices of a `select` column. A function makes them depend on the rest of the row. */
  options?: readonly SheetOption[] | ((row: T) => readonly SheetOption[]);
  /** Lets a `select` cell hold text that is not among the options. */
  allowsCustomValue?: boolean;
  /** Smallest and largest valid number. */
  min?: number;
  max?: number;
  /** An empty cell is a problem, unless the whole row is empty. A function decides per row. */
  isRequired?: boolean | ((row: T) => boolean);
  isReadOnly?: boolean | ((row: T) => boolean);
  /**
   * The column does not apply to the row: the cell is grayed out, cannot be edited or pasted into, and is not
   * checked. A `checkbox` cell shows a disabled box.
   */
  isDisabled?: boolean | ((row: T) => boolean);
  /**
   * Shows the cell grayed out, for a column that does not apply to the row. It is only a look: the cell can
   * still be edited and pasted into, and its value is still checked.
   */
  isDimmed?: boolean | ((row: T) => boolean);
  /** Monospaced, end-aligned. @default true for `number` */
  numeric?: boolean;
  /** Turns entered or pasted text into the cell's value, instead of the kind's own reading. Not called for empty text. */
  parse?: (text: string, row: T) => unknown;
  /** The text a value shows as, is copied as, and is edited as. */
  format?: (value: unknown, row: T) => string;
  /** Returns a message when the value is wrong. Runs on values that pass the kind's own checks. */
  validate?: (value: unknown, row: T) => string | null | undefined;
}

/**
 * Why a cell is wrong: `required` is empty, `number` is not a number, `range` is outside `min` and `max`,
 * `option` is not among the options, `boolean` is text a `checkbox` column cannot read, `custom` comes from `validate`
 * and carries its message.
 */
export interface CellProblem { reason: 'required' | 'number' | 'range' | 'option' | 'boolean' | 'custom'; message?: string }
export interface SheetProblem extends CellProblem { row: number; column: string }

/** What a change to the rows was, and where. */
export interface SheetChange {
  /** `remove` takes whole rows out; `clear` empties cells. */
  source: 'edit' | 'paste' | 'clear' | 'remove' | 'undo' | 'redo';
  /**
   * The first and last row of the new rows that are new or changed. Where the number of rows changed, `lastRow` is the
   * last row of the longer array: after a removal, every row from `firstRow` on has moved up.
   */
  firstRow: number;
  lastRow: number;
}

/** The first and last index at which two arrays of rows differ. Rows are compared by identity. */
export function changedRows(prev: readonly unknown[], next: readonly unknown[]): [number, number] {
  let first = 0;
  while (first < prev.length && first < next.length && prev[first] === next[first]) first++;
  let last = Math.max(prev.length, next.length) - 1;
  if (prev.length === next.length) while (last > first && prev[last] === next[last]) last--;
  return [first, last];
}

/** A pasted value that was changed to fit its column. */
export interface SheetCorrection { row: number; column: string; from: string; to: string }

export interface SheetPasteResult {
  /** Cells written. */
  cells: number;
  corrected: SheetCorrection[];
  /** Cells written that now hold a wrong value. */
  invalid: number;
}

export const cellValue = (row: object, id: string): unknown => (row as Record<string, unknown>)[id];
const isEmpty = (v: unknown) => v == null || v === '';

export const columnKind = <T extends object>(col: SheetColumn<T>) => col.kind ?? (col.options ? 'select' : 'text');

export function columnOptions<T extends object>(col: SheetColumn<T>, row: T): readonly SheetOption[] {
  return typeof col.options === 'function' ? col.options(row) : col.options ?? [];
}

export function isCellDisabled<T extends object>(col: SheetColumn<T>, row: T): boolean {
  return typeof col.isDisabled === 'function' ? col.isDisabled(row) : !!col.isDisabled;
}

/** A cell that cannot be edited: read-only or disabled. */
export function isCellReadOnly<T extends object>(col: SheetColumn<T>, row: T): boolean {
  return (typeof col.isReadOnly === 'function' ? col.isReadOnly(row) : !!col.isReadOnly) || isCellDisabled(col, row);
}

export function isCellDimmed<T extends object>(col: SheetColumn<T>, row: T): boolean {
  return (typeof col.isDimmed === 'function' ? col.isDimmed(row) : !!col.isDimmed) || isCellDisabled(col, row);
}

/** The next state of a checkbox cell when it is clicked or toggled. */
export function nextCheck<T extends object>(col: SheetColumn<T>, value: unknown): boolean | null {
  if (value === true) return col.isTristate ? null : false;
  if (value === null && col.isTristate) return false;
  return true;
}

/** Lower case, without accents, punctuation runs and extra spaces: what two spellings of one name share. */
export function normalize(text: string): string {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s_\-./]+/g, ' ').trim();
}

/** Edit distance where a swap of two neighbours counts as one. */
function distance(a: string, b: string): number {
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Finds the option a text means. A label or id that differs only in case, accents or spacing is `exact`.
 * Otherwise the text may be the start of exactly one label, or a misspelling nearer to one label than to any other.
 */
function matchOption(text: string, options: readonly SheetOption[]): { option: SheetOption; exact: boolean } | null {
  const same = options.find((o) => o.id === text || o.label === text);
  if (same) return { option: same, exact: true };
  const want = normalize(text);
  if (!want) return null;
  const names = options.map((o) => ({ o, label: normalize(o.label), id: normalize(o.id) }));
  const equal = names.find((n) => n.label === want || n.id === want);
  if (equal) return { option: equal.o, exact: true };
  if (want.length >= 2) {
    const starts = names.filter((n) => n.label.startsWith(want) || n.id.startsWith(want));
    if (starts.length === 1) return { option: starts[0].o, exact: false };
  }
  // Short words are one typo away from each other, so only longer ones are guessed.
  const allowed = Math.min(3, Math.floor(want.length / 4));
  if (!allowed || !names.length) return null;
  const ranked = names.map((n) => ({ o: n.o, d: Math.min(distance(want, n.label), distance(want, n.id)) })).sort((a, b) => a.d - b.d);
  if (ranked[0].d <= allowed && (ranked.length === 1 || ranked[1].d > ranked[0].d)) return { option: ranked[0].o, exact: false };
  return null;
}

/**
 * Reads a number as people write it: `1,234.5`, `1.234,5`, `1 234,5`, `12,5`. With `loose`, text around the
 * number, such as a unit or currency, is dropped.
 */
function parseNumber(text: string, loose = false): number | null {
  let s = text.replace(/[\s  '’]/g, '').replace(/−/g, '-');
  if (loose) s = s.replace(/^[^\d+\-.,]+/, '').replace(/[^\d.,]+$/, '');
  if (!/^[+-]?[\d.,]*\d[\d.,]*$/.test(s)) return null;
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    // The later mark is the decimal one.
    s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (comma >= 0) {
    // One comma is a decimal mark; several group thousands.
    s = s.indexOf(',') === comma ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (s.indexOf('.') !== dot) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return s !== '' && Number.isFinite(n) ? n : null;
}

/** The text a cell shows. */
export function cellText<T extends object>(col: SheetColumn<T>, row: T): string {
  const value = cellValue(row, col.id);
  if (isEmpty(value)) return '';
  if (col.format) return col.format(value, row);
  if (columnKind(col) === 'select') return columnOptions(col, row).find((o) => o.id === value)?.label ?? String(value);
  return String(value);
}

/** The value a text stands for in this column, and whether it had to be changed to fit. */
export function parseCell<T extends object>(col: SheetColumn<T>, row: T, input: string): { value: unknown; corrected: boolean } {
  const text = input.trim();
  const kind = columnKind(col);
  if (!text) {
    const empty = kind === 'number' || (kind === 'checkbox' && col.isTristate) ? null : kind === 'checkbox' ? false : '';
    return { value: empty, corrected: false };
  }
  if (col.parse) return { value: col.parse(text, row), corrected: false };
  if (kind === 'checkbox') {
    // What the sheet and spreadsheets copy a box as. Words for yes and no are the app's to add, with `parse`.
    const value = /^(true|1)$/i.test(text) ? true : /^(false|0)$/i.test(text) ? false : text;
    return { value, corrected: false };
  }
  if (kind === 'number') {
    const strict = parseNumber(text);
    if (strict != null) return { value: strict, corrected: false };
    const loose = parseNumber(text, true);
    return loose != null ? { value: loose, corrected: true } : { value: text, corrected: false };
  }
  if (kind === 'select') {
    const match = matchOption(text, columnOptions(col, row));
    // Where any text may stay, a near miss is the user's own text, not a misspelt option.
    if (match && (match.exact || !col.allowsCustomValue)) return { value: match.option.id, corrected: !match.exact };
  }
  return { value: text, corrected: false };
}

/** A row with nothing in it: a checkbox that is off counts as nothing. */
export function isRowEmpty<T extends object>(columns: readonly SheetColumn<T>[], row: T): boolean {
  return columns.every((c) => isEmpty(cellValue(row, c.id)) || (columnKind(c) === 'checkbox' && cellValue(row, c.id) === false));
}

/** Whether the cell must be filled in. */
export function isCellRequired<T extends object>(col: SheetColumn<T>, row: T): boolean {
  return typeof col.isRequired === 'function' ? col.isRequired(row) : !!col.isRequired;
}

/** What is wrong with a cell, if anything. */
export function checkCell<T extends object>(col: SheetColumn<T>, row: T, columns: readonly SheetColumn<T>[]): CellProblem | null {
  if (isCellDisabled(col, row)) return null;
  const value = cellValue(row, col.id);
  const kind = columnKind(col);
  if (kind === 'checkbox') {
    // Null is the mixed state of a tristate box; in any other it is a box nobody set.
    if (value == null) return !col.isTristate && isCellRequired(col, row) && !isRowEmpty(columns, row) ? { reason: 'required' } : null;
    if (typeof value !== 'boolean') return { reason: 'boolean' };
  } else if (isEmpty(value)) return isCellRequired(col, row) && !isRowEmpty(columns, row) ? { reason: 'required' } : null;
  if (kind === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return { reason: 'number' };
    if ((col.min != null && value < col.min) || (col.max != null && value > col.max)) return { reason: 'range' };
  }
  if (kind === 'select' && !col.allowsCustomValue && !columnOptions(col, row).some((o) => o.id === value)) return { reason: 'option' };
  const message = col.validate?.(value, row);
  return message ? { reason: 'custom', message } : null;
}

/** Every wrong cell of a sheet, in reading order. Empty when the sheet can be submitted. */
export function sheetProblems<T extends object>(columns: readonly SheetColumn<T>[], rows: readonly T[]): SheetProblem[] {
  const out: SheetProblem[] = [];
  rows.forEach((row, r) => {
    for (const col of columns) {
      const problem = checkCell(col, row, columns);
      if (problem) out.push({ ...problem, row: r, column: col.id });
    }
  });
  return out;
}

/** Reads clipboard text from a spreadsheet: tabs between cells, lines between rows, quotes around cells that contain either. */
export function parseTSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;
  const n = text.length;
  while (i <= n) {
    let cell = '';
    if (text[i] === '"') {
      i++;
      while (i < n && (text[i] !== '"' || text[i + 1] === '"')) {
        if (text[i] === '"') i++;
        cell += text[i++];
      }
      i++;
    }
    while (i < n && text[i] !== '\t' && text[i] !== '\n' && text[i] !== '\r') cell += text[i++];
    row.push(cell);
    if (text[i] === '\t') { i++; continue; }
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++;
    rows.push(row);
    row = [];
  }
  // A final line break ends the last row; it does not start another.
  if (rows.length > 1 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
  const width = rows.reduce((w, r) => Math.max(w, r.length), 0);
  return rows.map((r) => (r.length < width ? [...r, ...Array<string>(width - r.length).fill('')] : r));
}

/** An HTML table of the cells, for pasting into spreadsheets that read HTML. With `hasHeader` the first row is the header. */
export function toHTML(cells: string[][], hasHeader = false): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tag = (i: number) => (hasHeader && i === 0 ? 'th' : 'td');
  return `<table>${cells.map((r, i) => `<tr>${r.map((c) => `<${tag(i)}>${esc(c)}</${tag(i)}>`).join('')}</tr>`).join('')}</table>`;
}

export function toTSV(cells: string[][]): string {
  return cells.map((r) => r.map((c) => (/[\t\n\r"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join('\t')).join('\n');
}
