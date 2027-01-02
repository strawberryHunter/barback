# Barback Design System

Visual system for Barback, guided by `PRODUCT.md` and Impeccable's craft floor.

## Aesthetic Direction
**The results part of a paper, with the tool on top.** Barback is a tool for people who run simulations. The first screen says in one sentence what the program is and has the input on the left, with a short table of facts (version, force field, library, output, licence), and a worked molecule as Figure 1 on the right. Under it, on one white page with hairlines and no bands: Validation (numbered figures and tables), Output, Other programs, Limits, Citation and references. No slogan, no large single numbers, no progress bars, no column that is highlighted because it is ours. The pages behind it (Beads to atoms, Bead types and the three of Validation) are set in the same way: `Page` and `Part` in `src/components/ui.tsx` are their frame, and no content stands in a card. The name and the glass in the wordmark are the only reference to a bar: no props, no themed wording.

### Figures and tables
- Figure 1 has no frame. The bead types are labels on the molecule (`src/lib/rails.ts`): one row above, one below, a thin line to each bead, never on top of each other. A label is a button. The molecule stands still after its one movement, and fills the stage.
- From 1280 px a section heading stands in the margin, its content beside it, under a rule in ink.
- Tabs are words with a line under the open one; filled blocks are kept for the one button that starts the work.
- Every figure has a number, axes with units, the number of molecules, what is better, and a link to its file in `validation/`. Captions stand under a figure and over a table.
- The points come from `src/data/figures.json`, written by `scripts/figures.ts` and checked by its test. Shares carry a 95 % interval from resampling whole molecules (`scripts/interval.ts`).
- Barback is a filled circle in `--mark`, the other series an open square in `--other`, in every plot. Letters are drawn at their real size, 16 px.
- Tables (`TABLE`) have a thick rule on top, a thin one under the head and one at the end, and nothing between the rows. Definitions (`TERMS`) have hairlines between the entries and none around them.
- Two shares of the same rows are marks on one scale with both numbers beside them (`DotRows`), not bars.
- A list is numbered only where the order matters: the steps of the engine, the steps of the test.
- A measure where another program is better is shown beside the others, not in a note.

## Surface & Color Roles
All colours are CSS variables in `src/index.css`; components use the token names only.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--canvas` | `#f6f8fa` | `#0c1118` | Page ground |
| `--paper` | `#ffffff` | `#131922` | Header, panels, figure and tables |
| `--side` | `#eef2f6` | `#1a222d` | Secondary fills, table heads, footer |
| `--raised` | `#e2e8ef` | `#26303e` | Hover, bar tracks |
| `--line` | `#d0d8e1` | `#364354` | Hairlines |
| `--ink` | `#111b28` | `#ecf1f6` | Text |
| `--muted` | `#4c5a6b` | `#a3b1c1` | Secondary text |
| `--accent` | `#14569e` | `#7eb8f4` | What can be pressed, and Barback's own bar in a chart |
| `--on-accent` | `#ffffff` | `#0c1118` | Text on the accent |
| `--warn` | `#aa3418` | `#ffa37a` | Cautions |
| `--mark` | `#14569e` | `#4f93d8` | Barback in a plot |
| `--other` | `#c2571a` | `#d9702f` | The other series in a plot |

- Bead and element colours belong to the chemistry (`src/lib/colours.ts`) and do not follow the theme.

## Typography
- **Headings and captions** (`.font-display`, and the captions in `Figures.tsx`): `STIX Two Text`, the face made for scientific journals, 600 for headings, 400 at 18 px for captions. Everything that is pressed, typed or read as a value stays in Plex Sans.
- **Body and controls:** `IBM Plex Sans` (400 / 500 / 600 / 700).
- **Code, file names, topology lines and aligned figures:** `IBM Plex Mono`.
- **Scale:** first `h1` 32 / 36 px; section `h2` 26 / 28 px on every page; body 17 px, lede 18 px.
- **Floor: 16 px** for every piece of HTML text, badges, legends and hints included.
- Figures in tables use `.nums`; headings balance, prose wraps pretty.

## Shape, Space and Motion
- Corners are square to the eye (2 to 3 px).
- Input and figure stand side by side from 1024 px; below that the input comes first.
- The page is 1320 px wide, 1600 px from a 1900 px window (`.page-width`); running text stops at 66 characters.
- Every screen has its own address and title, and the menu is made of links, so Back, Forward and a new tab work.
- A phone (under 640 px) gets a shorter first screen, about 6,400 px at 390: Figures 4 and 5, the table of programs and the references are each a line to tap (`PhoneFold`), and that table is a list that names the programs. Figure 3, which shows where another program is better, stays open.
- The bead types on a phone, about 4,400 px at 390: a part of the name or a size in one row with its letter or sphere on the left, the levels one family at a time without their bars, and the labels, the example drawings and the chart of all levels behind a line to tap.
- Beads to atoms: the two places for files and the examples on the left, a real result (`public/figures/melt-*.webp`, one for each mode, taken from the page itself) on the right, then the files to bring, the totals beside Backward with the better value in bold, and the limits.
- Validation on a phone: the two comparisons with other programs stay open; every other section is its heading, as a line to tap (`Part` with `fold`). Inside, a table becomes a list with each number beside its name (`MeasureRows`), so nothing is cut off at the edge.
- How it was tested (`?view=method`, second page of Validation): the rule with one real molecule, the three tests as dots with the hidden ones open, then what the tests do not show. These stay open on a phone; the definitions and checks fold.
- How it works (`?view=engine`): aspirin goes through the six steps of the engine, each with a figure of its real data from `validation/walk.json` and its details behind a line to tap; then the way back; then what each version changed, as line charts with one scale.
- A bead type that is pressed marks its bead in the picture while the others fade; the caption keeps its room, so the picture never changes size.
- A control on a phone is at least 44 px high.
- A molecule starts broadside (`src/lib/niche.ts`) and fills the stage between its two rows of labels.
- One authored movement: a chosen molecule goes from its atoms to its beads and back, once. Screens slide in from the side of their name in the menu. With reduced motion nothing moves.

## Craft Floor & Rules
- No decorative kickers or eyebrows above headings.
- No nested bordered cards; separate interior sections with single hairlines (`divide-y` / `border-t`).
- No one-sided thick accent bars on rounded boxes.
- No CSS grid wallpaper backgrounds, gradient text or glows.
- Text reaches 4.5:1 on its ground (3:1 from 24 px) in both modes.
- Every number shown in the homepage showcase and benchmarks comes directly from `src/data/provenance.json`, `validation/walk.json`, `validation/gromacs-runs.json`, or genuine `barback cg` output.
- Palette-matched browser surfaces: `::selection`, `caret-color`, scrollbars, and keyboard focus rings.
