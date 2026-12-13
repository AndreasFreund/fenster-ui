import {
  memo, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type Ref,
} from 'react';
import { Button as RACButton, Popover, useLocale } from 'react-aria-components';
import { Arrow } from './Icon';
import { useLabels } from './labels';
import { StatusMarker } from './Tag';
import { Tooltip, TooltipTrigger } from './Tooltip';
import {
  cellText, cellValue, changedRows, checkCell, columnKind, columnOptions, isCellDimmed, isCellDisabled, isCellReadOnly, nextCheck, normalize, parseCell, parseTSV, toHTML, toTSV,
  type CellProblem, type SheetChange, type SheetColumn, type SheetOption, type SheetPasteResult, type SheetProblem,
} from './sheet';
import { cx } from './utils';

export interface DataSheetHandle {
  /** Moves focus into the sheet and selects a cell, scrolling it into view: for the first wrong cell after a submit. */
  focusCell: (row: number, column: string) => void;
}

export interface DataSheetProps<T extends object> {
  ref?: Ref<DataSheetHandle>;
  columns: readonly SheetColumn<T>[];
  /** Undo works while the array `onChange` handed over comes back here unchanged; rows built anew start a new history. */
  rows: readonly T[];
  /** Gets the new rows, and what changed: to save only that, or to tell an edit from an undo. */
  onChange: (rows: T[], change: SheetChange) => void;
  /** Cells can be selected and copied, not changed. The blank row of `createRow` is not shown. */
  isReadOnly?: boolean;
  /** The sheet is grayed out and cannot be focused. */
  isDisabled?: boolean;
  /** Makes an empty row. With it the sheet ends in a blank row to type in, and a paste adds the rows it needs. */
  createRow?: () => T;
  /** Runs after a paste, with what was written and what was changed to fit. */
  onPaste?: (result: SheetPasteResult) => void;
  /** The words for a wrong cell, shown under the sheet while the cell is the active one. */
  errorMessage?: (problem: SheetProblem) => string;
  /** A fixed height makes the sheet scroll under its header. */
  height?: number | string;
  /**
   * The user can resize columns: drag the end edge of a column's header, double-click it to fit the column to its
   * content, or press Alt+Shift+Left or Right in a cell.
   */
  resizableColumns?: boolean;
  /** A column was resized, to `width` compact pixels. Pass the width back in the column's `width` to keep it. */
  onColumnResize?: (column: string, width: number) => void;
  /**
   * Shows a button in the corner cell that copies the whole sheet, headers included, as tab-separated text and as an
   * HTML table, to paste into a spreadsheet. Needs `copyLabel`.
   */
  copyIcon?: ReactNode;
  /** The copy button's accessible name and tooltip. */
  copyLabel?: string;
  /** Runs after the whole sheet was copied, to say so in the status bar. */
  onCopy?: () => void;
  /** Enter ends an edit and moves to the next row, like a spreadsheet. False keeps the edited cell selected. @default true */
  shouldAdvanceOnEnter?: boolean;
  /** Shown in the list of a `select` cell that has no choices. */
  noOptionsLabel?: string;
  /** Shown in the list of a `select` cell when the typed text matches no choice. */
  noMatchLabel?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  className?: string;
  style?: CSSProperties;
}

interface Pos { r: number; c: number }
/** The active cell is the anchor; the selection runs from it to the head. `rows` marks whole rows, picked by number. */
interface Sel { anchor: Pos; head: Pos; rows: boolean }
interface Edit extends Pos {
  /** The text the editor starts with. */
  text: string;
  /** The user typed it, so it filters the options. */
  typed: boolean;
  /** The option list starts open. */
  open: boolean;
}
type Move = 'down' | 'up' | 'next' | 'prev' | null;

const DEFAULT_WIDTH = 120;
const MIN_WIDTH = 40;
/** How much Alt+Shift+Left or Right resizes a column, in compact pixels. */
const RESIZE_STEP = 8;
/** A column's CSS width from its width in compact pixels: scaled by the text size and the density. */
const columnWidth = (compact: number) => `calc(${compact} * var(--px) * var(--col-scale) + var(--col-pad))`;
const UNDO_LIMIT = 100;

/**
 * A grid of cells to fill in like a spreadsheet: move with the arrow keys, type to replace, Enter or F2 to edit,
 * select a range, copy, cut and paste to and from a spreadsheet, undo. Columns can hold text, numbers or a choice
 * from a list; pasted and typed text is matched to the column, and what does not fit stays, marked as wrong.
 */
export function DataSheet<T extends object>({
  ref, columns, rows, onChange, createRow: createRowProp, isReadOnly, isDisabled, onPaste, errorMessage, height, resizableColumns, onColumnResize, copyIcon, copyLabel, onCopy, shouldAdvanceOnEnter = true, noOptionsLabel = '', noMatchLabel = '', className, style, ...aria
}: DataSheetProps<T>) {
  const id = useId();
  const invalid = useLabels()?.invalid;
  // In a right-to-left locale the columns are mirrored, and so are the arrow keys.
  const side = useLocale().direction === 'rtl' ? -1 : 1;
  const grid = useRef<HTMLTableElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [selState, setSel] = useState<Sel>({ anchor: { r: 0, c: 0 }, head: { r: 0, c: 0 }, rows: false });
  const [edit, setEdit] = useState<Edit | null>(null);
  const editRef = useRef<Edit | null>(null);
  const history = useRef<{ past: (readonly T[])[]; future: (readonly T[])[]; last: readonly T[] | null }>({ past: [], future: [], last: null });
  const dragging = useRef(false);

  // Widths the user set, each kept while the column's own `width` is still the one it replaced.
  const [resized, setResized] = useState<Record<string, { from: number | undefined; width: number }>>({});
  const widthOf = (col: SheetColumn<T>) => {
    const user = resized[col.id];
    return user && user.from === col.width ? user.width : col.width ?? DEFAULT_WIDTH;
  };
  const resizeColumn = (col: SheetColumn<T>, to: number, done: boolean) => {
    const width = Math.max(col.minWidth ?? MIN_WIDTH, Math.round(to));
    setResized((m) => ({ ...m, [col.id]: { from: col.width, width } }));
    if (done) onColumnResize?.(col.id, width);
    return width;
  };
  /** Screen pixels per compact pixel, and the padding added to every column, as the tokens resolve here. */
  const columnScale = () => {
    const probe = document.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;width:${columnWidth(1000)}`;
    const zero = document.createElement('div');
    zero.style.cssText = `position:absolute;visibility:hidden;width:${columnWidth(0)}`;
    const host = wrap.current ?? document.body;
    host.append(probe, zero);
    const pad = zero.getBoundingClientRect().width;
    const unit = (probe.getBoundingClientRect().width - pad) / 1000 || 1;
    probe.remove();
    zero.remove();
    return { unit, pad };
  };
  const resizing = useRef<{ c: number; x: number; from: number; width: number; unit: number } | null>(null);
  const [resizingCol, setResizingCol] = useState<number | null>(null);
  const startResize = (e: PointerEvent<HTMLElement>, c: number) => {
    if (e.button !== 0 || isDisabled) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone; moves over the edge still resize.
    }
    const from = widthOf(columns[c]);
    resizing.current = { c, x: e.clientX, from, width: from, unit: columnScale().unit };
    setResizingCol(c);
  };
  const endResize = () => {
    const drag = resizing.current;
    if (!drag) return;
    resizing.current = null;
    setResizingCol(null);
    if (drag.width !== drag.from) onColumnResize?.(columns[drag.c].id, drag.width);
  };
  const moveResize = (e: PointerEvent<HTMLElement>) => {
    const drag = resizing.current;
    if (!drag) return;
    // The release went elsewhere, such as outside the window.
    if (e.buttons === 0) return endResize();
    drag.width = resizeColumn(columns[drag.c], drag.from + ((e.clientX - drag.x) * side) / drag.unit, false);
  };
  /** Makes the column as wide as its widest content, header included, but no wider than the visible sheet. */
  const fitColumn = (c: number) => {
    const table = grid.current;
    if (!table) return;
    let need = 0;
    const measure = (cell: Element | null, content: Element | null, extra = 0) => {
      if (!cell || !content) return;
      const s = getComputedStyle(cell);
      need = Math.max(need, content.getBoundingClientRect().width + parseFloat(s.paddingInlineStart) + parseFloat(s.paddingInlineEnd) + parseFloat(s.borderInlineEndWidth) + extra);
    };
    const head = table.querySelector(`th[data-col="${c}"]`);
    measure(head, head?.querySelector('.fui-sheet-head-label') ?? null);
    for (const cell of table.querySelectorAll(`td[data-c="${c}"]`)) {
      // Room for the arrow a choice shows while it is the active cell.
      const arrow = cell.classList.contains('fui-sheet-cell--select') ? parseFloat(getComputedStyle(cell).paddingInlineEnd) + 12 : 0;
      measure(cell, cell.querySelector('.fui-sheet-text, .fui-sheet-box'), arrow);
    }
    const gutter = table.rows[0]?.cells[0]?.getBoundingClientRect().width ?? 0;
    const room = (wrap.current?.clientWidth ?? Infinity) - gutter;
    const { unit, pad } = columnScale();
    const shown = table.querySelector(`th[data-col="${c}"]`)?.getBoundingClientRect().width ?? 0;
    // Measured on screen, stored in compact pixels; rounded up so the content still fits.
    resizeColumn(columns[c], Math.ceil((Math.min(need, Math.max(room, shown)) - pad) / unit), true);
  };
  const byTouch = useRef(false);
  const follow = useRef(false);

  const locked = !!(isReadOnly || isDisabled);
  // A sheet that cannot be changed does not grow.
  const createRow = locked ? undefined : createRowProp;
  const rowCount = rows.length + (createRow ? 1 : 0);
  const lastRow = Math.max(0, rowCount - 1);
  const lastCol = Math.max(0, columns.length - 1);
  const clamp = (p: Pos): Pos => ({ r: Math.min(Math.max(p.r, 0), lastRow), c: Math.min(Math.max(p.c, 0), lastCol) });
  const sel: Sel = { anchor: clamp(selState.anchor), head: clamp(selState.head), rows: selState.rows };
  const r0 = Math.min(sel.anchor.r, sel.head.r);
  const r1 = Math.max(sel.anchor.r, sel.head.r);
  const c0 = Math.min(sel.anchor.c, sel.head.c);
  const c1 = Math.max(sel.anchor.c, sel.head.c);
  const cellId = (p: Pos) => `${id}-${p.r}-${p.c}`;
  const rowAt = (r: number): T | undefined => rows[r] ?? createRow?.();

  // Keeps the cell the selection last moved to in view, once the user has moved it.
  const { r: headR, c: headC } = sel.head;
  const wholeRows = sel.rows;
  useEffect(() => {
    if (!follow.current) return;
    if (!wholeRows) {
      document.getElementById(`${id}-${headR}-${headC}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    // Whole rows end in their last cell, and showing that would scroll sideways: only the row comes into view, by its
    // number. That cell sticks to the side, so the sideways position is put back after.
    const box = wrap.current;
    const left = box?.scrollLeft ?? 0;
    grid.current?.querySelector(`th[data-r="${headR}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (box) box.scrollLeft = left;
  }, [id, headR, headC, wholeRows]);

  const select = (anchor: Pos, head: Pos = anchor, wholeRows = false) => {
    follow.current = true;
    setSel({ anchor: clamp(anchor), head: clamp(head), rows: wholeRows });
  };

  /** Hands the app new rows and remembers the old ones for undo. Rows changed from outside start a new history. */
  const emit = (next: T[], source: SheetChange['source']) => {
    const h = history.current;
    if (h.last !== rows) { h.past = []; h.future = []; }
    h.past.push(rows);
    if (h.past.length > UNDO_LIMIT) h.past.shift();
    h.future = [];
    h.last = next;
    report(next, source);
  };
  const report = (next: T[], source: SheetChange['source']) => {
    const [firstRow, lastRow] = changedRows(rows, next);
    onChange(next, { source, firstRow, lastRow });
  };
  const undo = (redo: boolean) => {
    const h = history.current;
    if (locked) return;
    if (h.last !== rows) { h.past = []; h.future = []; return; }
    const [from, to] = redo ? [h.future, h.past] : [h.past, h.future];
    const next = from.pop();
    if (!next) return;
    to.push(rows);
    // The same array comes back as `rows`, which is how the history knows nothing else changed them.
    h.last = next;
    report(next as T[], redo ? 'redo' : 'undo');
  };

  /** Adds blank rows to `draft` up to row `r`. False when the sheet cannot grow that far. */
  const grow = (draft: T[], r: number) => {
    while (createRow && draft.length <= r) draft.push(createRow());
    return r < draft.length;
  };

  /** Writes a text into a cell of `draft`, adding rows up to it. Returns what happened, or null when nothing was written. */
  const write = (draft: T[], r: number, c: number, text: string): { corrected: string | null; problem: CellProblem | null } | null => {
    const col = columns[c];
    if (!col || locked) return null;
    // Empty text does not start a new row.
    if (r >= draft.length && (!text.trim() || !grow(draft, r))) return null;
    if (isCellReadOnly(col, draft[r])) return null;
    const { value, corrected } = parseCell(col, draft[r], text);
    draft[r] = { ...draft[r], [col.id]: value };
    return { corrected: corrected ? cellText(col, draft[r]) : null, problem: text.trim() ? checkCell(col, draft[r], columns) : null };
  };

  /** Turns the checkbox cells of the selection to the state that follows the active cell's, or writes a typed text. */
  const check = (at: Pos, text: string | null) => {
    const col = columns[at.c];
    const row = rowAt(at.r);
    const inSel = at.r >= r0 && at.r <= r1 && at.c >= c0 && at.c <= c1;
    if (!col || !row || locked || isCellReadOnly(col, row)) { if (col && !inSel) select(at); return; }
    const draft = [...rows];
    const value = text != null ? parseCell(col, row, text).value : nextCheck(col, cellValue(row, col.id));
    // A typed key the column does not read does nothing; only a paste keeps text a checkbox cannot read.
    if (typeof value !== 'boolean' && value !== null) return;
    let changed = false;
    for (let r = inSel ? r0 : at.r; r <= (inSel ? r1 : at.r); r++) {
      for (let c = inSel ? c0 : at.c; c <= (inSel ? c1 : at.c); c++) {
        const cc = columns[c];
        if (columnKind(cc) !== 'checkbox') continue;
        if (!grow(draft, r) || isCellReadOnly(cc, draft[r])) continue;
        draft[r] = { ...draft[r], [cc.id]: value };
        changed = true;
      }
    }
    if (changed) emit(draft, 'edit');
    if (!inSel) select(at);
  };

  const startEdit = (at: Pos, text: string | null, open = false) => {
    const col = columns[at.c];
    const row = rowAt(at.r);
    if (!col || !row || locked || isCellReadOnly(col, row)) return;
    if (columnKind(col) === 'checkbox') return check(at, text);
    // A choice cell always shows its list, so starting to edit it visibly opens something.
    const next: Edit = { ...at, text: text ?? cellText(col, row), typed: text != null, open: open || columnKind(col) === 'select' };
    editRef.current = next;
    setEdit(next);
    select(at);
  };

  /** The next or previous cell in reading order, or null at the sheet's end. */
  const step = (from: Pos, by: 1 | -1): Pos | null => {
    const i = from.r * columns.length + from.c + by;
    return i < 0 || i >= rowCount * columns.length ? null : { r: Math.floor(i / columns.length), c: i % columns.length };
  };

  /** Ends editing. `value` is the text to keep, an option that was picked, or null to cancel. */
  const endEdit = (value: string | SheetOption | null, move: Move, refocus: boolean) => {
    const e = editRef.current;
    if (!e) return;
    editRef.current = null;
    setEdit(null);
    if (value != null) {
      const col = columns[e.c];
      const row = rowAt(e.r);
      const draft = [...rows];
      if (typeof value === 'string') {
        if (row && value !== cellText(col, row) && write(draft, e.r, e.c, value)) emit(draft, 'edit');
      } else if (row && value.id !== cellValue(row, col.id) && grow(draft, e.r)) {
        draft[e.r] = { ...draft[e.r], [col.id]: value.id };
        emit(draft, 'edit');
      }
    }
    if (refocus) grid.current?.focus({ preventScroll: true });
    if (move === 'down') select({ r: e.r + 1, c: e.c });
    else if (move === 'up') select({ r: e.r - 1, c: e.c });
    else if (move) select(step(e, move === 'next' ? 1 : -1) ?? e);
  };

  const clear = () => {
    if (locked) return;
    if (sel.rows) {
      if (r0 >= rows.length) return;
      emit(rows.filter((_, r) => r < r0 || r > r1), 'remove');
      select({ r: r0, c: 0 });
      return;
    }
    const draft = [...rows];
    let changed = false;
    for (let r = r0; r <= Math.min(r1, rows.length - 1); r++) {
      for (let c = c0; c <= c1; c++) {
        // Clearing a checkbox unticks it, also a tristate one; one that is already off stays as it is.
        if (columnKind(columns[c]) === 'checkbox') {
          // Set as a value, not as text: a column's own `parse` need not read "false".
          if (cellValue(draft[r], columns[c].id) !== false && !isCellReadOnly(columns[c], draft[r])) {
            draft[r] = { ...draft[r], [columns[c].id]: false };
            changed = true;
          }
        } else if (cellText(columns[c], draft[r]) !== '' && write(draft, r, c, '')) changed = true;
      }
    }
    if (changed) emit(draft, 'clear');
  };

  const copy = (e: ClipboardEvent) => {
    if (!e.clipboardData) return false;
    const cells: string[][] = [];
    for (let r = r0; r <= r1; r++) {
      const row = rows[r];
      cells.push(columns.slice(c0, c1 + 1).map((col) => (row ? cellText(col, row) : '')));
    }
    e.clipboardData.setData('text/plain', toTSV(cells));
    e.clipboardData.setData('text/html', toHTML(cells));
    e.preventDefault();
    return true;
  };

  /** Copies every row with the headers, as tab-separated text and as an HTML table. */
  const copyAll = async () => {
    const head = columns.map((col) => (typeof col.header === 'string' ? col.header : col.id));
    const cells = [head, ...rows.map((row) => columns.map((col) => cellText(col, row)))];
    const text = toTSV(cells);
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([toHTML(cells, true)], { type: 'text/html' }),
      })]);
    } catch {
      // The clipboard API is missing or was refused, as on a page served without https: the older command still works.
      if (!copyByCommand(text)) return;
    }
    onCopy?.();
  };

  const paste = (e: ClipboardEvent) => {
    e.preventDefault();
    // A clipboard without text, such as a copied image, pastes nothing rather than an empty cell.
    const text = e.clipboardData?.getData('text/plain');
    if (!text || !columns.length) return;
    const block = parseTSV(text);
    const bh = block.length;
    const bw = block[0].length;
    // A block that fits the selection a whole number of times fills it; any other lands at its top corner.
    const fills = (r1 - r0 + 1) % bh === 0 && (c1 - c0 + 1) % bw === 0;
    const h = fills ? r1 - r0 + 1 : bh;
    const w = Math.min(fills ? c1 - c0 + 1 : bw, columns.length - c0);
    const draft = [...rows];
    const result: SheetPasteResult = { cells: 0, corrected: [], invalid: 0 };
    let end = r0;
    for (let i = 0; i < h; i++) {
      for (let j = 0; j < w; j++) {
        const text = block[i % bh][j % bw];
        const done = write(draft, r0 + i, c0 + j, text);
        if (!done) continue;
        end = r0 + i;
        result.cells++;
        if (done.corrected != null) result.corrected.push({ row: r0 + i, column: columns[c0 + j].id, from: text.trim(), to: done.corrected });
        if (done.problem && done.problem.reason !== 'required') result.invalid++;
      }
    }
    if (!result.cells) return;
    emit(draft, 'paste');
    follow.current = true;
    // The new rows exist only after the app renders them, so the selection is set unclamped.
    setSel({ anchor: { r: r0, c: c0 }, head: { r: Math.max(end, fills ? r1 : r0), c: c0 + w - 1 }, rows: false });
    onPaste?.(result);
  };

  // Browsers send clipboard events to the text selection, or to the body when there is none, not to the
  // focused grid. So the document is listened to, and the events count while the grid itself has focus.
  const clipboard = useRef({ copy, clear, paste });
  useEffect(() => { clipboard.current = { copy, clear, paste }; });
  useEffect(() => {
    const doc = grid.current!.ownerDocument;
    const mine = () => doc.activeElement === grid.current;
    const onCopy = (e: ClipboardEvent) => { if (mine()) clipboard.current.copy(e); };
    const onCut = (e: ClipboardEvent) => { if (mine() && clipboard.current.copy(e)) clipboard.current.clear(); };
    const onPasted = (e: ClipboardEvent) => { if (mine()) clipboard.current.paste(e); };
    doc.addEventListener('copy', onCopy);
    doc.addEventListener('cut', onCut);
    doc.addEventListener('paste', onPasted);
    return () => {
      doc.removeEventListener('copy', onCopy);
      doc.removeEventListener('cut', onCut);
      doc.removeEventListener('paste', onPasted);
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || !columns.length || !rowCount) return;
    const mod = e.ctrlKey || e.metaKey;
    const from = e.shiftKey ? sel.head : sel.anchor;
    const go = (to: Pos) => {
      e.preventDefault();
      // Shift with whole rows selected takes in more rows, as in a spreadsheet.
      if (e.shiftKey && sel.rows) select(sel.anchor, { r: to.r, c: lastCol }, true);
      else select(e.shiftKey ? sel.anchor : to, to);
    };
    const page = () => Math.max(1, Math.min(20, Math.floor((wrap.current?.clientHeight ?? 0) / (grid.current?.rows[0]?.offsetHeight || 20)) - 2));
    // Alt+Shift+Left or Right narrows or widens the active cell's column; Right widens in left-to-right text.
    if (resizableColumns && e.altKey && e.shiftKey && !mod && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const col = columns[sel.anchor.c];
      if (col) resizeColumn(col, widthOf(col) + (e.key === 'ArrowRight' ? 1 : -1) * side * RESIZE_STEP, true);
      return;
    }
    switch (e.key) {
      case 'ArrowUp': return go({ r: mod ? 0 : from.r - 1, c: from.c });
      case 'ArrowDown':
        if (e.altKey) { e.preventDefault(); return startEdit(sel.anchor, null, true); }
        return go({ r: mod ? lastRow : from.r + 1, c: from.c });
      case 'ArrowLeft': return go({ r: from.r, c: mod ? (side > 0 ? 0 : lastCol) : from.c - side });
      case 'ArrowRight': return go({ r: from.r, c: mod ? (side > 0 ? lastCol : 0) : from.c + side });
      case 'Home': return go({ r: mod ? 0 : from.r, c: 0 });
      case 'End': return go({ r: mod ? lastRow : from.r, c: lastCol });
      case 'PageUp': return go({ r: from.r - page(), c: from.c });
      case 'PageDown': return go({ r: from.r + page(), c: from.c });
      case 'Tab': {
        // Tab walks the cells and leaves the sheet at its ends.
        if (mod || e.altKey) return;
        const to = step(sel.anchor, e.shiftKey ? -1 : 1);
        if (to) { e.preventDefault(); select(to); }
        return;
      }
      case 'Enter':
      case 'F2': e.preventDefault(); return startEdit(sel.anchor, null);
      case 'F4': e.preventDefault(); return startEdit(sel.anchor, null, true);
      case 'Delete':
      case 'Backspace': e.preventDefault(); return clear();
      case ' ':
        e.preventDefault();
        if (e.shiftKey) return select({ r: sel.anchor.r, c: 0 }, { r: sel.head.r, c: lastCol }, true);
        return startEdit(sel.anchor, null, true);
    }
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'a') { e.preventDefault(); select({ r: 0, c: 0 }, { r: lastRow, c: lastCol }); }
      else if (k === 'z') { e.preventDefault(); undo(e.shiftKey); }
      else if (k === 'y') { e.preventDefault(); undo(true); }
      return;
    }
    if (e.key.length === 1 && !e.altKey) { e.preventDefault(); startEdit(sel.anchor, e.key, true); }
  };

  /** The cell or row number under a pointer event. */
  const hit = (e: MouseEvent): { pos: Pos; gutter: boolean; drop: boolean; box: boolean } | null => {
    const target = e.target as HTMLElement;
    if (target.closest('.fui-sheet-editor')) return null;
    const cell = target.closest<HTMLElement>('[data-r]');
    if (!cell || !grid.current?.contains(cell)) return null;
    const gutter = cell.dataset.c == null;
    return { pos: { r: Number(cell.dataset.r), c: gutter ? 0 : Number(cell.dataset.c) }, gutter, drop: !!target.closest('.fui-sheet-drop'), box: !!target.closest('.fui-sheet-box') };
  };
  const onPointerDown = (e: PointerEvent) => {
    // A touch may be the start of a scroll, so it counts only once it ends as a tap: see onClick.
    byTouch.current = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (byTouch.current) return;
    const at = hit(e);
    if (!at || e.button !== 0) return;
    // Taking focus from a cell being edited keeps its text.
    grid.current?.focus({ preventScroll: true });
    dragging.current = true;
    if (at.gutter) select({ r: e.shiftKey ? sel.anchor.r : at.pos.r, c: 0 }, { r: at.pos.r, c: lastCol }, true);
    else if (at.drop) { e.preventDefault(); startEdit(at.pos, null, true); }
    else if (at.box && !e.shiftKey) { e.preventDefault(); dragging.current = false; check(at.pos, null); }
    else select(e.shiftKey ? sel.anchor : at.pos, at.pos);
  };
  const onPointerOver = (e: PointerEvent) => {
    if (!dragging.current || editRef.current) return;
    if (e.buttons !== 1) { dragging.current = false; return; }
    const at = hit(e);
    if (at) select(sel.anchor, sel.rows ? { r: at.pos.r, c: lastCol } : at.pos, sel.rows);
  };
  const onClick = (e: MouseEvent) => {
    if (!byTouch.current) return;
    const at = hit(e);
    if (!at) return;
    grid.current?.focus({ preventScroll: true });
    const isActive = !sel.rows && r0 === r1 && c0 === c1 && at.pos.r === r0 && at.pos.c === c0;
    if (at.gutter) select({ r: at.pos.r, c: 0 }, { r: at.pos.r, c: lastCol }, true);
    else if (at.box) check(at.pos, null);
    // Touch has no double-click and no key to start typing with: a tap on the active cell edits it.
    else if (at.drop || isActive) startEdit(at.pos, null, at.drop);
    else select(at.pos);
  };
  const onDoubleClick = (e: MouseEvent) => {
    const at = hit(e);
    if (at && !at.gutter && !at.box) startEdit(at.pos, null);
  };

  useImperativeHandle(ref, () => ({
    focusCell(row, column) {
      const c = columns.findIndex((col) => col.id === column);
      if (c < 0) return;
      grid.current?.focus({ preventScroll: true });
      select({ r: row, c });
    },
  }));

  const editRow = edit && rowAt(edit.r);
  const editor = edit && editRow && columns[edit.c] ? (
    <CellEditor
      key={`${edit.r}-${edit.c}`}
      col={columns[edit.c]}
      row={editRow}
      edit={edit}
      labelledBy={`${id}-h${edit.c}`}
      listId={`${id}-list`}
      noOptionsLabel={noOptionsLabel}
      noMatchLabel={noMatchLabel}
      shouldAdvanceOnEnter={shouldAdvanceOnEnter}
      onDone={endEdit}
    />
  ) : null;

  // What a new row starts as, made once: the blank row at the end takes its per-row look from it.
  const hasBlank = createRow != null;
  // oxlint-disable-next-line react/exhaustive-deps
  const blank = useMemo(() => createRow?.(), [hasBlank]);
  const activeRow = rows[sel.anchor.r];
  const activeCol = columns[sel.anchor.c];
  const activeProblem = activeRow && activeCol ? checkCell(activeCol, activeRow, columns) : null;
  const wrong = activeProblem && (activeProblem.message ?? errorMessage?.({ ...activeProblem, row: sel.anchor.r, column: activeCol.id }));

  const rowNodes: ReactNode[] = [];
  for (let r = 0; r < rowCount; r++) {
    const inSel = r >= r0 && r <= r1;
    rowNodes.push(
      <SheetRow
        key={r}
        r={r}
        row={(rows[r] ?? blank) as object}
        isNew={r >= rows.length}
        columns={columns as readonly SheetColumn<object>[]}
        idBase={id}
        isLocked={locked}
        selFrom={inSel ? c0 : -1}
        selTo={inSel ? c1 : -1}
        wholeRow={inSel && sel.rows}
        active={r === sel.anchor.r ? sel.anchor.c : -1}
        editor={edit?.r === r ? editor : null}
        editCol={edit?.r === r ? edit.c : -1}
      />,
    );
  }

  return (
    <div ref={wrap} className={cx('fui-sheet-wrap', height != null && 'fui-sheet-wrap--sized', className)} style={{ ...style, height }} data-disabled={isDisabled || undefined}>
      <table
        {...aria}
        ref={grid}
        // A table that is edited is a grid.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
        role="grid"
        className={cx('fui-sheet', resizableColumns && 'fui-sheet--resizable')}
        tabIndex={isDisabled ? undefined : 0}
        aria-readonly={isReadOnly || undefined}
        aria-disabled={isDisabled || undefined}
        aria-multiselectable="true"
        aria-rowcount={rowCount + 1}
        aria-colcount={columns.length + 1}
        aria-activedescendant={columns.length && rowCount ? cellId(sel.anchor) : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerOver={onPointerOver}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
      >
        <colgroup>
          <col className="fui-sheet-gutter-col" />
          {columns.map((col) => <col key={col.id} style={{ width: columnWidth(widthOf(col)) }} />)}
        </colgroup>
        <thead>
          <tr>
            <td className="fui-sheet-head fui-sheet-gutter fui-sheet-corner">
              {copyIcon != null && (
                <TooltipTrigger>
                  <RACButton className="fui-icon-btn fui-sheet-copy" aria-label={copyLabel} isDisabled={isDisabled} onPress={copyAll}>
                    <span className="fui-icon-slot" aria-hidden="true">{copyIcon}</span>
                  </RACButton>
                  <Tooltip>{copyLabel}</Tooltip>
                </TooltipTrigger>
              )}
            </td>
            {columns.map((col, c) => (
              <th key={col.id} id={`${id}-h${c}`} data-col={c} className={cx('fui-sheet-head', isNumeric(col) && 'fui-num')}>
                <span className="fui-sheet-head-label">{col.header}</span>
                {resizableColumns && (
                  // Pointer only; the keyboard resizes with Alt+Shift+Left or Right in a cell.
                  <span
                    className="fui-sheet-resizer"
                    aria-hidden="true"
                    data-resizing={resizingCol === c || undefined}
                    onPointerDown={(e) => startResize(e, c)}
                    onPointerMove={moveResize}
                    onPointerUp={endResize}
                    onPointerCancel={endResize}
                    onLostPointerCapture={endResize}
                    onDoubleClick={(e) => { e.stopPropagation(); fitColumn(c); }}
                  />
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rowNodes}</tbody>
      </table>
      {/* What is wrong with the active cell, in words: reachable by keyboard and touch, and read out. */}
      {wrong && <div role="status" className="fui-sheet-problem">{invalid && <StatusMarker tone="critical">{invalid}</StatusMarker>}{wrong}</div>}
    </div>
  );
}

const isNumeric = <T extends object>(col: SheetColumn<T>) => col.numeric ?? columnKind(col) === 'number';

/** Copies text with the older clipboard command, which also works where the clipboard API is missing. */
function copyByCommand(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  const focus = document.activeElement as HTMLElement | null;
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  focus?.focus();
  return ok;
}

interface SheetRowProps {
  r: number;
  /** For the blank row at the end: what `createRow` gives, so per-row looks (dimmed, disabled, read-only) apply to it too. */
  row: object;
  /** The blank row at the end: it shows no values and is not checked. */
  isNew: boolean;
  columns: readonly SheetColumn<object>[];
  idBase: string;
  /** The whole sheet is read-only or disabled. */
  isLocked: boolean;
  /** Selected columns in this row, or -1. */
  selFrom: number;
  selTo: number;
  wholeRow: boolean;
  /** The active cell's column when it is in this row, or -1. */
  active: number;
  editor: ReactNode;
  editCol: number;
}

const SheetRow = memo(function SheetRow({ r, row, isNew, columns, idBase, isLocked, selFrom, selTo, wholeRow, active, editor, editCol }: SheetRowProps) {
  return (
    <tr aria-rowindex={r + 2}>
      <th scope="row" data-r={r} className={cx('fui-sheet-gutter', isNew && 'fui-sheet-gutter--new')} data-selected={wholeRow || undefined}>{r + 1}</th>
      {columns.map((col, c) => {
        const kind = columnKind(col);
        const value = isNew ? undefined : cellValue(row, col.id);
        const readOnly = isLocked || isCellReadOnly(col, row);
        const disabled = isCellDisabled(col, row);
        // A checkbox shows its box, unless it holds pasted text it could not read.
        const box = kind === 'checkbox' && (typeof value === 'boolean' || value == null)
          ? (value === true ? 'on' : value === null && col.isTristate ? 'mixed' : 'off') : null;
        return (
          <td
            key={col.id}
            id={`${idBase}-${r}-${c}`}
            data-r={r}
            data-c={c}
            className={cx('fui-sheet-cell', isNumeric(col) && 'fui-num', kind === 'select' && 'fui-sheet-cell--select', box && 'fui-sheet-cell--check')}
            aria-selected={c >= selFrom && c <= selTo}
            // oxlint-disable-next-line jsx-a11y/role-supports-aria-props
            aria-readonly={readOnly || undefined}
            aria-invalid={(!isNew && checkCell(col, row, columns) != null) || undefined}
            data-active={c === active || undefined}
            data-dimmed={isCellDimmed(col, row) || undefined}
          >
            {box
              // The Checkbox's own look: the same classes and state attributes.
              ? (
                <span
                  role="checkbox"
                  aria-checked={box === 'mixed' ? 'mixed' : box === 'on'}
                  aria-disabled={disabled || undefined}
                  aria-labelledby={`${idBase}-h${c}`}
                  className="fui-sheet-box fui-option"
                  data-selected={box === 'on' || undefined}
                  data-indeterminate={box === 'mixed' || undefined}
                  data-disabled={disabled || undefined}
                >
                  <span className="fui-check" />
                </span>
              )
              : <span className="fui-sheet-text">{isNew ? '' : cellText(col, row)}</span>}
            {kind === 'select' && !readOnly && c === active && c !== editCol && <span className="fui-sheet-drop" aria-hidden="true"><Arrow dir="down" /></span>}
            {c === editCol && editor}
          </td>
        );
      })}
    </tr>
  );
});

interface CellEditorProps<T extends object> {
  col: SheetColumn<T>;
  row: T;
  edit: Edit;
  labelledBy: string;
  listId: string;
  noOptionsLabel: string;
  noMatchLabel: string;
  shouldAdvanceOnEnter: boolean;
  onDone: (value: string | SheetOption | null, move: Move, refocus: boolean) => void;
}

/** The text field over the cell being edited. In a select column it filters and picks from the options. */
function CellEditor<T extends object>({ col, row, edit, labelledBy, listId, noOptionsLabel, noMatchLabel, shouldAdvanceOnEnter, onDone }: CellEditorProps<T>) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(edit.text);
  const [typed, setTyped] = useState(edit.typed);
  const options = columnKind(col) === 'select' ? columnOptions(col, row) : null;
  const [open, setOpen] = useState(edit.open && !!options);
  const want = normalize(text);
  const shown = options && typed && want ? options.filter((o) => normalize(o.label).includes(want)) : options ?? [];
  // Typing highlights the first match, so Enter takes it; where any text may stay, Enter keeps the text.
  const [index, setIndex] = useState(() => (edit.typed ? (col.allowsCustomValue ? -1 : 0) : shown.findIndex((o) => o.id === cellValue(row, col.id))));
  const at = Math.min(index, shown.length - 1);

  useLayoutEffect(() => {
    const el = input.current!;
    el.focus({ preventScroll: true });
    if (!edit.typed) el.select();
  }, [edit.typed]);
  useEffect(() => {
    if (open && at >= 0) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [open, at]);

  const keep = (move: Move) => onDone(open && at >= 0 ? shown[at] : text, move, true);
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    switch (e.key) {
      case 'Enter': e.preventDefault(); return keep(!shouldAdvanceOnEnter ? null : e.shiftKey ? 'up' : 'down');
      case 'Tab': e.preventDefault(); return keep(e.shiftKey ? 'prev' : 'next');
      case 'Escape':
        e.preventDefault();
        // The first Escape closes the list, the next one leaves the cell as it was.
        if (open && typed) return setOpen(false);
        return onDone(null, null, true);
      case 'F4': e.preventDefault(); if (options) setOpen(!open); return;
      case 'ArrowDown':
      case 'ArrowUp': {
        const down = e.key === 'ArrowDown';
        e.preventDefault();
        if (!options) return keep(down ? 'down' : 'up');
        if (!open) return setOpen(true);
        return setIndex(down ? Math.min(shown.length - 1, at + 1) : Math.max(0, at - 1));
      }
    }
  };

  return (
    <div ref={box} className="fui-sheet-editor">
      <input
        ref={input}
        className="fui-sheet-input"
        value={text}
        aria-labelledby={labelledBy}
        role={options ? 'combobox' : undefined}
        aria-expanded={options ? open : undefined}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && at >= 0 ? `${listId}-${at}` : undefined}
        aria-autocomplete={options ? 'list' : undefined}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          setTyped(true);
          if (options) { setOpen(true); setIndex(col.allowsCustomValue ? -1 : 0); }
        }}
        onKeyDown={onKeyDown}
        onBlur={() => onDone(text, null, false)}
      />
      {options && (
        <Popover className="fui-popover fui-sheet-popover" triggerRef={box} isOpen={open} onOpenChange={setOpen} isNonModal offset={-1} placement="bottom start">
          {/* A press must not take focus from the field: leaving the field ends the edit. */}
          {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions */}
          <div ref={list} id={listId} role="listbox" tabIndex={-1} aria-labelledby={labelledBy} className="fui-menu" onMouseDown={(e) => e.preventDefault()}>
            {/* An empty list still opens and says why, so a press on the cell visibly does something. */}
            {!shown.length && <div role="option" aria-selected="false" aria-disabled="true" className="fui-menu-item fui-sheet-none">{options.length ? noMatchLabel : noOptionsLabel}</div>}
            {shown.map((o, i) => (
              // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
              <div
                key={o.id}
                id={`${listId}-${i}`}
                role="option"
                tabIndex={-1}
                aria-selected={i === at}
                data-focused={i === at || undefined}
                className="fui-menu-item"
                onPointerMove={() => { if (i !== at) setIndex(i); }}
                onClick={() => onDone(o, null, true)}
              >
                <span className="fui-menu-item-label">{o.label}</span>
              </div>
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}
