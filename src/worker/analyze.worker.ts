/** Reads files and works out models, off the main thread so the page stays smooth. */
import { analyze, analyzePublished } from "../lib/analyze";
import { createEngine, type Engine } from "../lib/automap";
import { place } from "../lib/depict";
import { examplesOf, countTypes } from "../lib/examples";
import { catalogue, keyOf, library } from "../lib/library";
import { typedBeads, type TypedBead } from "../lib/typing";
import type { Answer, Request, Response, Sketch } from "./protocol";

let engine: Engine | null = null;
let typed: TypedBead[] | null = null;
const drawn = new Map<string, Sketch>();

const ready = (): Engine => (engine ??= createEngine(library()));

/** A published molecule with its atoms placed for a drawing; each one is placed only once. */
function sketch(key: string): Sketch {
  const known = drawn.get(key);
  if (known) return known;
  const molecule = library().find((m) => keyOf(m) === key);
  if (!molecule) throw new Error(`there is no published model "${key}" in the library`);
  const made: Sketch = { key, id: molecule.id, name: molecule.name, chem: molecule.chem, beads: molecule.beads, flat: place(molecule.chem) };
  drawn.set(key, made);
  return made;
}

function answer(request: Request): Answer {
  switch (request.kind) {
    case "warm":
      ready();
      return { kind: "warm" };
    case "file":
      return { kind: "analysis", analysis: analyze(request.text, request.filename, { engine: ready(), alternatives: request.alternatives, choices: request.choices, trajectory: request.trajectory, compare: true, flat: true }) };
    case "model":
      return { kind: "analysis", analysis: analyzePublished(request.key, { engine: ready(), choices: request.choices, compare: true, flat: true }) };
    case "catalogue":
      typed ??= typedBeads(library());
      return { kind: "catalogue", models: catalogue(), counts: countTypes(typed) };
    case "examples": {
      typed ??= typedBeads(library());
      const examples = examplesOf(request.of, typed, library());
      return { kind: "examples", of: request.of, examples, sketches: examples.slice(0, request.sketches).map((e) => sketch(e.key)) };
    }
    case "sketches":
      return { kind: "sketches", sketches: request.keys.map(sketch) };
  }
}

self.onmessage = (event: MessageEvent<Request>) => {
  const t0 = performance.now();
  try {
    self.postMessage({ id: event.data.id, ok: true, answer: answer(event.data), ms: performance.now() - t0 } satisfies Response);
  } catch (error) {
    self.postMessage({ id: event.data.id, ok: false, message: error instanceof Error ? error.message : String(error) } satisfies Response);
  }
};
