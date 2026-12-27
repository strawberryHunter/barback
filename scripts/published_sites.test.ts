import { describe, expect, it } from "vitest";
import { publishedSites } from "./published_sites";

// two moleculetypes, the second with a planar and an out-of-plane virtual site, comments and a #ifdef in the way
const topology = `
; a published topology
[ moleculetype ]
; name  nrexcl
OTHER   1

[ atoms ]
 1 TC5 1 OTHER R1 1 0
 2 TC5 1 OTHER R2 2 0

[ bonds ]
 1 2 1 0.35 7000

[ moleculetype ]
RING    1

[ atoms ]
 1 TC5 1 RING R1 1 0 36.0
 2 TC5 1 RING R2 2 0 36.0
 3 TC5 1 RING R3 3 0 36.0
 4 TC5 1 RING R4 4 0 36.0
 5 TC5 1 RING R5 5 0 0.0

#ifdef FLEXIBLE
[ bonds ]
 1 2 1 0.29 10000
#endif

[ constraints ]
 1 2 1 0.29
 2 3 1 0.29

[ virtual_sites3 ]
; site  i j k  funct  a b
 5 1 2 3 1 0.5 0.3

[ virtual_sites3 ]
 5 1 2 4 4 0.5 0.3 0.1
`;

describe("publishedSites", () => {
  it("finds the virtual sites and the beads of the moleculetype it is asked for", () => {
    expect(publishedSites(topology, "RING")).toEqual({ sites: [5], beads: 5 });
  });

  it("reads an earlier moleculetype of the same file without taking the later one's sites", () => {
    expect(publishedSites(topology, "OTHER")).toEqual({ sites: [], beads: 2 });
  });

  it("says so when the file holds no moleculetype of that name", () => {
    expect(publishedSites(topology, "NOPE")).toBeNull();
  });

  it("counts a bead held by more than one virtual-site section once", () => {
    const twice = topology.replace(" 5 1 2 4 4 0.5 0.3 0.1", " 5 1 2 4 4 0.5 0.3 0.1\n 4 1 2 3 1 0.2 0.2");
    expect(publishedSites(twice, "RING")).toEqual({ sites: [4, 5], beads: 5 });
  });
});
