/** The way back as the worker runs it: `look` keeps what it found, `build` places the atoms on it. */
import { finish, look, settle, type Ready } from "../lib/backmap/job";
import type { BackRequest, BackResponse } from "./protocol";

/**
 * One desk per worker. It answers a request through `say`, more than once while atoms are placed. What goes wrong is
 * said too, as a message for the page to show, so nothing fails quietly.
 */
export function backDesk(now: () => number = () => performance.now()): (request: BackRequest, say: (message: BackResponse) => void) => void {
  let ready: Ready | null = null;
  return (request, say) => {
    const { id } = request;
    const started = now();
    try {
      if (request.kind === "look") {
        const looked = look(request.files, request.target);
        ready = looked.ready;
        say({ id, ok: true, stage: "looked", overview: looked.overview, scene: looked.scene, ms: Math.round(now() - started) });
        return;
      }
      if (!ready) throw new Error("There is nothing to place yet: no bead of the structure is known.");
      const settled = settle(ready, request.seed, (done) => say({ id, ok: true, stage: "progress", done }));
      say({ id, ok: true, stage: "built", built: finish(ready, settled, request.target, request.temperature), ms: Math.round(now() - started) });
    } catch (e) {
      say({ id, ok: false, message: e instanceof Error ? e.message : String(e) });
    }
  };
}
