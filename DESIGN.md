# Barback Design System

Visual system for Barback, guided by `PRODUCT.md` and Impeccable's craft floor.

## Aesthetic Direction
**The molecule is the page.** Painted molecules in the manner of Irving Geis and David Goodsell, on petrol green water: flat spheres with one darker crescent and an ink line. The home page opens with one molecule across its width, beads on the left of a line and atoms on the right; the line can be dragged, and it changes the water as well as the molecule. Below it a dark strip with the examples, a pale strip with the ways in and the two shares, then paper and water in turn: Validation on paper, Output on water, programs, limits and references on paper, the footer on water. A tool for people who run simulations: no slogan beyond what it does, no column that is highlighted because it is ours. The glass in the wordmark is the only reference to a bar.

### One way of painting
- `src/lib/plate.ts` is the only painter: every sphere is cast once into an owner and a depth per pixel; colours, crescents and ink follow from those two. The same input always gives the same picture. No WebGL, no image files, no generated pictures.
- Spheres have real sizes: van der Waals radii for atoms, half of sigma for beads (0.34, 0.41 and 0.47 nm across).
- `PAINT` holds the colours. Bead families keep the hue they have in the drawings (`src/lib/colours.ts`), in a softer tone.
- Names stand on the spheres, in ink, only where they fit (`seen`): types on beads, elements on atoms.
- The examples come from `src/data/plates.json`, written by `scripts/plates.ts` from the engine and checked by its test, so the first picture does not wait for the engine.
- `src/components/Plate.tsx`: `Page` (band with a title, then paper), `OnWater` (a section on water), `Halves` (beads and atoms on the two sides of a line: the page of the way back and the reader's own molecule), `Portrait` (one molecule without a ground), `Ball` (one bead size).
- On water the tokens of `.on-water` hold, by day and by night. Water under text is drawn large, so that it stays calm.
- Plots and tables stay on paper.

### Figures and tables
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
| `--canvas` | `#fbfaf4` | `#0d2a30` | Page ground |
| `--paper` | `#fbfaf4` | `#0d2a30` | Pages, panels, figures and tables |
| `--side` | `#f1efe4` | `#123840` | Secondary fills, table heads, footer |
| `--raised` | `#e5e6da` | `#1a4750` | Hover, bar tracks |
| `--line` | `#cfd4c9` | `#2c5a63` | Hairlines |
| `--ink` | `#0c2226` | `#f1efe3` | Text |
| `--muted` | `#42575a` | `#a5bfc0` | Secondary text |
| `--accent` | `#0f5c68` | `#9fd6b8` | What can be pressed |
| `--on-accent` | `#f4f1e6` | `#0c2226` | Text on the accent |
| `--warn` | `#a6321a` | `#ffa88c` | Cautions |
| `--mark` | `#00809f` | `#2f9c86` | Barback in a plot |
| `--other` | `#d4553a` | `#d9603f` | The other series in a plot |

- Water: `ground` `#17535c`, `deep` `#0f3f47`, `cream` `#f4f1e6` (`tailwind.config.js`), the same in both modes; header, bands and footer stand on it.
- The two plot colours were checked for colour blindness and contrast on both papers.
- Bead and element colours belong to the chemistry (`src/lib/colours.ts`) and do not follow the theme.

## Typography
- **Headings** (`.font-display`): `Archivo`, drawn wide (`font-stretch` 116 %), 700.
- **Everything else:** `Archivo` at its normal width (400 / 500 / 600 / 700).
- **Code, file names, topology lines and aligned figures:** `IBM Plex Mono`.
- **Scale:** opening line 60 px (76 px from a 1900 px window, 24 to 34 px on a phone); page `h1` 36 / 48 px; section `h2` 26 / 28 px; body 17 px, lede 18 px, captions 17 px.
- **Floor: 16 px** for every piece of HTML text, badges, legends and hints included.
- Figures in tables use `.nums`; headings balance, prose wraps pretty.

## Shape, Space and Motion
- What is pressed is round like a bead (`rounded-full`); what holds something has a small corner (4 to 10 px).
- One movement: the line comes in from the right edge once (1.3 s, fast at first). It does not happen for a reader who asks for less motion, and a hand on the line ends it.
- The line is a slider: arrow keys, Page Up and Down, Home and End move it.
- The page is 1320 px wide, 1600 px from a 1900 px window (`.page-width`); running text stops at 66 characters.
- Every screen has its own address and title, and the menu is made of links, so Back, Forward and a new tab work.
- A phone (under 640 px) gets a shorter first screen, about 6,400 px at 390: Figures 4 and 5, the table of programs and the references are each a line to tap (`PhoneFold`), and that table is a list that names the programs. Figure 3, which shows where another program is better, stays open.
- The bead types on a phone, about 4,400 px at 390: a part of the name or a size in one row with its letter or sphere on the left, the levels one family at a time without their bars, and the labels, the example drawings and the chart of all levels behind a line to tap.
- Beads to atoms: the two places for files and the examples on the left, a real result (`public/figures/melt-*.webp`, one for each mode, taken from the page itself) on the right, then the files to bring, the totals beside Backward with the better value in bold, and the limits.
- Validation on a phone: the two comparisons with other programs stay open; every other section is its heading, as a line to tap (`Part` with `fold`). Inside, a table becomes a list with each number beside its name (`MeasureRows`), so nothing is cut off at the edge.
- How it was tested (`?view=method`, second page of Validation): the rule with one real molecule, the three tests as dots with the hidden ones open, then what the tests do not show. These stay open on a phone; the definitions and checks fold.
- How it works (`?view=engine`): aspirin goes through the six steps of the engine, each with a figure of its real data from `validation/walk.json` and its details behind a line to tap; then the way back; then what each version changed, as line charts with one scale.
- A bead that is pressed in the opening picture says what its type means in the strip below.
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
