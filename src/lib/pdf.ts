/**
 * A small PDF writer: pages, text in the base fonts, lines, discs and boxes. Enough for the report Barback
 * hands out, and it keeps the page free of a PDF library.
 *
 * Lengths are PDF points (72 to the inch). The origin is the bottom left corner, as PDF counts it.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export const rgb = (r: number, g: number, b: number): Rgb => ({ r, g, b });

const BLACK = rgb(0, 0, 0);

/** The base fonts every reader has. */
export type Font = "Helvetica" | "Helvetica-Bold" | "Courier";

/** Widths of the Helvetica glyphs (1/1000 em) for the characters a report uses; enough to centre text. */
const WIDTH: Record<string, number> = { " ": 278, "!": 278, '"': 355, "#": 556, $: 556, "%": 889, "&": 667, "'": 191, "(": 333, ")": 333, "*": 389, "+": 584, ",": 278, "-": 333, ".": 278, "/": 278, ":": 278, ";": 278, "<": 584, "=": 584, ">": 584, "?": 556, "@": 1015, "[": 278, "\\": 278, "]": 278, "^": 469, _: 556, "`": 333, "{": 334, "|": 260, "}": 334, "~": 584, "·": 333, "×": 584, "²": 333, "→": 1000, "±": 584, "°": 400, Å: 667, "≈": 549, "…": 1000, "−": 333 };

export function textWidth(text: string, size: number, font: Font = "Helvetica"): number {
  if (font === "Courier") return (text.length * 600 * size) / 1000;
  let total = 0;
  for (const c of text) {
    if (WIDTH[c] !== undefined) total += WIDTH[c];
    else if (c >= "0" && c <= "9") total += 556;
    else if (c >= "A" && c <= "Z") total += font === "Helvetica-Bold" ? 722 : 667;
    else if (c >= "a" && c <= "z") total += "iljt".includes(c) ? 250 : font === "Helvetica-Bold" ? 611 : 556;
    else total += 556;
  }
  return (total * size) / 1000;
}

/** Turns the characters a PDF string cannot hold into ones it can. */
function pdfString(text: string): string {
  // the escapes are WinAnsi octal codes: 267 middle dot, 262 superscript two, 261 plus-minus, 205 ellipsis
  const replace: Record<string, string> = { "→": "->", "·": "\\267", "×": "x", "²": "\\262", "±": "\\261", "≈": "~", Å: "A", "–": "-", "—": "-", "−": "-", "“": '"', "”": '"', "’": "'", "…": "\\205" };
  // the table already holds PDF escapes, so a character is escaped before it is looked up, never after
  return [...text]
    .map((c) => replace[c] ?? (/[()\\]/.test(c) ? `\\${c}` : c.charCodeAt(0) > 255 ? "?" : c))
    .join("");
}

export class Page {
  readonly parts: string[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {}

  private colour(c: Rgb, stroke: boolean) {
    this.parts.push(`${c.r.toFixed(3)} ${c.g.toFixed(3)} ${c.b.toFixed(3)} ${stroke ? "RG" : "rg"}`);
  }

  text(x: number, y: number, text: string, { size = 10, font = "Helvetica" as Font, colour = BLACK, align = "left" as "left" | "centre" | "right" } = {}) {
    const w = textWidth(text, size, font);
    const at = align === "centre" ? x - w / 2 : align === "right" ? x - w : x;
    this.colour(colour, false);
    this.parts.push(`BT /${font === "Helvetica-Bold" ? "FB" : font === "Courier" ? "FC" : "FR"} ${size} Tf ${at.toFixed(2)} ${y.toFixed(2)} Td (${pdfString(text)}) Tj ET`);
    return this;
  }

  line(x1: number, y1: number, x2: number, y2: number, { width = 0.8, colour = BLACK, opacity = 1 } = {}) {
    this.colour(colour, true);
    this.parts.push(`${opacity < 1 ? `/GS${Math.round(opacity * 100)} gs ` : ""}${width.toFixed(2)} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S${opacity < 1 ? " /GS100 gs" : ""}`);
    return this;
  }

  /** A disc; `fill` paints it, `stroke` outlines it. */
  disc(x: number, y: number, r: number, { fill = null as Rgb | null, stroke = null as Rgb | null, width = 0.8, opacity = 1 } = {}) {
    const k = 0.5523 * r;
    if (fill) this.colour(fill, false);
    if (stroke) this.colour(stroke, true);
    this.parts.push(
      `${opacity < 1 ? `/GS${Math.round(opacity * 100)} gs ` : ""}${width.toFixed(2)} w ${(x + r).toFixed(2)} ${y.toFixed(2)} m ` +
        `${(x + r).toFixed(2)} ${(y + k).toFixed(2)} ${(x + k).toFixed(2)} ${(y + r).toFixed(2)} ${x.toFixed(2)} ${(y + r).toFixed(2)} c ` +
        `${(x - k).toFixed(2)} ${(y + r).toFixed(2)} ${(x - r).toFixed(2)} ${(y + k).toFixed(2)} ${(x - r).toFixed(2)} ${y.toFixed(2)} c ` +
        `${(x - r).toFixed(2)} ${(y - k).toFixed(2)} ${(x - k).toFixed(2)} ${(y - r).toFixed(2)} ${x.toFixed(2)} ${(y - r).toFixed(2)} c ` +
        `${(x + k).toFixed(2)} ${(y - r).toFixed(2)} ${(x + r).toFixed(2)} ${(y - k).toFixed(2)} ${(x + r).toFixed(2)} ${y.toFixed(2)} c ` +
        `${fill && stroke ? "B" : fill ? "f" : "S"}${opacity < 1 ? " /GS100 gs" : ""}`,
    );
    return this;
  }

  /** Several line segments in one stroke, with round ends and corners, as a bead's shape is drawn. */
  path(lines: readonly (readonly [readonly [number, number], readonly [number, number]])[], width: number, colour: Rgb, opacity = 1) {
    if (!lines.length) return this;
    this.colour(colour, true);
    const at = ([x, y]: readonly [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
    this.parts.push(
      `${opacity < 1 ? `/GS${Math.round(opacity * 100)} gs ` : ""}1 J 1 j ${width.toFixed(2)} w ` +
        `${lines.map(([a, b]) => `${at(a)} m ${at(b)} l`).join(" ")} S 0 J 0 j${opacity < 1 ? " /GS100 gs" : ""}`,
    );
    return this;
  }

  box(x: number, y: number, w: number, h: number, { fill = null as Rgb | null, stroke = null as Rgb | null, width = 0.8, opacity = 1 } = {}) {
    if (fill) this.colour(fill, false);
    if (stroke) this.colour(stroke, true);
    this.parts.push(`${opacity < 1 ? `/GS${Math.round(opacity * 100)} gs ` : ""}${width.toFixed(2)} w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${fill && stroke ? "B" : fill ? "f" : "S"}${opacity < 1 ? " /GS100 gs" : ""}`);
    return this;
  }

  /** A thick line with round ends, as the beads are drawn. */
  stroke(x1: number, y1: number, x2: number, y2: number, width: number, colour: Rgb, opacity = 1) {
    this.colour(colour, true);
    this.parts.push(`${opacity < 1 ? `/GS${Math.round(opacity * 100)} gs ` : ""}1 J ${width.toFixed(2)} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S 0 J${opacity < 1 ? " /GS100 gs" : ""}`);
    return this;
  }
}

/** The pages as one PDF file. */
export function pdf(pages: readonly Page[], meta: { title: string; author?: string; subject?: string } = { title: "" }): Uint8Array {
  if (!pages.length) throw new Error("a PDF needs at least one page");
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length; // object numbers start at 1
  };
  const fonts = [
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"),
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"),
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>"),
  ];
  const states = [10, 12, 15, 16, 18, 20, 22, 25, 26, 30, 35, 40, 50, 55, 60, 70, 75, 80, 85, 90, 95].map((a) => [a, add(`<< /Type /ExtGState /ca ${a / 100} /CA ${a / 100} >>`)] as const);
  const extg = `<< ${states.map(([a, n]) => `/GS${a} ${n} 0 R`).join(" ")} /GS100 ${add("<< /Type /ExtGState /ca 1 /CA 1 >>")} 0 R >>`;
  const pagesId = objects.length + 1 + pages.length * 2; // the page tree comes after the pages
  const kids: number[] = [];
  for (const page of pages) {
    const content = page.parts.join("\n");
    const stream = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(
      add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${page.width} ${page.height}] ` +
          `/Resources << /Font << /FR ${fonts[0]} 0 R /FB ${fonts[1]} 0 R /FC ${fonts[2]} 0 R >> /ExtGState ${extg} >> /Contents ${stream} 0 R >>`,
      ),
    );
  }
  const tree = add(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`);
  if (tree !== pagesId) throw new Error(`the page tree came out as object ${tree}, not ${pagesId}`);
  const info = add(`<< /Title (${pdfString(meta.title)}) /Author (${pdfString(meta.author ?? "Barback")}) /Subject (${pdfString(meta.subject ?? "")}) /Producer (Barback) >>`);
  const root = add(`<< /Type /Catalog /Pages ${tree} 0 R >>`);
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const start = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
