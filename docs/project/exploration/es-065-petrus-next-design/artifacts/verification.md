> Copied on 2026-10-21 from the conduit `Conduits/2026-10-21 Petrus Next/02-collapse/`; see dossier.md for the note on vault-relative links.

# 1 Verification of the first dossier

## 1a Checked version

- **1a1** `dossier.md` as of 2026-10-21 after reader round 4; `revisions.md` (20 rows), `additions.md` (15 rows), `continuities.md` (12 rows); `assets/` (30 files, every `.puml` with its `.png`, rendered through the self-hosted Kroki and inspected).
- **1a2** Sources: Pi Durable at `bdd9f0399d785189eb1920255e0a5a393bb389e3`; Petrus ES-064 at `011781c357b049accab80e9e3f89b30d5922da56`; Hamsterdan at `e804c02`.

## 1b Review scope and method

- **1b1** Lane reviews during expansion: for each of the five lanes, an evidence checker against sources and a cold reader on the rendered diagrams, then a verification reader; dispositions in each lane's `reviews/round-1.md`. Twelve reviewer runs.
- **1b2** Dossier reviews: reader pass (dossier and assets only, no sources) and evidence pass (dossier, reconciliation record, lane notes, backlog, source access), run as separate fresh reviewers; then a second reader pass and a bounded evidence recheck after the first rework; then a third bounded reader pass after the second rework, and a fourth, narrow confirmatory reader pass after the third. Raw outputs: pi-subagents runs `7329f5a4` (reader 1), `cf03e0aa` (evidence 1), `e7412527` (reader 2), `7d4e3bed` (evidence 2), `08f6cb3f` (reader 3), `ba5bc026` (reader 4).

## 1c Findings and dispositions

| ID | Round | Finding | Disposition |
|---|---|---|---|
| 1c1 | reader 1 | Coordinator liveness read from a document field in the diagrams and from the task record in the prose | One test: the recorded coordinator's task record, absent or terminal counts as none; diagrams and 6b2 aligned |
| 1c2 | reader 1 | "One coordinator at any `seq`" violated between the step commit and the old coordinator's completion | The step commit is the coordinator's terminal commit (spec 1932-1936); checker restated as "at most one non-terminal coordinator" |
| 1c3 | reader 1 | No path from Aborted to Frozen | Host freeze commit after `Conversation.abort()`; S2 edge labeled |
| 1c4 | reader 1 | Frozen rejects stages versus the conversation answering after close | Default for 11e: the net is closed; the host submits to the ownerless PR conversation outside the net; open points named |
| 1c5 | reader 1 | Eleven terms undefined; `[R]` and p4 grades undefined | Terminology rows 1b13 to 1b22 added |
| 1c6 | reader 1 | Figure captions reused section IDs; stray paragraphs without IDs | Captions renumbered `4af1` style; paragraphs numbered |
| 1c7 | reader 1 | `compensate` in a diagram, absent from the tree | Dropped; policies are `restore` and `lose` |
| 1c8 | reader 1 | Instance creation, selection determinism, timer cancel, failure variants, operator surface, staging growth unexplained | 6b0, 6a4, 3a8, 6a5, 7b2 and `operator.ts`, 7c3 added |
| 1c9 | reader 1 | Inflated or sloganized sentences | "first Durable host outside pi-env" removed; slogans trimmed |
| 1c10 | evidence 1 | `[E]` grades lacked the "under the p1 shape" caveat | 6d0 and the grade cells carry it |
| 1c11 | evidence 1 | Spec miscitations: invariant 4 is line 68; the callback rule is 1697-1701; the fault rule is 2006; "or a progress call"; "non-background" | Corrected in the dossier, reconciliation record, and lane notes |
| 1c12 | evidence 1 | Stale lane-note sentences contradicting the dossier (landscape dedup clause, packages 1f2 and the 7,000 figure) | Corrected in the lane notes; recorded here because expansion writes were paused |
| 1c13 | evidence 1 | Pending work without a backlog destination | Backlog items 1h to 1l added |
| 1c14 | reader 2 | 6b2 claimed the step uses the stage's liveness test; the step is `running` inside its own commit | Sentence replaced: the step creates a successor when undelivered batches remain and records its id |
| 1c15 | reader 2 | A step commit queued before the abort marks could create a successor that runs | The freeze commit aborts the recorded coordinator; a step on a frozen instance completes without writing |
| 1c16 | reader 2 | `restore` had no write path under instance abort | Instance abort loses every unprojected occurrence; `restore` and `lose` apply to firing-level abort and are applied by the next step |
| 1c17 | reader 2 | Nineteen more terms undefined; overloaded words | Rows 1b8a to 1b8l added |
| 1c18 | reader 2 | 1a2 pointed to section 11 for the probe; 11f gap | Pointer to 10a; 11f reused for the annotation decision |
| 1c19 | evidence 2 | 11i had no backlog destination; citation ranges 2138-2146 and 2311-2312; scheduler path | Backlog 1l; citations fixed |
| 1c20 | reader 3 | A step commit queued before the abort marks can still project, contradicting "no step projects after an instance abort" | Stated as "at most that one queued step"; the freeze commit now comes first in the abort sequence, so no coordinator is created between the two parts |
| 1c21 | reader 3 | The step's in-commit successor rule was unreachable, since the callback holds the mutation line | Rule removed; the step reads inside its callback and delivers every staged batch; a later stage finds the coordinator terminal and creates the next one |
| 1c22 | reader 3 | Twelve more undefined terms; the step's write list omitted the freeze write; instance-states lacked `Open -> Aborted`; `Failed` could not be `Lost` | Rows 1b8m to 1b8x; 6a1 lists the freeze write; both state diagrams corrected |
| 1c23 | reader 4 | A redelivered webhook or repeated poll after a coordinator fault woke nothing, because the duplicate branch skipped the liveness test | Both stage branches run the liveness test when any batch is undelivered (6b2, 9i, ingress diagram) |
| 1c24 | reader 4 | A stage landing between `Conversation.abort()` and the freeze commit could create an unmarked coordinator | Freeze commit ordered first (6d1, 6e2, S2, B4, 1b6 in the behaviors note, `abort.ts`) |
| 1c25 | reader 4 | `faulted` outcome not named in 6e1; six wording terms undefined | Fixed in 6e1 and 1b |

## 1d Round 4 result

- **1d1** Verdict: accept with nits. The four staged-batch cases (before any coordinator, during reservation, during the callback, after the step commit) close by text; the fifth (after a fault) is closed by 1c23. Exactly one queued step may project after an abort, stated once and contradicted nowhere. No disagreement between the four PNGs and sections 6a, 6b, 6d, 6e; omissions in the figures are covered by the prose.
- **1d2** Main-agent acceptance: each round-3 and round-4 finding was checked against the spec passages the dossier cites (callback holds the line, 1697-1700; queued commit, 2160-2161; abort mark rejection, `scheduler.ts:2341-2342`) before the fix was written. The dossier, the reconciliation record, the behaviors note, and the diagrams were updated together.

## 1e Checks performed by the main agent

- **1e1** Every diagram rendered through Kroki and looked at after each edit; collisions and illegible labels fixed before review.
- **1e2** Every asset referenced by the dossier exists in `assets/` (`.png` and `.puml`).
- **1e3** Spot checks of reviewer-cited spec lines: 1013-1016, 1298, 1757, 2011 versus 2006, 5178-5181; `registry.ts:9-10, 23-26`; `scheduler.ts:2341-2342`.
- **1e4** The three reconciliation documents were written before the dossier and the dossier cites them in 12a.

## 1f Remaining limits

- **1f1** D1 is design intent. The six Durable behaviors it rests on are each read in the spec (reader 2 of the behaviors lane cited them) but not executed together. Probe p4 (dossier 10a) is the resolving evidence; it is executable work and needs the Navigator's authorization (03-expand Q6).
- **1f2** All `[E]` evidence ran under the earlier "coordinator waits" shape; the mechanisms tested are shape-independent, and p4 repeats them under D1.
- **1f3** Sizes are `[R]` estimates. Hamsterdan numbers are measured; Petrus Next numbers are not.
- **1f4** Layout nits left by reviewers (label crowding in `task-states` and `components`; dim C4 boundary titles) are recorded in the backlog.
- **1f5** Completion of this collapse records the current understanding. It is not approval of the open decisions in dossier 11 and not authorization to implement.
