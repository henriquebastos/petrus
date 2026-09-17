---
code: ES-063
title: Minimal computation calculus over Petri nets
status: Active
status_reason: >-
  Opened 2026-09-17 from a Navigator research agenda. The inquiry grows a tiny
  computation language one increment per session (L0 to L9), rebuilding the
  Hamsterdan CI loop from its smallest slice, with every increment lowered to
  a canonical Net and run both under the deterministic-simulation kit and in
  the world profile. No session has run yet. No kernel change is authorized
  by this story; a kernel change needs a recorded counterexample here, a
  decision record, and its own Technical Story.
opened: 2026-09-17
updated: 2026-09-17
related:
  - ES-059
  - ES-060
  - CV20.DS2
  - docs/process/deterministic-simulation-testing.md
  - docs/project/decisions/records/2026-08-13T1740Z-progressive-disclosure-preserves-runtime-power.md
  - docs/project/decisions/records/2026-07-28T0133Z-python-dsl-compiles-authored-specifications-to-canonical-nets.md
source_context:
  - Navigator research prompt "Initial Research Plan Prompt" (vault conduit
    2026-09-17 Petrus Research Experiment; 400 phases; not copied here)
  - Hamsterdan commit 0eb0264, src/hamsterdan/readiness/net_v5/ci.py
  - Petrus commit 3f85fc2
promotes_to: []
promoted_to: []
promoted_at:
---

# Minimal computation calculus over Petri nets

## 1 Question

What is the smallest language of computation that a person can write
succinctly and reason about locally, whose programs compile into a durable
Petri net that Petrus can run, replay, and simulate?

The Navigator's intuition, in one sentence: today authoring forces a choice
between a simple topology with status-heavy records and routing, or a complex
topology with a hard-to-read net DSL. A compiler may give a third option: a
simple semantic source, natural domain data, a generated complex topology, and
a small durable runtime.

## 2 Method

The repository is the laboratory. Each session:

1. states one semantic question and the hypothesis it attacks;
2. picks the smallest slice of the Hamsterdan CI loop that exposes it;
3. adds one increment to the language (`L<N>`), expressed as experiment code
   under `experiments/`;
4. lowers it to a canonical Net through the existing DSL and Engine doors;
5. runs it under the deterministic-simulation kit (seeded, virtual clock) and
   once against the world profile (JSONL History, real Dispatch), through the
   same Engine;
6. inspects the Net and the History;
7. classifies what was semantic, structural, runtime policy, or data plumbing;
8. adds a primitive only against a recorded counterexample; tries to derive it
   first;
9. writes a one-to-two page report, updates the [ledger](ledger.md) and the
   [counterexamples](counterexamples.md), and ends with one paragraph naming
   the existing theory the step resembles and why.

Rules carried from the research prompt and the local contract:

- Do not design the final DSL. Grow the language by evidence.
- Do not start with theory. Name theory after the concrete step.
- Attack the stated hypotheses. A minimal counterexample is worth more than a
  preserved architecture.
- Keep examples tiny. One semantic question per program.
- Preserve failed experiments in the counterexample corpus.
- Experiments never modify `src/`. See the story status for the kernel rule.
- Track generated net size in every report; the hosted simulation profile
  caps places and transitions at 128.

## 2a Standing lens: three jobs in one handler

S0 and the Navigator's reading of `ci.py` set the lens every session applies.
A Hamsterdan handler today does three jobs at once:

1. **business logic** — the fold the programmer must write (freshness compare,
   which fact to emit); must remain a plain, testable function;
2. **shape adaptation** — unpacking bound tokens and packing results into
   places (`values`, `route`); mechanical, to be generated;
3. **routing that stands in for topology** — `if` branches returning the
   state unchanged ("not the exact head", "older evidence"); the marking
   could carry this.

Hypothesis: the compiler generates job 2 entirely, moves as much of job 3 as
possible into places, arcs, colors, and guards, and leaves the programmer job 1
as ordinary functions whose purity or effectfulness is declared in the source
(pure lowers to a `Handler`, effect to an `ActivityHandler`). The residue of
job 3 that cannot become topology is what each session must name.

## 3 Seed example

The Hamsterdan CI loop (`readiness/net_v5/ci.py` at the pinned commit) owns a
`CiState` baton (`head, base, policy, lineage, incarnation, best, status,
fingerprint, parked`). Its transitions `admit_head`, `assess`, `recheck`,
`end`, and `drain_echo` each consume one mail and the baton, fold, and route
the baton back, often unchanged. The record carries the process state that the
marking could carry. That is the pattern under study. The end goal, outside
this story, is the full nine-loop `net_v5` expressed as short readable code.

## 4 Sessions

| # | CI-loop slice | Language increment | Question | Hypothesis attacked | Status |
| --- | --- | --- | --- | --- | --- |
| S0 | `heads → admit → state` as a bare net, black tokens | `L0`: none; read the machine | Semantics, policy, durable, derived; shared harness | orientation | Done: [report](experiments/s0-the-machine/report.md) |
| S1 | "run observed after head admitted", no data | `L1`: named steps and dependencies | Is sequencing a primitive or a dependency edge? | "Data dependencies are control flow" | Planned |
| S2 | `RunWork` arrives; verdict emitted | `L2`: typed values, multi-output | Is a record one fact or several? Is projection computation? | "Projection is compiler adaptation" | Planned |
| S3 | Two heads in flight; a run binds to its head | `L3`: bindings, same type twice, read vs consume | What identifies a value? | "Binding, not type, wires the graph" | Planned |
| S4 | `fetch_check_runs` as a real effect; freshness compare pure | `L4`: pure vs effect; crash at every boundary | What must enter History? Purity contract | ES-059 grain rule | Planned |
| S5 | `conclusion ∈ success \| failure`; failure mails escalation | `L5`: alternatives, typed failure, recover | Guards vs sum-typed places; CEL absence limit | "Sums explain branches" | Planned |
| S6 | New loop version while a head is mid-flight | `L6`: program identity, versioning | Resume V1 History under V2 net | Kernel gap: no net fingerprint | Planned |
| S7 | Rerun budget, wait, timeout, `parked` reissue | `L7`: time, retry as cycle, race, permits | Are retry/timeout/race/bracket derived? | "Combinators are derived" | Planned |
| S8 | Many check runs per head before a verdict | `L8`: collections, completion set, ordered gather | Static topology + dynamic multiplicity enough? | "Static topology suffices" | Planned |
| S9 | CI loop reused by review and mutation; nested close | `L9`: reuse, composition, continuation | Does first-order composition suffice? | "Continuation is graph structure" | Planned |
| S10 | Checkpoint | Corpus, primitive audit, reference interpreter vs `simulate()`, report | — | — | Planned |

Deferred past S10: public frontend and notation (ES-060, CV20.DS2), explain
and why-blocked tools, theory essays, distributed placement (CV10), History
migration and compaction, performance.

## 5 Relation to other records

- [ES-059](../es-059-mit-dataflow-functional-programming-analysis/index.md)
  is dated evidence: its grain rule, byte-stable lowering, and limits are
  cited, not extended. The Navigator judged its slice too large to learn from
  step by step; this story starts from the smallest net.
- [ES-060](../es-060-expressive-authoring-notation-design/index.md) stays
  Paused. The CI-loop seed answers its missing benchmark choice; supersession
  is decided at S10.
- [CV20.DS2](../../roadmap/cv20-approachable-petrus/cv20-ds2-expressive-flow-authoring.md)
  may promote accepted evidence. This story delivers no public API.
- Petrus gaps that may become Technical Stories only after a counterexample:
  no net fingerprint in History, no logical-value identity layer, nominal-only
  colors, CEL cannot produce tokens or test absence.

## 6 Structure

```text
es-063-minimal-computation-calculus-over-petri-nets/
  index.md            # this file: question, method, sessions, disposition
  ledger.md           # primitive / derived / compiler / policy table
  counterexamples.md  # smallest programs that broke a hypothesis
  experiments/
    s<N>-<slug>/      # one directory per session: README, code, tests, report
```

## 7 Log

- 2026-09-17: Story opened. Plan agreed with the Navigator in the vault
  conduit.
- 2026-09-17: S0 done. Three observations: a transition's production lives in
  the handler by Petrus design, so a source function lowers to arcs plus a
  generated handler; the hosted simulation profile cannot run a
  join or a handler, so the Engine doors and the DST kit are the
  deterministic side; waiting is marking. Harness established.
