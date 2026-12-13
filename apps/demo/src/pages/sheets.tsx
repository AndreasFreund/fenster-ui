import { useRef, useState } from 'react';
import {
  Button, DataSheet, StatusBar, StatusCell, sheetProblems,
  type DataSheetHandle, type SheetColumn, type SheetPasteResult, type SheetProblem,
} from '@andreasfreund/fenster-ui';
import { Example } from '../demo';
import { copyIcon } from '../icons';

interface Line {
  product: string;
  finish: string;
  /** A number; text when what was entered is not one. */
  qty: number | string | null;
  unit: string;
  /** ISO date; text when what was entered is not a date. */
  due: string;
  urgent: boolean | string;
  note: string;
}

const PRODUCTS = [
  { id: 'win-1', label: 'Casement window', finishes: ['White', 'Anthracite', 'Oak'] },
  { id: 'win-2', label: 'Tilt and turn window', finishes: ['White', 'Anthracite'] },
  { id: 'door-1', label: 'Patio door', finishes: ['White', 'Anthracite', 'Oak', 'Walnut'] },
  { id: 'sill-1', label: 'Window sill', finishes: ['Aluminium', 'Stone'] },
];
const UNITS = [{ id: 'pcs', label: 'Pieces' }, { id: 'box', label: 'Boxes' }, { id: 'pal', label: 'Pallets' }];

/** Reads 24.12.2026, 24/12/26 and 2026-12-24 as a date. Anything else stays as typed and is marked. */
function parseDate(text: string): string {
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/.exec(text);
  const iso = m ? `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : text;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso)) ? iso : text;
}

/** The app's words for yes and no; the sheet itself reads only true, false, 1 and 0. */
const parseYesNo = (text: string) => (/^(y|yes|x|true|1)$/i.test(text) ? true : /^(n|no|false|0)$/i.test(text) ? false : text);

const COLUMNS: SheetColumn<Line>[] = [
  { id: 'product', header: 'Product', width: 170, options: PRODUCTS, isRequired: true },
  {
    id: 'finish', header: 'Finish', width: 110, isRequired: true,
    // The choices follow the product in the same row.
    options: (line) => (PRODUCTS.find((p) => p.id === line.product)?.finishes ?? []).map((f) => ({ id: f, label: f })),
  },
  { id: 'qty', header: 'Qty', width: 60, kind: 'number', min: 1, isRequired: true },
  // Sills are sold by the piece, so their unit is grayed out. It can still be edited.
  { id: 'unit', header: 'Unit', width: 80, options: UNITS, isDimmed: (line) => line.product === 'sill-1' },
  {
    id: 'due', header: 'Deliver by', width: 100, numeric: true, parse: parseDate,
    validate: (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? null : 'Enter a date, such as 24.12.2026.'),
  },
  { id: 'urgent', header: 'Urgent', width: 64, kind: 'checkbox', parse: parseYesNo },
  { id: 'note', header: 'Note', width: 200 },
];

const emptyLine = (): Line => ({ product: '', finish: '', qty: null, unit: '', due: '', urgent: false, note: '' });

// The sheet has no wording of its own: the app says why a cell is wrong.
const WHY: Record<SheetProblem['reason'], string> = {
  required: 'This cell needs a value.',
  number: 'This is not a number.',
  range: 'The quantity must be 1 or more.',
  option: 'This is not one of the choices.',
  boolean: 'Enter yes or no.',
  custom: '',
};
const errorMessage = (problem: SheetProblem) => problem.message ?? WHY[problem.reason];

const SHEET = `
<DataSheet
  aria-label="Order lines"
  columns={COLUMNS}
  resizableColumns
  rows={lines}
  onChange={setLines}
  createRow={emptyLine}
  errorMessage={(p) => p.message ?? WHY[p.reason]}
  copyIcon={copyIcon}
  copyLabel="Copy table"
/>
// Before sending: every wrong cell, in reading order.
const problems = sheetProblems(COLUMNS, lines);
`;

function OrderSheet() {
  const [lines, setLines] = useState<Line[]>([
    { product: 'win-1', finish: 'White', qty: 12, unit: 'pcs', due: '2027-01-15', urgent: false, note: '' },
    { product: 'door-1', finish: 'Oak', qty: 2, unit: 'pcs', due: '2027-01-15', urgent: true, note: 'Left-hand opening' },
    { product: 'sill-1', finish: 'Stone', qty: 'twelve', unit: '', due: '15.1.27', urgent: false, note: '' },
  ]);
  const [message, setMessage] = useState('Ready');
  const sheet = useRef<DataSheetHandle>(null);
  // Empty when the order can be sent.
  const problems = sheetProblems(COLUMNS, lines);

  const onPaste = (result: SheetPasteResult) => setMessage(
    `Pasted ${result.cells} cells, corrected ${result.corrected.length}, ${result.invalid} to look at.`,
  );
  const send = () => {
    if (problems.length) sheet.current?.focusCell(problems[0].row, problems[0].column);
    else setMessage(`Sent ${lines.length} lines.`);
  };

  return (
    <>
      <DataSheet
        ref={sheet}
        aria-label="Order lines"
        columns={COLUMNS}
        resizableColumns
        rows={lines}
        onChange={setLines}
        createRow={emptyLine}
        onPaste={onPaste}
        errorMessage={errorMessage}
        copyIcon={copyIcon}
        copyLabel="Copy table"
        onCopy={() => setMessage('Copied the table.')}
        height="calc(11 * var(--row-h))"
      />
      <div className="demo-sheet-actions">
        <Button variant="primary" onPress={send}>Send order</Button>
      </div>
      <StatusBar>
        <StatusCell live>{message}</StatusCell>
        <StatusCell>
          {problems.length
            ? `${problems.length} to fix, first in row ${problems[0].row + 1}: ${errorMessage(problems[0])}`
            : 'Ready to send'}
        </StatusCell>
        <StatusCell mono>{lines.length} lines</StatusCell>
      </StatusBar>
    </>
  );
}

export function Sheets() {
  return (
    <Example
      title="Order lines"
      note="Arrow keys move, typing replaces, Enter or F2 edits, Ctrl+C and Ctrl+V copy and paste to and from a spreadsheet, Ctrl+Z undoes. Drag a header's edge to resize a column, or double-click it to fit the content. What doesn't fit its column stays and is marked; Send order jumps to the first wrong cell."
      code={SHEET}
      flush
    >
      <OrderSheet />
    </Example>
  );
}
