# Barback Design System

Visual system for Barback, guided by `PRODUCT.md` and Impeccable's craft floor.

## Aesthetic Direction
**Light + Dark Alternating Rhythm** — inspired by precision scientific instruments and high-trust developer/science tools (Stripe / Rowan Science cadence). Warm archival laboratory stone surfaces frame dense controls and measured data, alternating against a deep obsidian-teal theater band that puts the 3D molecular renderer, real Martini 3 topology output, and CLI/MCP engine front and center.

## Surface & Color Roles

### Light Mode (Default)
| Token | RGB / Hex | Role |
|---|---|---|
| `--canvas` | `250 250 248` (`#fafaf8`) | Primary archival stone page canvas |
| `--paper` | `253 253 252` (`#fdfdfc`) | Elevated card surfaces, header pill, proof strip |
| `--side` | `243 244 240` (`#f3f4f0`) | Secondary fills, table headers, subtle wells |
| `--raised` | `234 236 230` (`#eaece6`) | Hover wells and track backgrounds |
| `--line` | `221 224 218` (`#dde0da`) | Structural hairlines and dividers |
| `--ink` | `12 18 20` (`#0c1214`) | Primary text (deep obsidian-teal charcoal) |
| `--muted` | `78 88 92` (`#4e585c`) | Secondary text (>6.5:1 on `--paper` & `--canvas`) |
| `--accent` | `13 116 92` (`#0d745c`) | **Deep Martini Emerald** — primary actions, active bars, key metrics (>5.5:1 on `--paper`) |
| `--on-accent` | `253 253 252` (`#fdfdfc`) | Text on `--accent` buttons |
| `--warn` | `180 83 9` (`#b45309`) | Alerts and cautions |

### Dark Mode & Full-Bleed Obsidian Theater Bands
| Token | RGB / Hex | Role |
|---|---|---|
| `--canvas` | `8 11 15` (`#080b0f`) | Deep slate-obsidian canvas |
| `--paper` | `14 19 26` (`#0e131a`) | Elevated dark cards |
| `--side` | `20 26 36` (`#141a24`) | Secondary fills |
| `--raised` | `28 36 48` (`#1c2430`) | Hover wells and bar tracks |
| `--line` | `39 49 64` (`#273140`) | Dark hairlines |
| `--ink` | `242 245 247` (`#f2f5f7`) | Primary dark-mode ink |
| `--muted` | `158 170 182` (`#9eaab6`) | Secondary dark-mode ink |
| `--accent` | `45 212 167` (`#2dd4a7`) | Luminous emerald accent on dark |
| `.obsidian-band` | `#090d12` | Full-bleed dark interactive showcase & closing banner |
| `.studio-stage` | `#13222b → #090d12` | Subtle deep-teal radial theater behind WebGL2 3D molecules |

## Typography
- **Display & Body:** `IBM Plex Sans` (self-hosted `@fontsource/ibm-plex-sans`, weights 400 / 500 / 600 / 700)
- **Code, Measurements & Topologies:** `IBM Plex Mono` (self-hosted `@fontsource/ibm-plex-mono`, weights 400 / 500 / 600) — reserved strictly for code, file formats, topology lines, keyboard shortcuts, and aligned data.
- **Scale & Hierarchy:**
  - Hero display `h1`: `44px` mobile / `64px` desktop (`leading: 1.0`, `tracking: -0.038em`, `weight: 600`)
  - Section display `h2`: `30px`–`40px` (`leading: 1.1`, `tracking: -0.03em`, `weight: 600`)
  - Body prose: `15px`–`17px` (`leading: 1.55–1.6`, measure `45–68ch`)
  - Navigation & primary controls: `13px`–`14px`
  - Dense metadata, badges, legends, file format hints: `12px` minimum floor
  - All quantitative figures use `tabular-nums` (`.nums`).
  - `text-wrap: balance` on headings; `text-wrap: pretty` on body copy, `dt`, `dd`, and `figcaption`.

## Craft Floor & Rules
- No decorative kickers or eyebrows above headings.
- No nested bordered cards; separate interior sections with single hairlines (`divide-y` / `border-t`).
- No one-sided thick accent bars on rounded boxes.
- No CSS grid wallpaper backgrounds, gradient text, or purple/cyan AI slop palettes.
- Every number shown in the homepage showcase and benchmarks comes directly from `src/data/provenance.json`, `validation/gromacs-runs.json`, or genuine `barback cg` output.
- Palette-matched browser surfaces: `::selection`, `caret-color`, scrollbars, and keyboard focus rings.
