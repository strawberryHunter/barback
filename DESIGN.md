# Barback Design System

Visual system for Barback, guided by `PRODUCT.md` and Impeccable's craft floor.

## Aesthetic Direction
**The menu card of a bar.** Barback is named after the person who works behind the bar, so the first screen is the card a guest picks up: the house list on the left, the molecule in an arched niche of the back bar in the middle, the order on the right, and the measured numbers on a torn brass bill underneath. The bar stays on the first screen, the header, the output window and the footer. The working screens are quiet paper in the same colours.

## Surface & Color Roles
All colours are CSS variables in `src/index.css`; components use the token names only.

| Token | Light | Dark | `.house` (both modes) | Role |
|---|---|---|---|---|
| `--canvas` | `#f5f8f2` | `#071914` | `#0a362a` | Page ground |
| `--paper` | `#fffffc` | `#0b231c` | `#0f4234` | Panels and tables |
| `--side` | `#eaf1e7` | `#0e2a22` | `#0d3c2f` | Secondary fills, table heads |
| `--raised` | `#dde8db` | `#183c31` | `#195443` | Hover, bar tracks |
| `--line` | `#c2d2c4` | `#2a5245` | `#3e7662` | Hairlines |
| `--ink` | `#0b241c` | `#eef5e6` | `#f1f7e8` | Text |
| `--muted` | `#425a4f` | `#a8c2b1` | `#bed5c4` | Secondary text |
| `--accent` | `#0e5842` bottle green | `#e7cd5c` brass | `#e7cd5c` brass | What can be pressed, and Barback's own bar in a chart |
| `--on-accent` | `#fafcf4` | `#0b241c` | `#0b241c` | Text on the accent |
| `--warn` | `#aa3418` | `#ffa37a` | `#ffb28c` | Cautions |

- `.house`: bottle green, for the header, the menu card, the output window and the footer.
- `.brass` with `.torn`: the bill, green ink on brass, its upper edge perforated. Used once on a page.
- `.menu-card`: the double brass rule around the menu.
- Bead and element colours belong to the chemistry (`src/lib/colours.ts`) and do not follow the theme.

## Typography
- **Display:** `Limelight` (self-hosted, one weight), for `h1`, section `h2` and large measured numbers only, from 22 px up. Never with tracking or a synthetic bold.
- **Body and controls:** `IBM Plex Sans` (400 / 500 / 600 / 700).
- **Code, file names, topology lines and aligned figures:** `IBM Plex Mono`.
- **Scale:** first `h1` 44 / 64 / 76 px; other `h1` 36 to 58 px; section `h2` 34 / 44 px; body 17 px, lede 18 px.
- **Floor: 16 px** for every piece of HTML text, badges, legends and hints included.
- Figures in tables use `.nums`; headings balance, prose wraps pretty.

## Shape, Space and Motion
- Corners are square to the eye (2 to 3 px). The one large curve is the arch of the niche.
- The menu card has three columns from 1280 px, the list above niche and order from 1024 px, and one column below, always in the order list, molecule, order.
- A molecule starts broadside and drawn back until it stays inside the arch through a whole turn (`src/lib/niche.ts`).
- One authored movement: a chosen molecule goes from its atoms to its beads and back, once. Screens slide in from the side of their name in the menu. With reduced motion nothing moves.

## Craft Floor & Rules
- No decorative kickers or eyebrows above headings.
- No nested bordered cards; separate interior sections with single hairlines (`divide-y` / `border-t`).
- No one-sided thick accent bars on rounded boxes.
- No CSS grid wallpaper backgrounds, gradient text or glows.
- Text reaches 4.5:1 on its ground (3:1 from 24 px) in both modes.
- Every number shown in the homepage showcase and benchmarks comes directly from `src/data/provenance.json`, `validation/gromacs-runs.json`, or genuine `barback cg` output.
- Palette-matched browser surfaces: `::selection`, `caret-color`, scrollbars, and keyboard focus rings.
