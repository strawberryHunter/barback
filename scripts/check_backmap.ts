/**
 * The way back, checked against known answers: molecules and a dense melt whose atoms are known are turned into
 * beads, the atoms are placed again from another shape of the molecule, and the result is compared with the answer.
 * Run: npx vite-node scripts/check_backmap.ts. Lengths are nm. Writes validation/backmap.json.
 */
import { writeFileSync } from "node:fs";
import { compareMelt } from "../validation/backmap/melt";
import { NAMES } from "../validation/backmap/molecules";
import { compare } from "../validation/backmap/truth";

const round = (v: number, digits = 4) => Number(v.toFixed(digits));
const rows = NAMES.map(compare);
console.log("molecule              beads atoms shapes  off the answer (nm)  largest bond error (nm)  wrong hands  wrong double bonds  through a ring  time (ms)");
for (const { name, atoms, beads, shapes, off, bond, hands, doubles, threaded, time } of rows)
  console.log(`${name.padEnd(21)} ${String(beads).padStart(5)} ${String(atoms).padStart(5)} ${String(shapes).padStart(6)}  ${off.mean.toFixed(3)}, worst ${off.most.toFixed(3)}  ${bond.toFixed(3).padStart(23)}  ${`${hands.wrong} of ${hands.count}`.padStart(11)}  ${`${doubles.wrong} of ${doubles.count}`.padStart(18)}  ${String(threaded).padStart(14)}  ${time.toFixed(0).padStart(9)}`);

const { melt, atoms, off, report, time } = compareMelt();
console.log(`\n${melt.chains} chains of ${melt.molecule}, ${atoms} atoms, box ${melt.box.map((v) => v.toFixed(3)).join(" x ")} nm, ${melt.density.toFixed(3)} g/cm3`);
console.log(`placed in ${(time / 1000).toFixed(1)} s`);
console.log(`heavy atoms off the answer: ${off.mean.toFixed(3)} nm, worst chain ${off.most.toFixed(3)} nm`);
console.log(`beads: ${report.beads.mean.toFixed(4)} nm off (most ${report.beads.most.toFixed(4)}); bonds: ${report.bonds.mean.toFixed(4)} nm off (most ${report.bonds.most.toFixed(4)})`);
console.log(`wrong hands: ${report.hands.wrong} of ${report.hands.count}; bonds through a ring: ${report.threaded.bonds} (${report.threaded.rings} rings); closest atoms: ${report.closest?.distance.toFixed(3)} nm`);

writeFileSync(
  new URL("../validation/backmap.json", import.meta.url),
  `${JSON.stringify(
    {
      units: "nm; time in ms per molecule, melt time in s",
      molecules: rows.map((r) => ({ ...r, off: { mean: round(r.off.mean), most: round(r.off.most) }, bond: round(r.bond), time: round(r.time, 1) })),
      melt: {
        molecule: melt.molecule,
        chains: melt.chains,
        atoms,
        box: melt.box.map((v) => round(v)),
        density: round(melt.density, 3),
        seconds: round(time / 1000, 1),
        off: { mean: round(off.mean), most: round(off.most) },
        beads: { mean: round(report.beads.mean), most: round(report.beads.most) },
        bonds: { mean: round(report.bonds.mean), most: round(report.bonds.most) },
        hands: report.hands,
        threaded: report.threaded,
        closest: report.closest ? round(report.closest.distance) : null,
      },
    },
    null,
    1,
  )}\n`,
);
