#!/bin/sh
# Puts what Barback writes through GROMACS itself: grompp, the minimization of em.mdp and the 20 ps of relax.mdp.
# Two systems: Martini water alone (TIP3P, AMBER99SB-ILDN) and the melt of polystyrene (OPLS-AA, typed by gmx x2top).
# Both force fields come with GROMACS; nothing is downloaded. Energies are kJ/mol, forces kJ/mol/nm.
#
#   npm run build:node
#   sh validation/backmap/gromacs.sh <folder to work in>        (gmx on the PATH, or GMX=/path/to/gmx)
set -eu
GMX=${GMX:-gmx}
WORK=${1:?give a folder to work in}
THREADS=${THREADS:-2}
HERE=$(cd "$(dirname "$0")/../.." && pwd)
barback() { node "$HERE/bin/barback.mjs" "$@"; }
# what a minimization and a run end with, from their logs
ended() {
  grep -E "^(Steepest Descents converged|Steepest Descents did not converge|Potential Energy|Maximum force)" "$1.log" | sed "s/^/  $1: /"
}
relax() {
  "$GMX" grompp -f em.mdp -c atoms.gro -p full.top -o em.tpr -maxwarn 0 > grompp-em.txt 2>&1 || { cat grompp-em.txt; exit 1; }
  grep -cE "^(WARNING|NOTE)" grompp-em.txt | sed 's/^/  grompp, minimization: warnings and notes: /' || true
  "$GMX" mdrun -deffnm em -nt "$THREADS" > mdrun-em.txt 2>&1 || { tail -30 mdrun-em.txt; exit 1; }
  ended em
  "$GMX" grompp -f relax.mdp -c em.gro -p full.top -o relax.tpr -maxwarn 0 > grompp-relax.txt 2>&1 || { cat grompp-relax.txt; exit 1; }
  "$GMX" mdrun -deffnm relax -nt "$THREADS" > mdrun-relax.txt 2>&1 || { tail -30 mdrun-relax.txt; exit 1; }
  printf 'Potential\nTemperature\n\n' | "$GMX" energy -f relax.edr -o relax-energy.xvg 2> /dev/null | grep -E "^(Potential|Temperature)" | sed 's/^/  relax, 20 ps: /'
  grep -c "LINCS WARNING" relax.log | sed 's/^/  relax: LINCS warnings: /' || true
}

echo "1. Martini water alone: 216 beads become 864 molecules of TIP3P"
mkdir -p "$WORK/water" && cd "$WORK/water"
awk 'BEGIN { n = 6; s = 0.494; print "216 beads of Martini water"; print n * n * n
  for (i = 0; i < n; i++) for (j = 0; j < n; j++) for (k = 0; k < n; k++) { c++; printf "%5d%-5s%5s%5d%8.3f%8.3f%8.3f\n", c, "W", "W", c, (i + .5) * s, (j + .5) * s, (k + .5) * s }
  printf "%10.5f%10.5f%10.5f\n", n * s, n * s, n * s }' > water-beads.gro
barback backmap water-beads.gro --target amber --out out | tail -1
cd out
{ printf '#include "amber99sb-ildn.ff/forcefield.itp"\n#include "amber99sb-ildn.ff/tip3p.itp"\n'; cat topol.top; } > full.top
relax

echo "2. The melt of polystyrene: 1160 beads become 5440 atoms, OPLS-AA typed by gmx x2top"
mkdir -p "$WORK/melt" && cd "$WORK/melt"
cp "$HERE"/public/example/back/polystyrene-melt.gro "$HERE"/public/example/back/polystyrene8.pdb "$HERE"/public/example/back/polystyrene8.map .
# x2top's table of OPLS-AA knows no ring carbon that carries a chain. A copy of the force field folder gets one line
# more, with the charge that leaves a unit of styrene neutral: these are x2top's rough charges, good for a first
# relaxation of a structure and for nothing else.
TOP=$("$GMX" --version 2> /dev/null | awk '/^Data prefix/ { print $3 }')/share/gromacs/top
rm -rf oplsaa.ff && cp -R "$TOP/oplsaa.ff" .
printf 'C    opls_145    0.30   12.011\t3    C 0.140   C 0.140   C 0.151\n' >> oplsaa.ff/atomname2type.n2t
"$GMX" x2top -f polystyrene8.pdb -o ps8.top -ff oplsaa -name PS8 -nopbc > x2top.txt 2>&1 || { tail -30 x2top.txt; exit 1; }
grep -E "^Total charge|atoms in the|There are .* bonds" x2top.txt | sed 's/^/  x2top: /' || true
# the molecule alone: from [ moleculetype ] to the line before [ system ]
awk '/^\[ *moleculetype/ { on = 1 } /^\[ *system/ { on = 0 } on' ps8.top > PS8.itp
barback backmap polystyrene-melt.gro polystyrene8.pdb polystyrene8.map PS8.itp --target amber --out out | tail -1
cd out
{ printf '#include "oplsaa.ff/forcefield.itp"\n'; cat topol.top; } > full.top
relax
