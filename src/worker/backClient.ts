/** The page's side of the worker that places atoms: one worker, one promise per request, progress on the way. */
import type { Given } from "../lib/backmap/inputs";
import type { Built, Overview, Scene, Target } from "../lib/backmap/job";
import type { BackRequest, BackResponse } from "./protocol";

type Waiting = { resolve: (answer: Extract<BackResponse, { ok: true }>) => void; reject: (e: Error) => void; progress?: (done: number) => void };

let worker: Worker | null = null;
let next = 1;
const waiting = new Map<number, Waiting>();

function start(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./back.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (event: MessageEvent<BackResponse>) => {
    const message = event.data;
    const entry = waiting.get(message.id);
    if (!entry) return;
    if (message.ok && message.stage === "progress") {
      entry.progress?.(message.done);
      return;
    }
    waiting.delete(message.id);
    if (message.ok) entry.resolve(message);
    else entry.reject(new Error(message.message));
  };
  worker.onerror = (event) => {
    const message = event.message || "the worker that places the atoms stopped";
    for (const [id, entry] of waiting) {
      waiting.delete(id);
      entry.reject(new Error(message));
    }
    // a worker that fell over has lost what it looked at: the next request starts a new one
    worker?.terminate();
    worker = null;
  };
  return worker;
}

type Asked = BackRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

function send(request: Asked, progress?: (done: number) => void): Promise<Extract<BackResponse, { ok: true }>> {
  const id = next++;
  const w = start();
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject, progress });
    w.postMessage({ ...request, id } as BackRequest);
  });
}

/** Reads the files and says what is in them. The worker keeps what it found for `placeAtoms`. */
export async function lookAtBeads(files: Given[], target: Target): Promise<{ overview: Overview; scene: Scene | null; ms: number }> {
  const answer = await send({ kind: "look", files, target });
  if (answer.stage !== "looked") throw new Error(`the worker answered "${answer.stage}" where "looked" was asked for`);
  return { overview: answer.overview, scene: answer.scene, ms: answer.ms };
}

/** Places the atoms on what was looked at last. `temperature` is K; `onProgress` hears a number from 0 to 1. */
export async function placeAtoms(seed: number, target: Target, temperature: number, onProgress?: (done: number) => void): Promise<{ built: Built; ms: number }> {
  const answer = await send({ kind: "build", seed, target, temperature }, onProgress);
  if (answer.stage !== "built") throw new Error(`the worker answered "${answer.stage}" where "built" was asked for`);
  return { built: answer.built, ms: answer.ms };
}
