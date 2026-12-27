/**
 * Turns drawn frames into an MP4, in the browser, with WebCodecs for the H.264 pictures and mp4-muxer for the
 * container. Nothing is uploaded. A browser without WebCodecs is told so plainly instead of getting a broken file.
 */
import { ArrayBufferTarget, Muxer } from "mp4-muxer";

export interface EncodeOptions {
  width: number;
  height: number;
  fps: number;
  frames: number;
  /** draws frame number i (0 based) on the canvas */
  draw: (ctx: OffscreenCanvasRenderingContext2D, i: number) => void;
  /** pictures per second of video; 720p holds up well at 4 Mbit/s */
  bitrate?: number;
  onProgress?: (done: number, total: number) => void;
}

/** The H.264 profiles to try, from the one every player reads to the ones with better pictures. */
const CODECS = ["avc1.42001f", "avc1.4d001f", "avc1.640020"];

export function canEncode(): boolean {
  return typeof VideoEncoder !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof VideoFrame !== "undefined";
}

/** Picks the first H.264 profile this browser really supports for the size asked for. */
export async function pickCodec(config: Omit<VideoEncoderConfig, "codec">): Promise<string> {
  const refused: string[] = [];
  for (const codec of CODECS) {
    const { supported } = await VideoEncoder.isConfigSupported({ ...config, codec });
    if (supported) return codec;
    refused.push(codec);
  }
  throw new Error(`this browser encodes no H.264 profile at ${config.width}x${config.height} (tried ${refused.join(", ")})`);
}

/** Draws every frame, encodes it, and gives back the finished MP4. */
export async function encode(options: EncodeOptions): Promise<Uint8Array> {
  const { width, height, fps, frames, draw, bitrate = 4_000_000, onProgress } = options;
  if (!canEncode()) throw new Error("this browser cannot make an MP4 here: it has no WebCodecs (Chrome 94+, Edge, Safari 16.4+, Firefox 130+)");
  if (frames < 1) throw new Error(`a film needs at least one frame, got ${frames}`);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("the browser gave no 2D canvas to draw the film on");

  const codec = await pickCodec({ width, height, framerate: fps, bitrate });
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: "avc", width, height, frameRate: fps }, fastStart: "in-memory" });
  // a box, so what the encoder's own callback writes is still visible to the loop below
  const failed: { error: Error | null } = { error: null };
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failed.error = e instanceof Error ? e : new Error(String(e));
    },
  });
  encoder.configure({ codec, width, height, bitrate, framerate: fps, latencyMode: "quality" });

  const perFrame = Math.round(1e6 / fps);
  for (let i = 0; i < frames; i++) {
    if (failed.error) throw new Error(`the encoder stopped at frame ${i}: ${failed.error.message}`);
    draw(ctx, i);
    const frame = new VideoFrame(canvas, { timestamp: i * perFrame, duration: perFrame });
    encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    // let the queue drain, so a long film does not eat all the memory
    if (encoder.encodeQueueSize > 12) await new Promise<void>((done) => encoder.addEventListener("dequeue", () => done(), { once: true }));
    onProgress?.(i + 1, frames);
  }
  await encoder.flush();
  encoder.close();
  if (failed.error) throw new Error(`the encoder failed: ${failed.error.message}`);
  muxer.finalize();
  return new Uint8Array(target.buffer);
}
