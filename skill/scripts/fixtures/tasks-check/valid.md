# Tasks — fixture
## T1 Types and parser
ACs: AC-1
writes: `src/types.ts`, `src/parse.ts`
reads: none
after: none

## T2 [P] Outline
ACs: AC-2
writes: `src/render/outline.ts`
reads: `src/parse.ts`
after: T1

## T3 [P] Fixtures
ACs: AC-2
writes: `fixtures/cases/outline.md`
reads: `src/types.ts`
after: T1

## T4 Docs
ACs: AC-3
writes: `docs/guide.md`, `docs/faq.md`
reads: `src/render/outline.ts`
after: T2, T3

## T5 [P] Generated client
ACs: AC-1
writes: `src/gen/client.ts`
reads: none
after: T4

## T6 Lockfile, sequential
ACs: AC-1
writes: `package-lock.json`
reads: none
after: T5
