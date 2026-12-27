/**
 * Goes through what src/lib/guide.ts says about the bead types, with the interaction table of the force field.
 *
 *   npx vite-node scripts/check_guide.ts -- martini_v3.0.0.itp
 *
 * Checked: the attraction of every level to water and to a carbon chain, the size and mass of the beads, and for every
 * label what it is said to raise, lower or leave alone, on all types that can have it. Interactions between a pair of
 * types that differ in size are left to the regular beads.
 */
import { readFileSync } from "node:fs";
import { library } from "../src/lib/library";
import { LEVELS, SIZES } from "../src/lib/guide";
import { beadTypes, splitType } from "../src/lib/typing";

const file = process.argv.slice(2).filter((a) => a !== "--")[0];
if (!file) throw new Error("say where the force field is: npx vite-node scripts/check_guide.ts -- martini_v3.0.0.itp");
const sigma = new Map<string, number>();
const epsilon = new Map<string, number>();
const mass = new Map<string, number>();
let section = "";
for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
  const line = raw.split(";")[0].trim();
  const head = /^\[\s*(\w+)\s*\]/.exec(line);
  if (head) section = head[1];
  else if (line && section === "atomtypes") mass.set(line.split(/\s+/)[0], Number(line.split(/\s+/)[1]));
  else if (line && section === "nonbond_params") {
    const [a, b, , s, e] = line.split(/\s+/);
    for (const key of [`${a} ${b}`, `${b} ${a}`]) {
      sigma.set(key, Number(s));
      epsilon.set(key, Number(e));
    }
  }
}
const hold = (a: string, b: string) => {
  const e = epsilon.get(`${a} ${b}`);
  if (e === undefined) throw new Error(`${file} has no interaction between ${a} and ${b}`);
  return e;
};
let checked = 0;
const wrong: string[] = [];
const check = (right: boolean, words: string) => {
  checked++;
  if (!right) wrong.push(words);
};

for (const l of LEVELS) {
  check(Math.abs(hold(l.id, "W") - l.water) < 0.006, `${l.id} with water: ${hold(l.id, "W")} in the file, ${l.water} in the guide`);
  check(Math.abs(hold(l.id, "C1") - l.oil) < 0.006, `${l.id} with C1: ${hold(l.id, "C1")} in the file, ${l.oil} in the guide`);
}
for (const s of SIZES) {
  const type = `${s.letter === "R" ? "" : s.letter}C1`;
  check(sigma.get(`${type} ${type}`) === s.sigma, `${type}: sigma ${sigma.get(`${type} ${type}`)} nm`);
  check(mass.get(type) === s.mass, `${type}: mass ${mass.get(type)}`);
}
// the ladder: from P6 to C1 the attraction to water never grows and the difference to oil only falls
const ladder = LEVELS.filter((l) => "PNC".includes(l.family));
ladder.slice(1).forEach((l, i) => {
  check(l.water <= ladder[i].water, `${l.id} is held more by water than ${ladder[i].id}`);
  check(l.water - l.oil < ladder[i].water - ladder[i].oil, `${l.id} is not nearer to oil than ${ladder[i].id}`);
});

const plain = beadTypes("R").filter((t) => splitType(t).labels === "");
const neutral = plain.filter((t) => !["Q", "D"].includes(t[0]));
/** what label `letter` does to the attraction by `partner`, over all levels that can have it: -1 lowers, 0 leaves alone, 1 raises */
const effect = (letter: string, partner: string) => {
  const signs = beadTypes("R").filter((t) => splitType(t).labels === letter).map((t) => Math.sign(Math.round(1000 * (hold(t, partner) - hold(t.slice(0, -1), partner)))));
  if (!signs.length) throw new Error(`no type has only the label ${letter}`);
  return { least: Math.min(...signs), most: Math.max(...signs) };
};
const says = (letter: string, partners: string[], sign: -1 | 1) => {
  for (const p of partners) {
    const { least, most } = effect(letter, p);
    check(sign < 0 ? most <= 0 && least < 0 : least >= 0 && most > 0, `label ${letter} with ${p}: changes between ${least} and ${most}, said ${sign}`);
  }
};
const range = (families: string, labels: string) => beadTypes("R").filter((t) => families.includes(t[0]) && splitType(t).labels === labels);
says("a", [...range("PN", "a"), ...range("CX", "e"), ...range("Q", "n")], -1);
says("a", range("Q", "p"), 1);
says("d", [...range("PN", "d"), ...range("CX", "v"), ...range("Q", "p")], -1);
says("e", [...range("PN", "a"), ...range("Q", "n")], -1);
says("v", [...range("PN", "d"), ...range("Q", "p")], -1);
for (const [letter, own] of [["e", "e"], ["v", "v"]] as const)
  for (const t of range("CX", own)) check(hold(t, t) < hold(t.slice(0, -1), t.slice(0, -1)), `${t} is not weaker with its own kind (${letter})`);
says("q", neutral, 1);
says("p", range("PN", "a"), 1);
says("p", [...range("PN", "d"), ...range("CX", "v")], -1);
says("n", range("PN", "d"), 1);
says("n", [...range("PN", "a"), ...range("CX", "e")], -1);
for (const letter of ["h", "r"])
  for (const t of beadTypes("R").filter((x) => splitType(x).labels === letter)) {
    const without = t.slice(0, -1);
    check(letter === "h" ? hold(t, t) > hold(without, without) : hold(t, t) < hold(without, without), `${t} with itself: ${hold(t, t)}, ${without} ${hold(without, without)}`);
    for (const p of plain) if (p !== without) check(hold(t, p) === hold(without, p), `${t} with ${p}: ${hold(t, p)}, ${without} ${hold(without, p)}`);
  }

const used = new Set(library().flatMap((m) => m.beads.map((b) => { const { family, level } = splitType(b.type); return `${family}${level || ""}`; })));
const unused = LEVELS.filter((l) => !used.has(l.id)).map((l) => l.id);
check(unused.join() === "P6", `levels without a published bead: ${unused.join(" ")}`);
console.log(`${checked} statements checked, ${wrong.length} wrong`);
for (const w of wrong.slice(0, 40)) console.log(`  ${w}`);
if (wrong.length) process.exitCode = 1;
