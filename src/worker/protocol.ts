/** What the page and the worker say to each other. */
import type { Analysis } from "../lib/analyze";

export interface Request {
  id: number;
  /** an empty text only warms the worker up, so the published models are ready before the first file */
  text: string;
  filename: string;
  predict?: boolean;
}

export type Response =
  | { id: number; ok: true; analysis: Analysis; ms: number }
  | { id: number; ok: false; message: string };

export interface FilmRequest {
  id: number;
  analysis: Analysis;
  which: number;
}

export type FilmResponse =
  | { id: number; ok: true; stage: "progress"; done: number; total: number }
  | { id: number; ok: true; stage: "done"; mp4: Uint8Array; seconds: number; ms: number }
  | { id: number; ok: false; message: string };
