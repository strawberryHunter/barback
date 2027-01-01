# What the published sources say when they are read

The report `scripts/build_library.py` prints while it builds `src/data/library.json`, as of the commits in THIRD_PARTY.md.
Everything here is a note about the published sources, not about Barback; where a row could not be read it was left out of the library rather than guessed.

```
sm 2T: beads [4, 8] are dummies (type U, no interactions): not listed
sm 4NIAN: 1 heavy atoms in no bead
sm: rms of mapped distances against published lengths: median 0.012 nm; above 0.03 nm: 4MIMI 0.031, PYRI 0.037, STYR 0.038, 3PT 0.039, PYLI 0.040, NDMBI 0.055, BRA 0.056, 2NITL 0.058, TDMBI 0.061, THF 0.073, DIOX 0.075, CYPO 0.079, CYPE 0.081, 2MPYR 0.086, CYPOL 0.098, THP 0.102, THT 0.103, CHEXE 0.123, CHEX 0.133, PIPER 0.135
met ADMA: bead 5 SN3a (C): polar type without N, O, P or S
met 1MNA: bead 4 TC5 (C N C): apolar type with N, O or P
met 1MNA: bead 5 TN6a (C C C): polar type without N, O, P or S
met ACOA: bead 7 TC3 (C C O): apolar type with N, O or P
met ACOA: bead 8 TP1 (C): polar type without N, O, P or S
met COA: bead 7 TC3 (C C O): apolar type with N, O or P
met A3P: left out, its CGsmiles has one nitrogen more than the molecule
met ADPR: bead 7 TC3 (C C O): apolar type with N, O or P
met DGDP: bead 6 TN3a (C C): polar type without N, O, P or S
met DGDPH: bead 6 TN3a (C C): polar type without N, O, P or S
met DGMP: bead 6 TN3a (C C): polar type without N, O, P or S
met DGTP: bead 6 TN3a (C C): polar type without N, O, P or S
met DGTPH: bead 6 TN3a (C C): polar type without N, O, P or S
met DGUO: bead 6 TN3a (C C): polar type without N, O, P or S
met DNAD: bead 7 TC3 (C C O): apolar type with N, O or P
met DTMP: bead P1 is Q5n in the CGsmiles, D in the itp: itp used
met DTTPH: bead P3 is D in the CGsmiles, Q5n in the itp: itp used
met GDP: bead 6 TN3a (C C): polar type without N, O, P or S
met GDPH: bead 6 TN3a (C C): polar type without N, O, P or S
met GMP: bead 6 TN3a (C C): polar type without N, O, P or S
met GTP: bead 6 TN3a (C C): polar type without N, O, P or S
met GTPH: bead 6 TN3a (C C): polar type without N, O, P or S
met GUA: bead 6 TN3a (C C): polar type without N, O, P or S
met GUO: bead 6 TN3a (C C): polar type without N, O, P or S
met NAD: bead 7 TC3 (C C O): apolar type with N, O or P
met NADH: bead 7 TC3 (C C O): apolar type with N, O or P
met UDPA: bead 6 TC3 (C C O): apolar type with N, O or P
met UDPF: bead 6 TC3 (C C O): apolar type with N, O or P
met UDPG: bead 6 TC3 (C C O): apolar type with N, O or P
met MALA: bead 2 TC5 (O C C): apolar type with N, O or P
met: hydrogens taken from the SMILES (CGsmiles loses them on shared aromatic atoms): LPHE 1MNA DFAD FAD NCA NIC NICR DNAD NAD NADH NADP NADPH
met: corrected rows: CGsmiles swapped LASN LASP; SMILES swapped LGLN LGLU; SMILES replaced CHT
sol: 50 molecules with the bead types of the itp, from the table only: BUT BUT2
lip ALC-Neutral: 1 heavy atoms in no bead: left out
lip B1_BP-Neutral: 1 heavy atoms in no bead: left out
lip C1_ester_C1: the structure is another molecule than its SMILES: left out
lip C4h_ester_C4h: the structure is another molecule than its SMILES: left out
lip CA_CP-Charged: 2 heavy atoms in no bead: left out
lip CA_CP-Neutral: 2 heavy atoms in no bead: left out
lip DMG: 1 heavy atoms in no bead: left out
lip Double_ester_long: 2 heavy atoms in no bead: left out
lip Ester_branched_long_sat-Bulk: single.pdb holds 7700 atoms, not one molecule: left out
lip Ester_branched_long_unsat-Bulk: single.pdb holds 7300 atoms, not one molecule: left out
lip Ester_tail1: beads CA GLA CX C1A C1B C2B, in the itp O00 C01 O02 C03 C04 C05 C06 C07 C08 C09 C0A C0B C0C C0D C0E C0F C0G C0H C0I C0J H0K H0M H0N H0O H0P H0Q H0R H0S H0T H0U H0V H0W H0X H0Y H0Z H10 H11 H12 H13 H14 H15 H16 H17 H18 H19 H1A H1B H1C H1D H1E H1F H1G H1H H1I H1J H1K: left out
lip Ester_tail2: beads CA GLA CX C1B C2B, in the itp C00 O01 C02 C03 C04 C05 C06 C07 C08 C09 C0A C0B O0C C0D C0E C0F C0G C0H C0I H0J H0K H0M H0N H0O H0P H0Q H0R H0S H0T H0U H0V H0W H0X H0Y H0Z H10 H11 H12 H13 H14 H15 H16 H17 H18 H19 H1A H1B H1C H1D H1E H1F H1G H1H: left out
lip Ether_link_sat: 2 heavy atoms in no bead: left out
lip Ether_link_unsat: 2 heavy atoms in no bead: left out
lip FN_FP-Charged: the structure is another molecule than its SMILES: left out
lip FN_FP-Neutral: 1 heavy atoms in no bead: left out
lip PI_PP-Charged_01: beads N1 N2 C1A, in the itp N1 NP C1A | NP N2 C1A: left out
lip PI_PP-Charged_10: beads NP N2 C1A, in the itp N1 NP C1A | NP N2 C1A: left out
lip RN_RP-Charged: the structure is another molecule than its SMILES: left out
lip RN_RP-Neutral: the structure is another molecule than its SMILES: left out
lip S1_SP-Charged: 1 heavy atoms in no bead: left out
lip SC1_ester_SC1: 1 heavy atoms in no bead: left out
lip Z1_ZP-Charged: 1 heavy atoms in no bead: left out
lip MC3H: 1 atomistic itps; beads N1 CN GLA CX C1A D2A D3A C4A C1B D2B D3B C4B, in the itp NP CN GLA CX C1A D2A D3A C4A C1B D2B D3B C4B: left out
lip KC2H: 1 atomistic itps; beads N1 CN GL1 GL2 CX C1A D2A D3A C4A C1B D2B D3B C4B, in the itp NP CN GL1 GL2 CX C1A C1B D2A D3A C4A D2B D3B C4B: left out
lip DLDM: names of the mapping that the atomistic itp does not have: H13
lip DLDMH: 1 atomistic itps; beads N1 CX GL1 GL2 C1A D2A D3A C4A C1B D2B D3B C4B, in the itp NP CX GL1 GL2 C1A D2A D3A C4A C1B D2B D3B C4B: left out
lip DLDAP: names of the mapping that the atomistic itp does not have: H12S H13S H12Y H13Y
lip DLDAPH: names of the mapping that the atomistic itp does not have: H12S H13S H12Y H13Y
ste 3WF: bead 7 TN2 (C C): polar type without N, O, P or S
ste: heavy atoms that the mappings leave out, given to the bead with most of their neighbours (w0): 61
sm: 90 molecules, 781 heavy atoms, 350 beads
met: 178 molecules, 3565 heavy atoms, 1450 beads
sol: 52 molecules, 327 heavy atoms, 88 beads
lip: 25 molecules, 568 heavy atoms, 157 beads
ste: 18 molecules, 409 heavy atoms, 146 beads
aa: 24 molecules, 419 heavy atoms, 111 beads
wrote /dev/null (0 kB)
```
