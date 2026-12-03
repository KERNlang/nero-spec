## T1 [P] Writes one glob
ACs: AC-1
writes: `src/a*`
reads: none
after: none

## T2 [P] Writes an overlapping glob
ACs: AC-1
writes: `src/*.ts`
reads: none
after: none

## T3 Separator
ACs: AC-1
writes: `cfg/a.json`
reads: none
after: none

## T4 [P] Writes a tree
ACs: AC-1
writes: `src/x/**`
reads: none
after: none

## T5 [P] Reads a glob inside it
ACs: AC-1
writes: `src/y.ts`
reads: `src/x/*.md`
after: none

## T6 [P] Disjoint glob
ACs: AC-1
writes: `src/z*`
reads: none
after: none
