/**
 * Readers for the structure files people have at hand: PDB, GROMACS .gro and .itp/.top, XYZ, MOL/SDF, MOL2.
 * They give back atoms with element, name, residue and position; bonds where the file holds them.
 * Positions are Angstrom. Nothing is guessed silently: every assumption is listed in `notes`.
 */

export interface RawAtom {
  el: string;
  name: string;
  /** residue name, "" when the format has none */
  res: string;
  /** residue number, 0 when the format has none */
  resId: number;
  /** Angstrom */
  xyz: [number, number, number];
  /** formal charge from the file, 0 when it holds none */
  q: number;
}

export interface RawStructure {
  format: "pdb" | "gro" | "itp" | "xyz" | "mol" | "mol2";
  title: string;
  atoms: RawAtom[];
  /** 0-based pairs from the file; null when the format has no bonds (then they come from the distances) */
  bonds: [number, number][] | null;
  /** bond orders where the file states them, same order as bonds */
  orders: number[] | null;
  notes: string[];
}

const ELEMENTS = "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn".split(" ");
const UPPER = new Map(ELEMENTS.map((e) => [e.toUpperCase(), e]));

/** Element masses (u) of what shows up in organic force fields, for reading an itp. */
const MASS: [number, string][] = [
  [1.008, "H"], [4.003, "He"], [6.941, "Li"], [10.811, "B"], [12.011, "C"], [14.007, "N"], [15.999, "O"], [18.998, "F"],
  [20.18, "Ne"], [22.99, "Na"], [24.305, "Mg"], [26.982, "Al"], [28.086, "Si"], [30.974, "P"], [32.06, "S"], [35.45, "Cl"],
  [39.098, "K"], [40.078, "Ca"], [55.845, "Fe"], [63.546, "Cu"], [65.38, "Zn"], [79.904, "Br"], [126.904, "I"],
];

export function elementFromMass(mass: number): string {
  const hit = MASS.find(([m]) => Math.abs(m - mass) < 0.25);
  if (!hit) throw new Error(`no element has mass ${mass} u`);
  return hit[1];
}

/** Residues whose atom names follow the PDB rules, so that "CA" is a carbon and not calcium. */
const POLYMER = new Set(
  "ALA ARG ASN ASP CYS GLN GLU GLY HIS HID HIE HIP ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL HSD HSE HSP CYX ASH GLH LYN MSE SEC PYL A C G U T DA DC DG DT DU ADE CYT GUA THY URA".split(" "),
);

/**
 * Elements whose symbol has two letters and that turn up in these files. He, Ne, Ar and the like are left out:
 * in a PDB file "HE" and "NE" are the hydrogen and nitrogen of a side chain.
 */
const TWO_LETTER = new Set("Li Be Na Mg Al Si Cl Ca Mn Fe Co Ni Cu Zn Se Br Ag Cd Sn Te Pt Au Hg Pb".split(" "));

/**
 * Element of a PDB-style atom name. `wide` is true when the name may begin with a two-letter element: in a PDB
 * file that is the case when the name starts in column 13, in a .gro file when it starts in the first column.
 * Names of the standard residues are never read as two letters, so that CA stays the alpha carbon. A name that
 * starts one column late gives only Cl and Br, the two that are common in ligands and badly wrong as C and B;
 * for CA, NA and the like the PDB rule decides, because they are just as often an alpha carbon or a nitrogen.
 */
export function elementFromName(name: string, res: string, wide: boolean): string {
  const text = name.trim().replace(/^[0-9]+/, "");
  if (!text) throw new Error(`atom name "${name}" holds no letters`);
  if (!POLYMER.has(res.toUpperCase()) && /^[A-Za-z]{2}/.test(text)) {
    const two = UPPER.get(text.slice(0, 2).toUpperCase());
    if (two && (wide ? TWO_LETTER.has(two) : two === "Cl" || two === "Br")) return two;
  }
  const one = UPPER.get(text[0].toUpperCase());
  if (!one) throw new Error(`atom name "${name}" starts with no element`);
  return one;
}

const num = (text: string, what: string): number => {
  const v = Number(text.trim());
  if (!Number.isFinite(v)) throw new Error(`${what}: "${text.trim()}" is not a number`);
  return v;
};

function readPdb(text: string): RawStructure {
  const atoms: RawAtom[] = [];
  const bonds: [number, number][] = [];
  const serial = new Map<number, number>();
  const notes: string[] = [];
  let title = "";
  let models = 0;
  let skippedAlt = 0;
  for (const line of text.split(/\r?\n/)) {
    const tag = line.slice(0, 6).toUpperCase();
    if (tag.startsWith("TITLE") || tag.startsWith("COMPND")) title ||= line.slice(10).trim();
    else if (tag.startsWith("MODEL")) models++;
    else if (tag.startsWith("ENDMDL") && atoms.length) break; // only the first model
    else if (tag === "ATOM  " || tag === "HETATM") {
      const alt = line[16];
      if (alt && alt !== " " && alt !== "A") {
        skippedAlt++;
        continue;
      }
      const name = line.slice(12, 16);
      const res = line.slice(17, 21).trim(); // 18-20 by the standard, 18-21 for the four-letter names of CHARMM
      const given = line.slice(76, 78).trim();
      const el = given ? (UPPER.get(given.toUpperCase()) ?? elementFromName(name, res, name[0] !== " ")) : elementFromName(name, res, name[0] !== " ");
      const charge = line.slice(78, 80).trim();
      const q = /^[0-9][+-]$/.test(charge) ? Number(charge[0]) * (charge[1] === "-" ? -1 : 1) : 0;
      serial.set(num(line.slice(6, 11), "atom number"), atoms.length);
      atoms.push({
        el,
        name: name.trim(),
        res,
        resId: Number(line.slice(22, 26).trim()) || 0,
        xyz: [num(line.slice(30, 38), "x"), num(line.slice(38, 46), "y"), num(line.slice(46, 54), "z")],
        q,
      });
    } else if (tag === "CONECT") {
      const from = serial.get(num(line.slice(6, 11), "CONECT"));
      if (from === undefined) continue;
      for (let c = 11; c + 5 <= Math.max(31, line.length); c += 5) {
        const field = line.slice(c, c + 5).trim();
        if (!field) continue;
        const to = serial.get(Number(field));
        if (to !== undefined && to !== from) bonds.push(from < to ? [from, to] : [to, from]);
      }
    }
  }
  if (!atoms.length) throw new Error("the PDB file holds no ATOM or HETATM line");
  if (models > 1) notes.push(`the file holds ${models} models; the first one is used`);
  if (skippedAlt) notes.push(`${skippedAlt} atoms of an alternate location (altLoc B and later) were left out`);
  const unique = [...new Map(bonds.map((b) => [`${b[0]}-${b[1]}`, b])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { format: "pdb", title, atoms, bonds: unique.length ? unique : null, orders: null, notes };
}

function readGro(text: string): RawStructure {
  const lines = text.split(/\r?\n/);
  const count = num(lines[1] ?? "", "the number of atoms in line 2");
  const atoms: RawAtom[] = [];
  for (let i = 0; i < count; i++) {
    const line = lines[2 + i];
    if (line === undefined || line.length < 44) throw new Error(`line ${3 + i} of the .gro file is too short for an atom`);
    const res = line.slice(5, 10).trim();
    const name = line.slice(10, 15);
    atoms.push({
      el: elementFromName(name, res, name.trim() === name.trimStart() && name[0] !== " "),
      name: name.trim(),
      res,
      resId: Number(line.slice(0, 5).trim()) || 0,
      // nm in the file, Angstrom here
      xyz: [10 * num(line.slice(20, 28), "x"), 10 * num(line.slice(28, 36), "y"), 10 * num(line.slice(36, 44), "z")],
      q: 0,
    });
  }
  return {
    format: "gro",
    title: (lines[0] ?? "").trim(),
    atoms,
    bonds: null,
    orders: null,
    notes: ["a .gro file holds no elements: they are read from the atom names"],
  };
}

function readXyz(text: string): RawStructure {
  const lines = text.split(/\r?\n/);
  const count = num(lines[0] ?? "", "the number of atoms in line 1");
  const atoms: RawAtom[] = [];
  for (let i = 0; i < count; i++) {
    const f = (lines[2 + i] ?? "").trim().split(/\s+/);
    if (f.length < 4) throw new Error(`line ${3 + i} of the XYZ file is not "element x y z"`);
    const el = UPPER.get(f[0].toUpperCase()) ?? elementFromName(f[0], "", true);
    atoms.push({ el, name: f[0], res: "", resId: 0, xyz: [num(f[1], "x"), num(f[2], "y"), num(f[3], "z")], q: 0 });
  }
  return { format: "xyz", title: (lines[1] ?? "").trim(), atoms, bonds: null, orders: null, notes: [] };
}

/** MDL MOL / SDF, V2000. The first entry of an SDF file is read. */
function readMol(text: string): RawStructure {
  const lines = text.split(/\r?\n/);
  const counts = lines[3] ?? "";
  if (!/V2000\s*$/.test(counts)) throw new Error("only V2000 MOL files are read; this one says " + (counts.trim().slice(-5) || "nothing"));
  const atomCount = num(counts.slice(0, 3), "the number of atoms");
  const bondCount = num(counts.slice(3, 6), "the number of bonds");
  const atoms: RawAtom[] = [];
  for (let i = 0; i < atomCount; i++) {
    const line = lines[4 + i] ?? "";
    const symbol = line.slice(31, 34).trim();
    const el = UPPER.get(symbol.toUpperCase());
    if (!el) throw new Error(`atom ${i + 1} of the MOL file has element "${symbol}"`);
    // field 7 of the atom block: 0 none, 1 +3, 2 +2, 3 +1, 4 radical, 5 -1, 6 -2, 7 -3
    const code = Number(line.slice(36, 39).trim()) || 0;
    atoms.push({
      el,
      name: `${el}${i + 1}`,
      res: "",
      resId: 0,
      xyz: [num(line.slice(0, 10), "x"), num(line.slice(10, 20), "y"), num(line.slice(20, 30), "z")],
      q: [0, 3, 2, 1, 0, -1, -2, -3][code] ?? 0,
    });
  }
  const bonds: [number, number][] = [];
  const orders: number[] = [];
  for (let i = 0; i < bondCount; i++) {
    const line = lines[4 + atomCount + i] ?? "";
    const a = num(line.slice(0, 3), "bond atom") - 1;
    const b = num(line.slice(3, 6), "bond atom") - 1;
    if (!(a >= 0 && a < atomCount && b >= 0 && b < atomCount)) throw new Error(`bond ${i + 1} of the MOL file points outside the atoms`);
    bonds.push(a < b ? [a, b] : [b, a]);
    orders.push(Number(line.slice(6, 9).trim()) || 1);
  }
  for (const line of lines.slice(4 + atomCount + bondCount)) {
    const m = /^M {2}CHG {2}(.*)$/.exec(line);
    if (m) {
      const f = m[1].trim().split(/\s+/).map(Number);
      for (let k = 1; k + 1 < f.length; k += 2) if (atoms[f[k] - 1]) atoms[f[k] - 1].q = f[k + 1];
    }
  }
  return { format: "mol", title: (lines[0] ?? "").trim(), atoms, bonds, orders, notes: [] };
}

const MOL2_ORDER: Record<string, number> = { "1": 1, "2": 2, "3": 3, ar: 4, am: 1, du: 1, un: 1, nc: 1 };

function readMol2(text: string): RawStructure {
  const lines = text.split(/\r?\n/);
  let section = "";
  const atoms: RawAtom[] = [];
  const bonds: [number, number][] = [];
  const orders: number[] = [];
  const serial = new Map<number, number>();
  let title = "";
  let seen = 0;
  for (const line of lines) {
    if (line.startsWith("@<TRIPOS>")) {
      section = line.slice(9).trim().toUpperCase();
      if (section === "MOLECULE") seen++;
      if (seen > 1 && section === "MOLECULE") break; // only the first molecule
      continue;
    }
    const f = line.trim().split(/\s+/);
    if (section === "MOLECULE" && !title && line.trim()) title = line.trim();
    else if (section === "ATOM" && f.length >= 6) {
      const type = f[5];
      const el = UPPER.get(type.split(".")[0].toUpperCase()) ?? elementFromName(f[1], "", true);
      serial.set(Number(f[0]), atoms.length);
      atoms.push({ el, name: f[1], res: f[7] ?? "", resId: Number(f[6] ?? 0) || 0, xyz: [num(f[2], "x"), num(f[3], "y"), num(f[4], "z")], q: 0 });
    } else if (section === "BOND" && f.length >= 4) {
      const a = serial.get(Number(f[1]));
      const b = serial.get(Number(f[2]));
      if (a === undefined || b === undefined) throw new Error(`bond ${f[0]} of the mol2 file points to an atom that is not in it`);
      bonds.push(a < b ? [a, b] : [b, a]);
      orders.push(MOL2_ORDER[f[3].toLowerCase()] ?? 1);
    }
  }
  if (!atoms.length) throw new Error("the mol2 file holds no ATOM section");
  return { format: "mol2", title, atoms, bonds, orders, notes: [] };
}

/**
 * A GROMACS topology: the atoms of the first [ moleculetype ] with their bonds. Elements come from the masses,
 * so a topology without a mass column cannot be read. #include lines are ignored, #ifdef blocks are taken as true.
 */
function readItp(text: string): RawStructure {
  let section = "";
  let molecule = "";
  let done = false;
  const atoms: RawAtom[] = [];
  const bonds: [number, number][] = [];
  const serial = new Map<number, number>();
  const notes: string[] = [];
  let included = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split(";")[0].trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      if (line.startsWith("#include")) included++;
      continue;
    }
    const head = /^\[\s*(\S+)\s*\]/.exec(line);
    if (head) {
      section = head[1].toLowerCase();
      if (section === "moleculetype" && atoms.length) done = true;
      continue;
    }
    if (done) continue;
    const f = line.split(/\s+/);
    if (section === "moleculetype") molecule ||= f[0];
    else if (section === "atoms") {
      if (f.length < 8) throw new Error(`atom ${f[0]} of the topology has no mass column: the elements cannot be read`);
      serial.set(Number(f[0]), atoms.length);
      atoms.push({ el: elementFromMass(num(f[7], `the mass of atom ${f[0]}`)), name: f[4], res: f[3], resId: Number(f[2]) || 0, xyz: [0, 0, 0], q: Math.round(num(f[6], `the charge of atom ${f[0]}`)) === 0 ? 0 : 0 });
    } else if (section === "bonds" || section === "constraints") {
      const a = serial.get(Number(f[0]));
      const b = serial.get(Number(f[1]));
      if (a === undefined || b === undefined) throw new Error(`bond ${f[0]}-${f[1]} of the topology points to an atom that is not in it`);
      bonds.push(a < b ? [a, b] : [b, a]);
    }
  }
  if (!atoms.length) throw new Error("the topology holds no [ atoms ] section");
  if (included) notes.push(`${included} #include lines were not followed`);
  notes.push("a topology holds no positions: the mapping is built from its bonds alone");
  return { format: "itp", title: molecule, atoms, bonds: [...new Map(bonds.map((b) => [`${b[0]}-${b[1]}`, b])).values()], orders: null, notes };
}

const READERS = { pdb: readPdb, ent: readPdb, gro: readGro, xyz: readXyz, mol: readMol, sdf: readMol, mol2: readMol2, itp: readItp, top: readItp } as const;

/** Which reader a file name asks for, or null. */
export function formatOf(filename: string): keyof typeof READERS | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return ext in READERS ? (ext as keyof typeof READERS) : null;
}

/** Reads every structure from a multi-entry SDF or MOL2 file, or returns a single-element list for other formats. */
export function readStructures(text: string, filename = ""): RawStructure[] {
  const named = formatOf(filename);
  const isMol = named === "sdf" || named === "mol" || (!named && /V2000\s*$/m.test(text));
  if (isMol) {
    const chunks = text
      .split(/^\$\$\$\$\s*$/m)
      .map((c) => c.replace(/^\r?\n/, ""))
      .filter((c) => /V2000\s*$/m.test(c));
    return chunks.length ? chunks.map((chunk) => readMol(chunk)) : [readMol(text)];
  }
  const isMol2 = named === "mol2" || (!named && /^@<TRIPOS>/m.test(text));
  if (isMol2) {
    const chunks = text.split(/^(?=@<TRIPOS>MOLECULE)/m).filter((c) => /@<TRIPOS>ATOM/m.test(c));
    return chunks.length ? chunks.map((chunk) => readMol2(chunk)) : [readMol2(text)];
  }
  return [readStructure(text, filename)];
}

/** Reads a structure file; the name picks the reader, the content picks it when the name does not say. */
export function readStructure(text: string, filename = ""): RawStructure {
  const named = formatOf(filename);
  if (named) return READERS[named](text);
  if (/^@<TRIPOS>/m.test(text)) return readMol2(text);
  if (/V2000\s*$/m.test(text)) return readMol(text);
  if (/^(ATOM {2}|HETATM)/m.test(text)) return readPdb(text);
  if (/^\[\s*(moleculetype|atoms)\s*\]/im.test(text)) return readItp(text);
  if (/^\s*\d+\s*$/.test(text.split(/\r?\n/)[1] ?? "")) return readGro(text);
  if (/^\s*\d+\s*$/.test(text.split(/\r?\n/)[0] ?? "")) return readXyz(text);
  throw new Error(`${filename || "the file"} is not a structure Barback can read (PDB, GRO, ITP, XYZ, MOL/SDF, MOL2)`);
}
