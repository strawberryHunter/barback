/** Draws and encodes the film away from the page, so nothing freezes while the MP4 is written. */
import { draw, film, FPS, HEIGHT, WIDTH } from "../lib/film";
import { encode } from "../lib/video";
import type { FilmRequest, FilmResponse } from "./protocol";

const reply = (message: FilmResponse, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer);

self.onmessage = async (event: MessageEvent<FilmRequest>) => {
  const { id, analysis, which } = event.data;
  const started = performance.now();
  try {
    const f = film(analysis, which);
    const mp4 = await encode({
      width: WIDTH,
      height: HEIGHT,
      fps: FPS,
      frames: f.frames,
      draw: (ctx, i) => draw(ctx, f, i / FPS),
      onProgress: (done, total) => reply({ id, ok: true, stage: "progress", done, total }),
    });
    reply({ id, ok: true, stage: "done", mp4, seconds: f.duration, ms: Math.round(performance.now() - started) }, [mp4.buffer]);
  } catch (e) {
    reply({ id, ok: false, message: e instanceof Error ? e.message : String(e) });
  }
};
