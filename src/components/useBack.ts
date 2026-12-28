/** What the page of the way back holds: the files, what was read in them, and the atoms once they are placed. */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Given } from "../lib/backmap/inputs";
import type { Built, Overview, Scene, Target } from "../lib/backmap/job";
import { withFiles, type BackExample } from "../lib/backpage";
import { lookAtBeads, placeAtoms } from "../worker/backClient";

/** Atoms up to which the placing starts by itself as soon as every bead is known; a larger system waits for the button. */
export const PLACES_BY_ITSELF = 200_000;

export interface Placed {
  built: Built;
  ms: number;
  seed: number;
  target: Target;
  /** K */
  temperature: number;
}

export interface BackJob {
  files: Given[];
  target: Target;
  /** K */
  temperature: number;
  seed: number;
  isLooking: boolean;
  overview: Overview | null;
  scene: Scene | null;
  /** from 0 to 1 while the atoms are placed; null when they are not */
  progress: number | null;
  placed: Placed | null;
  error: string | null;
  /** the key of the example that is being fetched */
  fetching: string | null;
  add: (files: Given[]) => void;
  /** these files instead of the ones before; `thenPlace` starts the placing as soon as they are read */
  replace: (files: Given[], thenPlace?: boolean) => void;
  remove: (name: string) => void;
  clear: () => void;
  setTarget: (target: Target) => void;
  setTemperature: (kelvin: number) => void;
  place: () => void;
  /** places again from another start */
  another: () => void;
  open: (example: BackExample) => Promise<void>;
}

const say = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useBack(): BackJob {
  const [files, setFiles] = useState<Given[]>([]);
  const [target, setTargetOnly] = useState<Target>("charmm");
  const [temperature, setTemperatureOnly] = useState(300);
  const [seed, setSeed] = useState(1);
  const [isLooking, setLooking] = useState(false);
  const [looked, setLooked] = useState<{ overview: Overview; scene: Scene | null } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState<string | null>(null);
  /** every change of the files or the force field gets a number; an answer to an older number is dropped */
  const ticket = useRef(0);
  const placesNext = useRef(false);

  const run = useCallback(async (withSeed: number, withTarget: Target, kelvin: number) => {
    const mine = ticket.current;
    setProgress(0);
    setError(null);
    try {
      const { built, ms } = await placeAtoms(withSeed, withTarget, kelvin, (done) => {
        if (ticket.current === mine) setProgress(done);
      });
      if (ticket.current === mine) setPlaced({ built, ms, seed: withSeed, target: withTarget, temperature: kelvin });
    } catch (e) {
      if (ticket.current === mine) setError(say(e));
    } finally {
      if (ticket.current === mine) setProgress(null);
    }
  }, []);

  // the latest settings, for the placing that starts by itself
  const settings = useRef({ seed, target, temperature });
  settings.current = { seed, target, temperature };

  useEffect(() => {
    const mine = ++ticket.current;
    setPlaced(null);
    setProgress(null);
    if (!files.length) {
      setLooked(null);
      setLooking(false);
      setError(null);
      return;
    }
    setLooking(true);
    setError(null);
    lookAtBeads(files, target)
      .then((answer) => {
        if (ticket.current !== mine) return;
        setLooked(answer);
        setLooking(false);
        const { overview } = answer;
        const isComplete = overview.known > 0 && overview.left === 0 && overview.troubles.length === 0;
        if (overview.known > 0 && (placesNext.current || (isComplete && overview.atoms <= PLACES_BY_ITSELF))) void run(settings.current.seed, target, settings.current.temperature);
        placesNext.current = false;
      })
      .catch((e: unknown) => {
        if (ticket.current !== mine) return;
        setLooked(null);
        setLooking(false);
        setError(say(e));
      });
  }, [files, target, run]);

  const add = useCallback((more: Given[]) => setFiles((before) => withFiles(before, more)), []);
  const replace = useCallback((these: Given[], thenPlace = false) => {
    placesNext.current = thenPlace;
    setSeed(1);
    setFiles(withFiles([], these));
  }, []);
  const remove = useCallback((name: string) => setFiles((before) => before.filter((file) => file.name !== name)), []);
  const clear = useCallback(() => setFiles([]), []);
  const setTarget = useCallback((next: Target) => setTargetOnly(next), []);
  // the files that were written say the old temperature, so they go
  const setTemperature = useCallback((kelvin: number) => {
    setTemperatureOnly(kelvin);
    setPlaced(null);
  }, []);
  const place = useCallback(() => void run(seed, target, temperature), [run, seed, target, temperature]);
  const another = useCallback(() => {
    setSeed(seed + 1);
    void run(seed + 1, target, temperature);
  }, [run, seed, target, temperature]);

  const open = useCallback(
    async (example: BackExample) => {
      setFetching(example.key);
      setError(null);
      try {
        const fetched = await Promise.all(
          example.files.map(async (path) => {
            const response = await fetch(`${import.meta.env.BASE_URL}example/${path}`);
            if (!response.ok) throw new Error(`The example file ${path} could not be read (${response.status}).`);
            return { name: path.slice(path.lastIndexOf("/") + 1), text: await response.text() };
          }),
        );
        replace(fetched, true);
      } catch (e) {
        setError(say(e));
      } finally {
        setFetching(null);
      }
    },
    [replace],
  );

  return { files, target, temperature, seed, isLooking, overview: looked?.overview ?? null, scene: placed?.built.scene ?? looked?.scene ?? null, progress, placed, error, fetching, add, replace, remove, clear, setTarget, setTemperature, place, another, open };
}
