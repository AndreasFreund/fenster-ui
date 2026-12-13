# fenster-ui

Compact desktop-style UI on [React Aria Components](https://react-spectrum.adobe.com/react-aria/) 1.22.
React Aria handles behaviour, keyboard and accessibility — this package adds layout, look and app-level helpers
(commands, shortcuts, appearance).

<a href="https://andreasfreund.github.io/fenster-ui/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/AndreasFreund/fenster-ui/main/.github/readme-dark.png">
    <img src="https://raw.githubusercontent.com/AndreasFreund/fenster-ui/main/.github/readme-light.png" alt="A file browser built with fenster-ui: menu bar, command bar, folder tree, file list with a state column, and status bar" width="1000">
  </picture>
</a>

## Install

```sh
npm install @andreasfreund/fenster-ui react-aria-components react-aria
```

Dedupe `react`, `react-dom`, `react-aria` and `react-aria-components` in Vite so app and library share one copy.
The [demo](https://andreasfreund.github.io/fenster-ui/) shows every component.

Peer dependencies: `react` and `react-dom` 19, `react-aria` and `react-aria-components` ^1.22.

```tsx
import '@andreasfreund/fenster-ui/style.css';
import '@andreasfreund/fenster-ui/fonts.css';
import { AppFrame, LabelsProvider, initAppearance } from '@andreasfreund/fenster-ui';

initAppearance(); // before the first render

root.render(
  <LabelsProvider labels={{ invalid: 'FAIL' }}>
    <AppFrame>…</AppFrame>
  </LabelsProvider>
);
```

## Theme, density and accent

| Attribute | Values | Default |
|---|---|---|
| `data-theme` | `light`, `dark` | follows the OS |
| `data-density` | `comfortable` | compact |

Set them on `<html>`, or on an `AppFrame` / `Root`: overlays opened inside a frame render inside it and inherit both.

The appearance API persists choices in `localStorage`:
`loadAppearance`, `saveAppearance`, `applyAppearance`, `initAppearance`, `forcedAppearance`, `resolveAccent`, `ACCENT_PRESETS`.
Set defaults for new users with `initAppearance({ theme: 'light', density: 'comfortable' })`.
A second argument forces parts regardless of what the user saved — useful for a brand accent:
`initAppearance({}, { accent: { kind: 'custom', color: '#b0005a' } })`. Forced parts don't overwrite the user's saved choice; `forcedAppearance()` returns them so a settings dialog can hide those controls.
An appearance is `{ theme: 'system' | 'light' | 'dark', accent, density: 'compact' | 'comfortable' }`, where `accent` is
a preset id or a custom colour. Presets have ids and colours; the app names them. A custom colour is adjusted until it reaches 4.5:1 against `bg`. See the demo's `src/AppearanceDialog.tsx` for a settings dialog.

## Tokens

All values live in `src/tokens.css` as CSS custom properties.

- Colour: `bg`, `bg-chrome`, `bg-button`, `bg-hover`, `bg-pressed`, `ink`, `ink-muted`, `ink-disabled`, `line`, `line-strong` (field, checkbox and switch borders, 3:1), `line-subtle` (dividers), `accent`, `accent-bg`, `focus-glow`, `info`, `info-bg`, `positive`, `positive-bg`, `caution`, `caution-bg`, `critical`, `critical-bg`, `shadow`
- Type: `fs-ui`/`lh-ui`, `fs-title`/`lh-title`, `fs-heading`/`lh-heading`, `fs-display`/`lh-display`, `fs-code`/`lh-code`, `font-sans`, `font-mono`
- Space: `space-1` … `space-5`, `pad-x`, `gap-form`, `option-gap`
- Size: `row-h`, `control-h`, `bar-h`, `icon-size`, `label-w`, `field-w`, `nav-w`, `indent`, `radius-sm`, `radius-item`, `radius-check`, and part sizes (`twist`, `check`, `marker`, `side-btn`, `thumb-w`, `switch-w`/`switch-h`, `bar-sep-h`, `progress-h`, `cal-cell-w`, `tab-lift`)

| | Compact | Comfortable |
|---|---|---|
| Body text | 13/18 | 14/20 |
| Row / control / bar | 20 / 22 / 24 | 28 / 32 / 36 |
| Spacing scale | 4 · 8 · 12 · 16 · 24 | 4 · 8 · 16 · 24 · 32 |
| Icons | 16 | 20 |

In Comfortable every pointer target is at least 24×24 px (WCAG 2.2 target size), using invisible hit areas where the drawn control is smaller. Checkbox, radio and expander sizes are chosen so their marks centre on whole pixels.

Type sizes, line heights, row/control/bar heights are `rem` — they scale with the browser's text size and round to whole
pixels. The numbers in tokens.css are their pixel values at 16px root. Other sizes are `px`. `useMetrics()` returns
current row, control and checkbox-column sizes in pixels; `useDensity()` returns the density. `accent-bg` is the accent
mixed into `bg` (22% light, 32% dark); `info-bg` and the other tone backgrounds mix 16% light, 22% dark.

## Fonts

Noto Sans and Noto Sans Mono, self-hosted through Fontsource (latin and latin-ext). `fonts.css` ships unbundled so the app's
bundler emits the font files.

## Labels and language

No wording is baked in. Visible labels are props (`ListLoadMore` / `TreeViewLoadMore`
children, `ToastRegion closeLabel` / `waitingLabel`, `ColorPicker hueLabel` / `hexLabel`, `SplitView splitterLabel`, `Dialog closeLabel`, `Callout closeLabel`, `BarSearchField clearLabel`).
The one word a component renders — the status prefix before field errors — comes from `LabelsProvider`'s `invalid`.
Optional `keyNames` localise shortcut legends (`{ Ctrl: 'Strg', Delete: 'Entf' }`). Internal button names (spin buttons,
combo box, calendar nav) come from React Aria's `I18nProvider`. Set `--fui-status-chars` to the longest status word's
length so markers line up in lists.

Layouts use logical properties and mirror in right-to-left locales.

## Components

| Component | Built on | Notes |
|---|---|---|
| `Root`, `AppFrame` | div | Base type and colours; `AppFrame` is a full-height column. Overlays render inside. |
| `SplitView`, `Pane` | div | Navigation and content panes; `resizable` adds a splitter (drag or arrow keys); `collapsible` lets it hide the navigation pane behind a rail with a show button (Enter on the splitter toggles). `orientation="vertical"` stacks the panes, with a splitter that moves up and down (not collapsible). |
| `StatusBar`, `StatusCell` | div | First cell stretches; `live` cells are announced. |
| `MenuBar`, `BarMenu`, `MenuItem`, `MenuSeparator`, `MenuGroup`, `Submenu` | `Toolbar`, `MenuTrigger`, `Menu`, `SubmenuTrigger` | `shortcut` and `icon` on items; menus switch on hover and Left/Right while open. |
| `Command`, `useCommands` | | One definition for a command's label, shortcut, icon, disabled state and action. |
| `CommandBar`, `BarTextField`, `BarSearchField`, `BarButton`, `BarSeparator`, `BarSpacer` | `TextField`, `SearchField`, `Button`, `Separator` | Bars of controls that stay in view. `BarButton icon` adds an icon; without text the button is square and needs an `aria-label`. `BarSearchField clearIcon` + `clearLabel` add a clear button, shown while the field has text. |
| `Button`, `Link` | `Button`, `Link` | `variant`: `default`, `primary`, `danger`. |
| `ToggleButton`, `ToggleButtonGroup` | same | `bar` for the bar size. |
| `Form`, `TextField`, `NumberField`, `ComboBox`, `Select`, `SelectItem`, `SelectSection`, `GroupBox` | same | Label and control columns; in a `Dialog` the control column grows with its widest content. `TextField multiline`, `mono`. `GroupBox isDisabled` disables its contents. |
| `Checkbox`, `CheckboxGroup`, `RadioGroup`, `Radio`, `Switch` | same | `isIndeterminate` on Checkbox. |
| `DateField`, `TimeField`, `DatePicker`, `Calendar` | same | |
| `Slider` | `Slider` | |
| `ColorPicker`, `ColorField`, `ColorSwatch`, `ColorSwatchPicker`, `ColorArea`, `ColorSlider`, `ColorWheel` | same | |
| `ListBox`, `ListBoxOption` | `ListBox` | Always-open list. |
| `ListView`, `ListHeader`, `ListColumn`, `ListBody`, `ListRow`, `ListCell`, `ListLoadMore` | `Table` | `numeric`, sorting (asc → desc → unsorted), `resizableColumns`, `selectionCheckboxes`, `virtualized`, drag and drop (`useDragAndDrop`). |
| `TreeView`, `TreeViewItem`, `TreeViewLoadMore` | `Tree` | Data (`TreeNode`) or JSX; `itemIcon`, `marker`, drag and drop. |
| `Tabs`, `TabList`, `Tab`, `TabPanel` | `Tabs` | Horizontal, one row. Tabs that don't fit scroll sideways; a marker at each edge with more tabs beyond it scrolls there on click (on touch, swipe). |
| `StatusMarker` | span | A coloured dot and a word: `<StatusMarker tone="critical">FAIL</StatusMarker>`. |
| `Callout` | div | Message tinted by `tone`, with an optional `marker` and `title`. `onDismiss` + `closeIcon` add a close button; the parent removes the callout. |
| `ProgressBar`, `Meter` | same | |
| `ToastRegion`, `toasts` | `UNSTABLE_Toast*` | `toasts.add({ title, description, marker }, { timeout })`. Toasts stay until closed, unless given a `timeout` (ms) or `toasts.timeout` is set. The newest three show, newest nearest the status bar; `waitingLabel(n)` counts the rest. |
| `Tooltip`, `TooltipTrigger` | same | `TooltipTrigger` wraps a focusable control. |
| `Dialog`, `DialogFooter`, `DialogTrigger` | `ModalOverlay`, `Dialog` | `isModal={false}` floats at the window's top end; `placement="center"` centres it and `over={ref}` places it in that element, such as a `Pane`. `closeIcon` adds a close button. |
| `Popover` | `Popover`, `Dialog` | A small dialog attached to its button, inside a `DialogTrigger`. Closes on Escape or a click outside. |
| `Disclosure`, `DisclosureGroup` | same | |
| `Breadcrumbs` | `Breadcrumbs` | A bar showing where the content is; place it at the top of a pane, edge to edge. |
| `TagGroup`, `Tag` | `TagGroup` | Selectable, removable tags. `onAdd` + `addLabel` show a field after the tags; Enter adds. |
| `DropZone`, `FileTrigger` | same | |
| `IconLabel`, `Arrow` | span | An icon with text; a direction triangle. |
| `useShortcuts`, `formatShortcut`, `ariaShortcut`, `matchShortcut`, `isMac` | | See Keyboard shortcuts. |

## Design guidelines

**Layout.** Bars on top, status bar at the bottom, navigation left, content right; panes divided by single lines.
Borders are 1px, corners are slightly rounded, and only menus, popovers and dialogs cast a shadow. Forms put labels
in a fixed left column; dialog buttons sit at the end, primary first. Spacing: `space-1` symbol to label, `space-2`
between buttons, `space-3` dialog padding, `space-4` between groups, `space-5` between sections.

**Type.** `display` for the page, `heading` for a section, `title` for a group or dialog, `ui` for everything else,
`code` for code, paths and status words. Emphasise with weight, not size.

**Colour.** `accent-bg` is the one highlight: selected, hovered, open, toggled. Solid `accent` means on or primary:
primary buttons, checked boxes, switches, fills, links. Text is `ink`, `ink-muted` or `ink-disabled`; only `title`,
`heading` and `display` may take `accent` (`fui-accent`). Tones are for status only and always come with a word;
`critical` only for real failures. Dark mode is dark grey on purpose, because pure black and white blur for many readers
with astigmatism; maximum contrast is the OS's job.

**Status and feedback.** State goes in a status column, not a row tint. Routine feedback goes to the status bar and
may fade; a toast is for news that arrives on its own. Errors stay until dismissed and say what happened, then what to
do. The framework knows tones, not meanings: keep the app's states in one module that maps each to a tone and a word
(see `demo/status.tsx`), and add tones with CSS: `.fui-tone--archived { --fui-tone: …; --fui-tone-bg: …; }`.

**Controls.** Text first: icons only for kinds of objects (folder, file type) and a few universal commands (new, open,
save, find, refresh, close). Icon-only controls need an `aria-label` and a tooltip; tooltips go on focusable elements
only. Labels are one or two words, sentence case; uppercase for status words only. One primary button per dialog;
`danger` only for destructive actions. Checkboxes in forms, switches for live-apply settings.

**Emphasis and state.** Make the main action prominent. One place per setting; disable what doesn't apply, hide what
never will. Show any state that filters or sorts content, and give it a way back (clear button, etc.).

**Navigation.** Selecting browses; following a link navigates, and navigation is what Back undoes. Changes to a view's
layout preview live and can be cancelled.

**Touch.** Mouse and keyboard first, usable on a phone. Tap selects; row actions need double-click or Enter.
Only panes scroll; bars scroll sideways when too narrow. The nav pane caps at 45% on narrow screens. Bars respect
safe areas; content runs edge to edge. Use `viewport-fit=cover` and `maximum-scale=1` on iOS (stops zoom into small
fields; see the demo's `index.html`).

**Motion.** None, except indeterminate progress and toast entry — both honour `prefers-reduced-motion`.

## Selection

ListView, TreeView and ListBox select like a native list. Pass `selectionMode="multiple"` for multi-select.

| Gesture | Effect |
|---|---|
| Click, arrow keys | Select one item; clicking the selected item keeps it |
| Ctrl+click (Cmd+click) | Add or remove an item |
| Shift+click, Shift+arrows | Select a range |
| Ctrl+arrows, Ctrl+Space | Move focus without selecting, toggle the focused item |
| Ctrl+A | Select all (`selectedKeys` becomes `'all'`) |
| Double-click, Enter | `onRowAction` (ListView) or `onAction` (TreeView, toggles by default) |
| `+`, `-`, `*` | Expand, collapse, expand all (TreeView) |

## Keyboard and mouse

| Situation | Behaviour |
|---|---|
| Tab | One stop per list, tree, tab row, radio group and menu bar; each field in a CommandBar is its own stop |
| Space / Enter | Activate buttons; Space toggles checkboxes (Enter doesn't) |
| Closed Select | Up/Down/Home/End change the value; Alt+Down or F4 opens it |
| Menu title | Down, Enter or Space opens with the first item highlighted, Up with the last; press-drag-release runs an item |
| Spin box | Up/Down and the mouse wheel step the value |
| Interface text | Rows, tabs, titles and labels aren't selectable text |
| Focus ring | Shown after keyboard use only |

Pointers: the arrow on controls, including disabled ones; the I-beam only in text inputs; the hand only on links; the
resize pointer on splitters and column borders; `fui-working` and `fui-busy` set the working and busy pointers.

## Keyboard shortcuts

`useShortcuts({ 'Mod+S': save })` binds shortcuts on the window; `Mod` is Ctrl, or Command on macOS. While a text field
has focus, unmodified keys and text-editing combinations go to the field. Bind each command once with `useCommands`
and pass the same `Command` to its `MenuItem`.

Only bind what the browser lets through:

- Never reaches the page: Ctrl/Cmd+N, T, W, Shift+N, Shift+T, Shift+W, Q, Tab, PageUp/PageDown.
- Reachable but reserved by users' habits: F5 / Ctrl+R, Alt+Left/Right, Ctrl+L, Ctrl+P, Ctrl+D, Ctrl+H/J,
  Ctrl+Shift+S (Firefox), Alt+F / Alt+E (Windows browser menus), Ctrl+Option+key on macOS (VoiceOver).
- Safe: Mod+S, Mod+O, Mod+F, Mod+Z, Mod+Y / Mod+Shift+Z, Mod+A, Delete (Mod+Backspace on macOS), F2, Escape, Alt+letter.

Show a shortcut in a menu only if it is bound.

## License

MIT
