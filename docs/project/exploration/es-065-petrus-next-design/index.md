---
artifact: exploration
code: ES-065
title: Petrus Next, a design on Pi Durable
status: Completed
status_reason: >-
  Opened 2026-10-21 as the design that followed ES-064. The Navigator asked
  for a blank-page design of the next Petrus as a host and extension of Pi
  Durable, in Pi's monorepo shape, with Hamsterdan as the first application
  beside it. The design was developed in an Obsidian conduit, reviewed in two
  evidence passes and four reader passes, and collapsed into a dossier; this
  story mirrors that dossier and its reconciliation record. It authorizes no
  implementation. Closed 2026-10-21: Petrus TypeScript is a new, separate
  project; Python Petrus stays as it is, a reference implementation. The
  design's canonical record is the conduit, which holds its own copy of the
  evidence; this story is a dated snapshot and receives no further copies.
opened: 2026-10-21
updated: 2026-10-21
related:
  - ES-064
  - ES-061
  - ES-063
  - CV10
  - CV20
  - docs/product/principles.md
source_context:
  - Petrus commit 011781c357b049accab80e9e3f89b30d5922da56
  - earendil-works/pi commit bdd9f0399d785189eb1920255e0a5a393bb389e3
  - hamsterdan commit e804c02
  - conduit Conduits/2026-10-21 Petrus Next (Obsidian vault), first collapse
---

# ES-065 Petrus Next, a design on Pi Durable

> **Closed 2026-10-21.** The Navigator decided that Petrus TypeScript is a
> new project, not a port, and that Python Petrus continues unchanged as a
> reference implementation. The design is maintained in the Obsidian conduit
> `Conduits/2026-10-21 Petrus Next/` (dossier, evidence probes p1 to p5, and
> backlog), which stands alone. This story is a snapshot of the first dossier
> edition and of probe p4 as of that date. Do not extend it; cite it as
> history.

## 1 Question

If Petrus started today on Pi Durable, in Pi's monorepo shape, with
Hamsterdan as its first application, what would the system look like at each
altitude (landscape, packages, behaviors, one worked application), and which
primitives must the runtime own so that an application carries no durability
code of its own?

## 2 Where the answer lives

- [`artifacts/dossier.md`](artifacts/dossier.md): the design dossier, first edition. Read first. Twelve sections: purpose and terminology, the problem, conclusions (decisions D1 to D4 and standing choices, what is given up and gained, alternatives), landscape, Pi Durable for a host, runtime behaviors, packages, Hamsterdan v6, traces, implementation sequence, open decisions, sources. Fifteen diagrams under `artifacts/assets/` with their PlantUML sources.
- [`artifacts/revisions.md`](artifacts/revisions.md), [`artifacts/additions.md`](artifacts/additions.md), [`artifacts/continuities.md`](artifacts/continuities.md): the reconciliation record, each row source-backed.
- [`artifacts/verification.md`](artifacts/verification.md): review scope, twenty-five findings with dispositions, checks performed, remaining limits.
- The working lanes, evidence files, and per-lane review records stay in the conduit (Obsidian vault, `Conduits/2026-10-21 Petrus Next/01-expand/`).

## 3 Conclusions in brief

- Petrus becomes a Durable **host and extension**: it opens the Harness, chooses storage and clock, and contributes task kinds, documents, and tools. Pi Durable is pinned and unmodified.
- The marking is a rewindable Durable document and the only authority (ES-064 Hypothesis C). No event History, no replay. Golden traces retire.
- **D1** The coordinator never waits. Every input to a net, including firing outcomes, timer dues, and agent answers, is a stage commit; the stage creates a short coordinator task if none is live; the coordinator runs one step and completes; firings are owned by the instance conversation and stage their own outcomes.
- **D2** Pure folds run inside the step commit. **D3** Occurrence annotations document, the marking decides. **D4** The occurrence id is the operation id.
- Agents are arcs with three binding modes: fresh, fork, continue.
- Four runtime packages (`net`, `runtime`, `document`, `agent`) plus the app, in Pi's conventions, about 6,600 runtime lines; Hamsterdan v6 about 9,400 lines with no durability code, against 45,334 plus 25,906 today.

## 4 Evidence grades

`[E]` executed in ES-064 probes p1 to p3 against pi `bdd9f03`, all under the
earlier "coordinator waits" shape; `[D]` read in Durable's README or
`docs/spec.md` with line numbers; `[R]` estimates and Hamsterdan source
readings; intent = a design choice. D1 is intent until probe p4 runs.

## 5 Experiments

- **p4** (snapshot; the maintained copy is in the conduit's `evidence/`) [`experiments/p4-stage-driven-coordinator/report.md`](experiments/p4-stage-driven-coordinator/report.md), run 2026-10-21 on pi `bdd9f03` with `MemoryStorage` and a fake clock, no Petrus code, no live model. Result `[E]`: 7 of 7 assertions plus one added case (a stage issued while the step callback holds the line), 3 of 3 runs, 83 checks per run, and the main agent reran it once more with exit 0. Observed: a host commit creates the conversation-owned coordinator and the step commit is its terminal commit (one `seq`); two racing stages create one coordinator; a stage during a reserved step sees `running` and the step's callback delivers it; a stage after the step sees `terminal` and creates the next one; a faulted coordinator is replaced by the next stage, duplicate or new; a firing's terminal commit stages its outcome and creates the coordinator in one `seq`, never `completing`; freeze then `Conversation.abort()` reaches a sleeping firing without advancing the clock, and a later stage returns `frozen` with no write; occurrence entries read in `seq` order and `snapshotAsOf` at an entry gives the marking of that step. D1 holds as written; the liveness test uses `Tx.task(id)` inside the commit (`src/types.ts:915`). Not run: kill points under the D1 shape, claims, folds, agent arcs, `restore`.

## 6 Open decisions for the Navigator

Carried in the dossier's section 11 with a default for each: repository
shape (Q1), storage per PR or per installation (Q2), one log with two record
families (Q3), net DSL as code or data (Q4), which agent remembers the PR and
what happens after close (Q5). Q6 (probe p4) is answered and run. Open
decision 11f (annotations as entries or as a `log` field) now has evidence for
entries. Two wording changes for the dossier's second edition: 6d1a should say
that a firing's abort invocation on a frozen instance receives `frozen` and
writes nothing, so the instance rule wins without a second rule; and 6b2 can
cite `Tx.task` as the liveness read.

## 7 Disposition

Status: completed 2026-10-21. D1 was confirmed by probe p4 `[E]` under the
toy shape. The design continues outside this repository as a separate
project (see the note at the top). No Petrus roadmap item, decision record,
or dependency change follows from this story; Python Petrus is unchanged.
