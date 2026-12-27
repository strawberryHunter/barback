/** The page's side of the worker: one worker, one promise per file. */
import type { Analysis } from "../lib/analyze";
import type { FilmRequest, FilmResponse, Request, Response } from "./protocol";

type Waiting = { resolve: (a: Analysis) => void; reject: (e: Error) => void };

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
    if (event.data.ok) entry.resolve(event.data.analysis);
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

function send(request: Omit<Request, "id">): Promise<Analysis> {
  const id = next++;
  const w = start();
  return new Promise<Analysis>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    w.postMessage({ ...request, id } satisfies Request);
  });
}

/** Builds the published models in the worker, so the first file is answered at once. */
export function warmUp(): void {
  void send({ text: "", filename: "" }).catch(() => {
    // the worker reports its trouble when a real file is handed in
  });
}

export function analyzeFile(text: string, filename: string, predict = false): Promise<Analysis> {
  return send({ text, filename, predict });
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
