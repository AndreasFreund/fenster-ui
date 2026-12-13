import { useMemo, useState } from 'react';
import { Collection, type Key, type Selection, type SortDescriptor } from 'react-aria-components';
import {
  BarButton, BarSearchField, BarSpacer, Button, Checkbox, CheckboxGroup, CommandBar, Dialog, DialogFooter, Form, IconLabel,
  ListBody, ListBox, ListBoxOption, ListCell, ListColumn, ListHeader, ListLoadMore, ListRow, ListView, Tab, TabList,
  TabPanel, Tabs, Tag, TagGroup, TreeView, TreeViewItem, TreeViewSection, useDragAndDrop, type TreeNode,
} from '@andreasfreund/fenster-ui';
import { copy } from '../copy';
import { FOLDERS, initialFiles, makeLog, pathOf, tree, type FileRow } from '../data';
import { Example, useDemo } from '../demo';
import { closeIcon, fileIcon, fileKind, lockIcon, treeIcon } from '../icons';
import { Status } from '../status';

/** The file list's optional columns; Name always shows. */
const COLUMNS = [
  { id: 'kind', label: 'Kind' },
  { id: 'size', label: 'Size' },
  { id: 'modified', label: 'Modified' },
  { id: 'status', label: 'State' },
];

const LIST = `
<ListView aria-label="Files" selectionMode="multiple" resizableColumns
  sortDescriptor={sort} onSortChange={setSort} onRowAction={open}>
  <ListHeader>
    <ListColumn id="name" isRowHeader allowsSorting allowsResizing>Name</ListColumn>
    <ListColumn id="size" numeric allowsSorting allowsResizing>Size</ListColumn>
    <ListColumn id="status" allowsResizing>State</ListColumn>
  </ListHeader>
  <ListBody items={files}>
    {(f) => (
      <ListRow id={f.id}>
        <ListCell><IconLabel icon={fileIcon(f.name)}>{f.name}</IconLabel></ListCell>
        <ListCell numeric>{f.size}</ListCell>
        <ListCell><Status kind={f.status} /></ListCell>
      </ListRow>
    )}
  </ListBody>
</ListView>`;

function FilesExample() {
  const { say, contentRef } = useDemo();
  const [filter, setFilter] = useState('');
  const [rowSel, setRowSel] = useState<Selection>(new Set(['payments.ts']));
  const [sort, setSort] = useState<SortDescriptor | undefined>(undefined);
  const [columns, setColumns] = useState(COLUMNS.map((c) => c.id));
  // View options previews live; this holds the columns to return to on Cancel while it is open.
  const [columnsBefore, setColumnsBefore] = useState<string[] | null>(null);
  const viewOpen = columnsBefore !== null;
  const cancelView = () => { if (columnsBefore) setColumns(columnsBefore); setColumnsBefore(null); };
  const shows = (id: string) => columns.includes(id);
  // A hidden column can't sort the list: the state that orders the rows must be on screen.
  const activeSort = sort && (sort.column === 'name' || shows(String(sort.column))) ? sort : undefined;

  const visible = useMemo(() => initialFiles.filter((f) => f.name.toLowerCase().includes(filter.trim().toLowerCase())), [filter]);
  const sorted = useMemo(() => {
    if (!activeSort) return visible;
    const k = activeSort.column as keyof FileRow;
    const out = [...visible].sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0));
    return activeSort.direction === 'descending' ? out.reverse() : out;
  }, [visible, activeSort]);
  // Ctrl+A gives 'all': that means every visible row.
  const selected = rowSel === 'all' ? visible : initialFiles.filter((f) => rowSel.has(f.id));

  return (
    <>
      <CommandBar aria-label="List actions">
        <BarButton isDisabled={viewOpen} onPress={() => setColumnsBefore(columns)}>View options</BarButton>
        <BarSpacer />
        <BarSearchField aria-label="Filter files" placeholder="Filter files" clearIcon={closeIcon} clearLabel={copy.clearFilter} value={filter} onChange={setFilter} />
      </CommandBar>
      <ListView aria-label="Files" selectionMode="multiple" selectedKeys={rowSel} onSelectionChange={setRowSel} sortDescriptor={activeSort} onSortChange={setSort} resizableColumns onRowAction={(k) => say(`Opened ${k}.`)}>
        <ListHeader>
          <ListColumn id="name" isRowHeader allowsSorting allowsResizing defaultWidth="2fr" minWidth={100}>Name</ListColumn>
          {shows('kind') && <ListColumn id="kind" allowsResizing defaultWidth="1fr" minWidth={80}>Kind</ListColumn>}
          {shows('size') && <ListColumn id="size" numeric allowsSorting allowsResizing defaultWidth="1fr" minWidth={60}>Size</ListColumn>}
          {shows('modified') && <ListColumn id="modified" numeric allowsSorting allowsResizing defaultWidth="1.5fr" minWidth={120}>Modified</ListColumn>}
          {shows('status') && <ListColumn id="status" allowsResizing defaultWidth={90} minWidth={70}>State</ListColumn>}
        </ListHeader>
        <ListBody items={sorted} renderEmptyState={() => 'No files match the filter.'}>
          {(f) => (
            <ListRow id={f.id}>
              <ListCell><IconLabel icon={fileIcon(f.name)}>{f.name}</IconLabel></ListCell>
              {shows('kind') && <ListCell>{fileKind(f.name)}</ListCell>}
              {shows('size') && <ListCell numeric>{f.size.toLocaleString('en-US')}</ListCell>}
              {shows('modified') && <ListCell numeric>{f.modified}</ListCell>}
              {shows('status') && <ListCell><Status kind={f.status} /></ListCell>}
            </ListRow>
          )}
        </ListBody>
      </ListView>
      <p className="demo-readout fui-mono fui-muted">
        {visible.length === initialFiles.length ? `${initialFiles.length} files` : `${visible.length} of ${initialFiles.length} files`}
        {' · '}Selected: {selected.length ? selected.map((f) => f.name).join(', ') : 'none'}
      </p>
      <Dialog title="View options" isModal={false} placement="center" over={contentRef} isOpen={viewOpen} onOpenChange={(open) => { if (!open) cancelView(); }}>
        <Form onSubmit={(e) => { e.preventDefault(); setColumnsBefore(null); }}>
          <CheckboxGroup label="Columns" value={columns} onChange={setColumns} description="Name always shows. The list changes as you choose.">
            {COLUMNS.map((c) => <Checkbox key={c.id} value={c.id}>{c.label}</Checkbox>)}
          </CheckboxGroup>
          <DialogFooter className="fui-form-full">
            <Button variant="primary" type="submit">OK</Button>
            <Button onPress={cancelView}>Cancel</Button>
          </DialogFooter>
        </Form>
      </Dialog>
    </>
  );
}

function LogExample() {
  const [log, setLog] = useState(() => makeLog(0, 300));
  const [loading, setLoading] = useState(false);
  const [logSel, setLogSel] = useState<Selection>(new Set());
  const [sort, setSort] = useState<SortDescriptor | undefined>(undefined);
  const sorted = useMemo(() => {
    if (!sort) return log;
    const k = sort.column as 'id' | 'time' | 'status';
    const out = [...log].sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0));
    return sort.direction === 'descending' ? out.reverse() : out;
  }, [log, sort]);
  const loadMore = () => {
    if (loading || log.length >= 3000) return;
    setLoading(true);
    setTimeout(() => { setLog((l) => [...l, ...makeLog(l.length, 300)]); setLoading(false); }, 400);
  };
  return (
    <>
      <ListView aria-label="Log" virtualized height="calc(11 * var(--row-h))" selectionMode="multiple" selectionCheckboxes selectedKeys={logSel} onSelectionChange={setLogSel} sortDescriptor={sort} onSortChange={setSort}>
        <ListHeader>
          <ListColumn id="id" numeric allowsSorting width={70}>No.</ListColumn>
          <ListColumn id="time" numeric allowsSorting width={90}>Time</ListColumn>
          <ListColumn id="status" allowsSorting width={80}>Level</ListColumn>
          <ListColumn id="text" isRowHeader>Message</ListColumn>
        </ListHeader>
        <ListBody>
          <Collection items={sorted}>
            {(r) => (
              <ListRow id={r.id}>
                <ListCell numeric>{r.id + 1}</ListCell>
                <ListCell numeric>{r.time}</ListCell>
                <ListCell><Status kind={r.status} /></ListCell>
                <ListCell>{r.text}</ListCell>
              </ListRow>
            )}
          </Collection>
          {log.length < 3000 && <ListLoadMore isLoading={loading} onLoadMore={loadMore}>{copy.loadingMore}</ListLoadMore>}
        </ListBody>
      </ListView>
      <p className="demo-readout fui-mono fui-muted">
        {log.length} rows loaded · Selected: {logSel === 'all' ? 'all' : logSel.size || 'none'}
      </p>
    </>
  );
}

const AUTHORS = ['Ada', 'Grace', 'Linus', 'Margaret', 'Ken'];
const WORDS = 'the migration needs a second look before we merge it because payments still read the old column and the nightly job writes both'.split(' ');
/** Comments of one to five lines, made up the same way on every render. */
const comments = Array.from({ length: 2000 }, (_, i) => ({
  id: i,
  time: `${String(8 + (i % 10)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`,
  author: AUTHORS[i % AUTHORS.length],
  text: Array.from({ length: 4 + ((i * 37) % 9) * 6 }, (_, w) => WORDS[(i + w) % WORDS.length]).join(' '),
}));

const MULTILINE = `
<ListView aria-label="Comments" multiline virtualized height="calc(11 * var(--row-h))">
  …
  <ListCell multiline>{c.text}</ListCell>
`;

function CommentsExample() {
  return (
    <ListView aria-label="Comments" multiline virtualized height="calc(11 * var(--row-h))">
      <ListHeader>
        <ListColumn id="time" numeric width={70}>Time</ListColumn>
        <ListColumn id="author" width={100}>Author</ListColumn>
        <ListColumn id="text" isRowHeader>Comment</ListColumn>
      </ListHeader>
      <ListBody items={comments}>
        {(c) => (
          <ListRow id={c.id}>
            <ListCell numeric>{c.time}</ListCell>
            <ListCell>{c.author}</ListCell>
            <ListCell multiline>{c.text}</ListCell>
          </ListRow>
        )}
      </ListBody>
    </ListView>
  );
}

export function Lists() {
  return (
    <>
      <Example
        title="Sorting, resizing and columns"
        note="A header press sorts ascending, then descending, then not at all. Drag a column border to resize. View options floats over this pane without blocking it: the list changes as you choose, and Cancel puts the columns back."
        code={LIST}
        flush
      >
        <FilesExample />
      </Example>
      <Example title="Many rows" note="Virtualized: only visible rows render. Loads more on scroll. Selection checkboxes as an alternative to click." flush>
        <LogExample />
      </Example>
      <Example
        title="Rows with more than one line"
        note="With multiline, rows grow with their content and a multiline cell wraps; the other cells keep one line. Virtualized too: each row is measured as it renders, so all 2,000 comments are in one list."
        code={MULTILINE}
        flush
      >
        <CommentsExample />
      </Example>
    </>
  );
}

const TREE = `
<TreeView aria-label="Folders" items={tree} itemIcon={treeIcon}
  selectedKeys={selected} onSelectionChange={setSelected}
  expandedKeys={expanded} onExpandedChange={setExpanded} />`;

const SECTIONS = `
<TreeView aria-label="Workspace">
  <TreeViewSection title="Pinned">
    <TreeViewItem id="schema" label="schema.sql" icon={<>{fileIcon('schema.sql')}{lockIcon}</>} />
  </TreeViewSection>
  <TreeViewSection aria-label="Files">
    <TreeViewItem id="env" label=".env" icon={fileIcon('.env')} dimmed />
  </TreeViewSection>
</TreeView>`;

function SectionsExample() {
  return (
    <TreeView aria-label="Workspace" defaultExpandedKeys={['config']}>
      <TreeViewSection title="Pinned">
        <TreeViewItem id="schema" label="schema.sql" icon={<>{fileIcon('schema.sql')}{lockIcon}</>} />
        <TreeViewItem id="readme" label="README.md" icon={fileIcon('README.md')} />
      </TreeViewSection>
      <TreeViewSection aria-label="Files">
        <TreeViewItem id="config" label="config" icon={({ isExpanded }) => treeIcon({ id: 'config', label: 'config' }, { isExpanded, hasChildItems: true })}>
          <TreeViewItem id="app" label="app.json" icon={fileIcon('app.json')} />
          <TreeViewItem id="env" label=".env" icon={fileIcon('.env')} dimmed />
        </TreeViewItem>
        <TreeViewItem id="main" label="main.ts" icon={fileIcon('main.ts')} />
        <TreeViewItem id="old" label="main.old.ts" icon={fileIcon('main.old.ts')} dimmed />
      </TreeViewSection>
    </TreeView>
  );
}

export function Trees() {
  const { say } = useDemo();
  const [treeSel, setTreeSel] = useState<Selection>(new Set(['api']));
  const [expanded, setExpanded] = useState<Set<Key>>(new Set(['proj', 'src', 'api', 'db']));
  const [files, setFiles] = useState(initialFiles);
  const fileDrag = useDragAndDrop<FileRow>({
    getItems: (keys) => [...keys].map((k) => ({ 'application/x-fui-file': String(k), 'text/plain': String(k) })),
  });
  const folderDrop = useDragAndDrop<TreeNode>({
    acceptedDragTypes: ['application/x-fui-file'],
    getDropOperation: (target) => (target.type === 'item' && target.dropPosition === 'on' && FOLDERS.has(target.key) ? 'move' : 'cancel'),
    onItemDrop: async (e) => {
      const ids = await Promise.all(e.items.map((i) => (i.kind === 'text' ? i.getText('application/x-fui-file') : '')));
      const moved = files.filter((f) => ids.includes(f.id));
      if (!moved.length) return;
      setFiles((fs) => fs.filter((f) => !ids.includes(f.id)));
      say(`Moved ${moved.length === 1 ? moved[0].name : `${moved.length} files`} to ${pathOf.get(e.target.key)}.`);
    },
  });
  const key = treeSel === 'all' ? undefined : [...treeSel][0];
  return (
    <>
      <Example
        title="Tree"
        note="Rows run edge to edge. Icons show object kind; markers show state. +/- expand and collapse; * expands the full subtree."
        code={TREE}
        flush
      >
        <TreeView aria-label="Folders" itemIcon={treeIcon} items={tree} selectedKeys={treeSel} onSelectionChange={setTreeSel} expandedKeys={expanded} onExpandedChange={setExpanded} />
        <p className="demo-readout fui-mono fui-muted">Selected: {(key !== undefined && pathOf.get(key)) || 'none'}</p>
      </Example>
      <Example
        title="Sections and dimmed rows"
        note="A section has a heading, or without one a line above it. Dimmed rows, here hidden and old files, stay selectable. The icon slot fits two icons."
        code={SECTIONS}
        flush
      >
        <SectionsExample />
      </Example>
      <Example title="Drag and drop" note="Drag a file from the list onto a folder in the tree. Only folders accept the drop." flush>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', alignItems: 'start' }}>
          <TreeView aria-label="Target folders" itemIcon={treeIcon} items={tree} defaultExpandedKeys={['proj', 'src']} dragAndDropHooks={folderDrop.dragAndDropHooks} />
          <ListView aria-label="Files to move" selectionMode="multiple" dragAndDropHooks={fileDrag.dragAndDropHooks}>
            <ListHeader>
              <ListColumn id="name" isRowHeader>Name</ListColumn>
            </ListHeader>
            <ListBody items={files} renderEmptyState={() => 'Every file was moved.'}>
              {(f) => (
                <ListRow id={f.id}>
                  <ListCell><IconLabel icon={fileIcon(f.name)}>{f.name}</IconLabel></ListCell>
                </ListRow>
              )}
            </ListBody>
          </ListView>
        </div>
      </Example>
    </>
  );
}

export function Smaller() {
  const [labels, setLabels] = useState(['backend', 'billing', 'nightly']);
  return (
    <>
      <Example title="List box" note="An always-open list for a handful of choices.">
        <ListBox aria-label="Workers" selectionMode="multiple" defaultSelectedKeys={['w2']} style={{ width: 160 }}>
          {[1, 2, 3, 4, 5, 6].map((n) => <ListBoxOption key={n} id={`w${n}`}>{`Worker ${n}`}</ListBoxOption>)}
        </ListBox>
      </Example>
      <Example title="Tabs" note="One row; overflow scrolls sideways. Disabled tabs stay visible.">
        <Tabs defaultSelectedKey="general">
          <TabList aria-label="Settings">
            <Tab id="general">General</Tab>
            <Tab id="network">Network</Tab>
            <Tab id="history" isDisabled>History</Tab>
          </TabList>
          <TabPanel id="general">Name, owner and description of the service.</TabPanel>
          <TabPanel id="network">Host, port and timeouts.</TabPanel>
          <TabPanel id="history">Past changes.</TabPanel>
        </Tabs>
      </Example>
      <Example title="Tabs heading a view" note="With flush, the tab row's line runs edge to edge and the panel fills the rest of the height without a frame, for a pane's content." flush>
        <div style={{ height: 'calc(8 * var(--row-h))', display: 'flex', flexDirection: 'column' }}>
          <Tabs flush defaultSelectedKey="files">
            <TabList aria-label="Views">
              <Tab id="files">Files</Tab>
              <Tab id="notes">Notes</Tab>
            </TabList>
            <TabPanel id="files">
              <ListView aria-label="Files">
                <ListHeader>
                  <ListColumn id="name" isRowHeader>Name</ListColumn>
                </ListHeader>
                <ListBody items={initialFiles}>
                  {(f) => (
                    <ListRow id={f.id}>
                      <ListCell><IconLabel icon={fileIcon(f.name)}>{f.name}</IconLabel></ListCell>
                    </ListRow>
                  )}
                </ListBody>
              </ListView>
            </TabPanel>
            <TabPanel id="notes"><p style={{ margin: 'var(--space-3)' }}>The panel scrolls when its content is taller.</p></TabPanel>
          </Tabs>
        </div>
      </Example>
      <Example title="Tags" note="Type a label and press Enter to add it. Backspace or the tag's button removes one.">
        <TagGroup
          label="Labels"
          addLabel="Add label"
          onAdd={(text) => setLabels((l) => (l.includes(text) ? l : [...l, text]))}
          onRemove={(keys) => setLabels((l) => l.filter((x) => !keys.has(x)))}
        >
          {labels.map((l) => <Tag key={l} id={l}>{l}</Tag>)}
        </TagGroup>
      </Example>
    </>
  );
}
