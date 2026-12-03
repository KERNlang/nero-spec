## T1 [P] Migration dir
ACs: AC-1
writes: `db/migrations`
reads: none
after: none

## T2 [P] Build output
ACs: AC-1
writes: `dist`
reads: none
after: none

## T3 [P] Generated dir
ACs: AC-1
writes: `out/generated`
reads: none
after: none

## T4 [P] Other repo migration
ACs: AC-1
writes: `api:migrations/001.sql`
reads: none
after: none
