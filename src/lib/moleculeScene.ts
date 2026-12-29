/** Converts a single mapped MoleculeResult (Angstrom) into a 3D Scene (nm) for SceneView. */
import type { MoleculeResult } from "./analyze";
import type { Scene } from "./backmap/job";
import { numberOf, tellingElement } from "./backmap/job";
import { beadBonds } from "./geometry";

/**
 * Builds a Scene centered around the origin in a padded cubic box (nm).
 * Returns null when the molecule lacks 3D coordinates or beads.
 */
export function moleculeToScene(
  molecule: Pick<MoleculeResult, "chem" | "beads" | "xyz">,
): Scene | null {
  const { chem, beads, xyz } = molecule;
  if (!xyz.length || !beads.length || xyz.length < chem.atoms.length) return null;

  const atomCount = chem.atoms.length;
  const beadCount = beads.length;

  // Convert Angstrom -> nm and compute centroid
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < atomCount; i++) {
    cx += xyz[i][0] / 10;
    cy += xyz[i][1] / 10;
    cz += xyz[i][2] / 10;
  }
  cx /= atomCount;
  cy /= atomCount;
  cz /= atomCount;

  const atomPositions = new Float32Array(atomCount * 3);
  const atomElements = new Uint8Array(atomCount);
  let maxExtent = 0;
  for (let i = 0; i < atomCount; i++) {
    const x = xyz[i][0] / 10 - cx;
    const y = xyz[i][1] / 10 - cy;
    const z = xyz[i][2] / 10 - cz;
    atomPositions[3 * i] = x;
    atomPositions[3 * i + 1] = y;
    atomPositions[3 * i + 2] = z;
    atomElements[i] = numberOf(chem.atoms[i].el);
    maxExtent = Math.max(maxExtent, Math.abs(x), Math.abs(y), Math.abs(z));
  }

  // Compute bead positions (mean of member atoms, weighted 0.5 for shared atoms)
  const beadPositions = new Float32Array(beadCount * 3);
  const beadHeavy = new Uint8Array(beadCount);
  const beadElement = new Uint8Array(beadCount);
  const beadMolecule = new Int32Array(beadCount);
  const beadWater = new Uint8Array(beadCount);
  const atomOwner = new Uint32Array(atomCount);
  const atomOwned = new Uint8Array(atomCount);

  for (let k = 0; k < beadCount; k++) {
    const bead = beads[k];
    const sharedSet = new Set(bead.shared);
    if (bead.atoms.length > 0) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let wt = 0;
      const els: number[] = [];
      for (const a of bead.atoms) {
        if (a < 0 || a >= atomCount) continue;
        const w = sharedSet.has(a) ? 0.5 : 1;
        sx += atomPositions[3 * a] * w;
        sy += atomPositions[3 * a + 1] * w;
        sz += atomPositions[3 * a + 2] * w;
        wt += w;
        els.push(atomElements[a]);
        if (!atomOwned[a] || !sharedSet.has(a)) {
          atomOwner[a] = k;
          atomOwned[a] = 1;
        }
      }
      if (wt > 0) {
        beadPositions[3 * k] = sx / wt;
        beadPositions[3 * k + 1] = sy / wt;
        beadPositions[3 * k + 2] = sz / wt;
      }
      beadHeavy[k] = Math.min(255, Math.max(1, Math.round(wt)));
      beadElement[k] = tellingElement(els);
    } else {
      beadHeavy[k] = 2;
      beadElement[k] = 6;
    }
    beadMolecule[k] = 0;
    beadWater[k] = 0;
  }

  // Place virtual sites without atoms at the mean of their centreOf beads
  for (let k = 0; k < beadCount; k++) {
    const bead = beads[k];
    if (bead.atoms.length > 0 || !bead.centreOf?.length) continue;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let n = 0;
    const els: number[] = [];
    for (const ref of bead.centreOf) {
      if (ref < 0 || ref >= beadCount || ref === k) continue;
      sx += beadPositions[3 * ref];
      sy += beadPositions[3 * ref + 1];
      sz += beadPositions[3 * ref + 2];
      els.push(beadElement[ref]);
      n++;
    }
    if (n > 0) {
      beadPositions[3 * k] = sx / n;
      beadPositions[3 * k + 1] = sy / n;
      beadPositions[3 * k + 2] = sz / n;
      beadElement[k] = tellingElement(els);
    }
  }

  const side = Math.max(1.2, (maxExtent + 0.5) * 2);
  const shift = side / 2;
  for (let i = 0; i < atomCount; i++) {
    atomPositions[3 * i] += shift;
    atomPositions[3 * i + 1] += shift;
    atomPositions[3 * i + 2] += shift;
  }
  for (let k = 0; k < beadCount; k++) {
    beadPositions[3 * k] += shift;
    beadPositions[3 * k + 1] += shift;
    beadPositions[3 * k + 2] += shift;
  }

  const bBonds = beadBonds(beads, chem.bonds);
  const beadBondArr = new Uint32Array(bBonds.length * 2);
  bBonds.forEach(([a, b], idx) => {
    beadBondArr[2 * idx] = a;
    beadBondArr[2 * idx + 1] = b;
  });

  const atomBondArr = new Uint32Array(chem.bonds.length * 2);
  chem.bonds.forEach(([a, b], idx) => {
    atomBondArr[2 * idx] = a;
    atomBondArr[2 * idx + 1] = b;
  });

  return {
    box: [side, side, side],
    beads: {
      positions: beadPositions,
      heavy: beadHeavy,
      element: beadElement,
      molecule: beadMolecule,
      water: beadWater,
      bonds: beadBondArr,
      types: beads.map((b) => b.type),
    },
    atoms: {
      positions: atomPositions,
      element: atomElements,
      bead: atomOwner,
      bonds: atomBondArr,
    },
  };
}
