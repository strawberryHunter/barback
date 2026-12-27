/** Reads the file and works out the model, off the main thread so the page stays smooth. */
import { analyze } from "../lib/analyze";
import { createEngine, type Engine } from "../lib/automap";
import { library } from "../lib/library";
import type { Request, Response } from "./protocol";

let engine: Engine | null = null;

self.onmessage = (event: MessageEvent<Request>) => {
  const { id, text, filename, predict } = event.data;
  const t0 = performance.now();
  try {
    engine ??= createEngine(library());
    if (!text) {
      self.postMessage({ id, ok: true, analysis: { file: { name: "", format: "pdb", title: "", notes: [] }, molecules: [] }, ms: performance.now() - t0 } satisfies Response);
      return;
    }
    const analysis = analyze(text, filename, { engine, predict });
    self.postMessage({ id, ok: true, analysis, ms: performance.now() - t0 } satisfies Response);
  } catch (error) {
    self.postMessage({ id, ok: false, message: error instanceof Error ? error.message : String(error) } satisfies Response);
  }
};
