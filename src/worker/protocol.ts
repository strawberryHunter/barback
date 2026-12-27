/** What the page and the worker say to each other. One request, one answer, matched by `id`. */
import type { Analysis, Choice } from "../lib/analyze";
import type { Example } from "../lib/examples";
import type { CatalogueEntry, LibraryBead } from "../lib/library";
import type { Point } from "../lib/layout";
import type { Chem } from "../lib/perceive";

/** A published molecule as a thumbnail needs it: the chemistry, the beads, and where its atoms go in a drawing. */
export interface Sketch {
  key: string;
  id: string;
  name: string;
  chem: Chem;
  beads: LibraryBead[];
  flat: Point[];
}

export type Request =
  | { id: number; kind: "warm" }
  /** read a structure file and work the model out; `choices` are what a person picked, by molecule */
  | { id: number; kind: "file"; text: string; filename: string; alternatives?: number; choices?: Record<number, Choice> }
  /** a published model opened by its key, without a file */
  | { id: number; kind: "model"; key: string; choices?: Record<number, Choice> }
  /** the list of published models and how many published beads each type has */
  | { id: number; kind: "catalogue" }
  /** the published groups of a bead type or of a level, and sketches of the molecules they are in */
  | { id: number; kind: "examples"; of: string; sketches: number }
  /** sketches of named published molecules, for the thumbnails beside a vote */
  | { id: number; kind: "sketches"; keys: string[] };

export type Answer =
  | { kind: "warm" }
  | { kind: "analysis"; analysis: Analysis }
  | { kind: "catalogue"; models: CatalogueEntry[]; counts: Record<string, number> }
  | { kind: "examples"; of: string; examples: Example[]; sketches: Sketch[] }
  | { kind: "sketches"; sketches: Sketch[] };

export type Response = { id: number; ok: true; answer: Answer; ms: number } | { id: number; ok: false; message: string };

export interface FilmRequest {
  id: number;
  analysis: Analysis;
  which: number;
}

export type FilmResponse =
  | { id: number; ok: true; stage: "progress"; done: number; total: number }
  | { id: number; ok: true; stage: "done"; mp4: Uint8Array; seconds: number; ms: number }
  | { id: number; ok: false; message: string };
