import { describe, expect, it } from "vitest";
import { exampleFiles } from "../../scripts/make_back_example";
import { backDesk } from "./back";
import type { BackResponse } from "./protocol";

describe("the desk of the way back", () => {
  it("looks, then places the atoms on what it kept, and says how far it is", () => {
    const desk = backDesk(() => 0);
    const said: BackResponse[] = [];
    desk({ id: 1, kind: "look", files: exampleFiles(), target: "charmm" }, (m) => said.push(m));
    expect(said).toHaveLength(1);
    const looked = said[0];
    if (!looked.ok || looked.stage !== "looked") throw new Error(`the desk answered ${JSON.stringify(looked).slice(0, 200)}`);
    expect([looked.overview.known, looked.overview.atoms]).toEqual([1160, 5440]);
    expect(looked.scene?.beads.positions.length).toBe(3 * 1160);
    expect(looked.scene?.atoms).toBeNull();

    said.length = 0;
    desk({ id: 2, kind: "build", seed: 1, target: "charmm", temperature: 300 }, (m) => said.push(m));
    const progress = said.filter((m) => m.ok && m.stage === "progress").map((m) => (m as { done: number }).done);
    expect(progress.length).toBeGreaterThan(2);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress);
    expect(progress[progress.length - 1]).toBe(1);
    const last = said[said.length - 1];
    if (!last.ok || last.stage !== "built") throw new Error(`the desk answered ${JSON.stringify(last).slice(0, 200)}`);
    expect(last.built.atoms).toBe(5440);
    expect(last.built.scene.atoms?.positions.length).toBe(3 * 5440);
    expect(Object.keys(last.built.files)).toEqual(expect.arrayContaining(["atoms.gro", "topol.top", "em.mdp", "relax.mdp", "relax.sh"]));
  }, 60_000);

  it("says so when it is asked to place atoms before it has looked", () => {
    const said: BackResponse[] = [];
    backDesk(() => 0)({ id: 7, kind: "build", seed: 1, target: "amber", temperature: 300 }, (m) => said.push(m));
    expect(said).toEqual([{ id: 7, ok: false, message: "There is nothing to place yet: no bead of the structure is known." }]);
  });

  it("passes on what a file is refused for", () => {
    const said: BackResponse[] = [];
    backDesk(() => 0)({ id: 3, kind: "look", files: [{ name: "beads.gro", text: "nothing\nnot a number\n" }], target: "charmm" }, (m) => said.push(m));
    expect(said).toHaveLength(1);
    // a file that cannot be read is either a trouble in the overview or a message: never silence
    const only = said[0];
    if (only.ok && only.stage === "looked") expect(only.overview.troubles.length).toBeGreaterThan(0);
    else expect(only.ok).toBe(false);
  });
});
