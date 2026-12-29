/** The page's side of the worker: one worker, one promise per request. */
import type { Analysis, Choice } from "../lib/analyze";
import type { Answer, FilmRequest, FilmResponse, Request, Response, Sketch } from "./protocol";

type Waiting = { resolve: (a: Answer) => void; reject: (e: Error) => void };

let worker: Worker | null = null;
let next = 1;
const waiting = new Map<number, Waiting>();

function start(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./analyze.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<Response>) => {
    const entry = waiting.get(event.data.id);
    if (!entry) return;
    waiting.delete(event.data.id);
    if (event.data.ok) entry.resolve(event.data.answer);
    else entry.reject(new Error(event.data.message));
  };
  worker.onerror = (event) => {
    const message = event.message || "the worker stopped";
    for (const [id, entry] of waiting) {
      waiting.delete(id);
      entry.reject(new Error(message));
    }
  };
  return worker;
}

/** A request without its id, one kind at a time: `Omit` on a union would lose the kinds. */
type Asked = Request extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

function send(request: Asked): Promise<Answer> {
  const id = next++;
  const w = start();
  return new Promise<Answer>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    w.postMessage({ ...request, id } as Request);
  });
}

/** What an answer must be for the caller to use it; a different kind means the worker and the page disagree. */
function expect<K extends Answer["kind"]>(answer: Answer, kind: K): Extract<Answer, { kind: K }> {
  if (answer.kind !== kind) throw new Error(`the worker answered "${answer.kind}" where "${kind}" was asked for`);
  return answer as Extract<Answer, { kind: K }>;
}

/** Builds the published models in the worker, so the first file is answered at once. */
export function warmUp(): void {
  void send({ kind: "warm" }).catch(() => {
    // the worker reports its trouble when a real file is handed in
  });
}

export async function analyzeFile(text: string, filename: string, options: { alternatives?: number; choices?: Record<number, Choice>; trajectory?: { text: string; filename: string; temperature?: number } } = {}): Promise<Analysis> {
  return expect(await send({ kind: "file", text, filename, ...options }), "analysis").analysis;
}

export async function analyzeModel(key: string, choices?: Record<number, Choice>): Promise<Analysis> {
  return expect(await send({ kind: "model", key, choices }), "analysis").analysis;
}

export async function askCatalogue(): Promise<{ models: Extract<Answer, { kind: "catalogue" }>["models"]; counts: Record<string, number> }> {
  const { models, counts } = expect(await send({ kind: "catalogue" }), "catalogue");
  return { models, counts };
}

export async function askExamples(of: string, sketches = 12): Promise<Extract<Answer, { kind: "examples" }>> {
  return expect(await send({ kind: "examples", of, sketches }), "examples");
}

export async function askSketches(keys: string[]): Promise<Sketch[]> {
  if (!keys.length) return [];
  return expect(await send({ kind: "sketches", keys }), "sketches").sketches;
}

/** Asks a second worker for the film. The promise gives the MP4; progress comes in while it is made. */
export function renderFilm(analysis: Analysis, which: number, onProgress?: (part: number) => void): Promise<{ mp4: Uint8Array; seconds: number; ms: number }> {
  const w = new Worker(new URL("./film.worker.ts", import.meta.url), { type: "module" });
  const id = next++;
  return new Promise((resolve, reject) => {
    w.onmessage = (event: MessageEvent<FilmResponse>) => {
      const message = event.data;
      if (!message.ok) {
        w.terminate();
        reject(new Error(message.message));
      } else if (message.stage === "progress") onProgress?.(message.done / message.total);
      else {
        w.terminate();
        resolve({ mp4: message.mp4, seconds: message.seconds, ms: message.ms });
      }
    };
    w.onerror = (event) => {
      w.terminate();
      reject(new Error(event.message || "the film worker stopped"));
    };
    w.postMessage({ id, analysis, which } satisfies FilmRequest);
  });
}
