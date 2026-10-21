---
artifact: exploration
code: ES-064
title: Petrus as a host for Pi Durable
status: Completed
status_reason: >-
  Opened 2026-10-21 from a Navigator question: if Petrus were rebuilt on top
  of, around, or beside the TypeScript package @earendil-works/pi-durable,
  would that be feasible, and what would change, be lost, or be gained? The
  story collects a dated upstream survey, a Petrus preservation inventory, and
  isolated executable probes. It authorizes no implementation, rewrite, or
  dependency change in Petrus; any such change needs a decision record and
  its own roadmap item. Closed 2026-10-21: the investigation answered its
  question (feasible, under Hypothesis C) and the design that followed is
  ES-065, which supersedes sections 9 and 10 here.
opened: 2026-10-21
updated: 2026-10-21
related:
  - ES-062
  - ES-063
  - CV10
  - CV20
  - docs/product/principles.md
  - docs/runtime-guide.md
source_context:
  - Petrus commit 011781c357b049accab80e9e3f89b30d5922da56
  - earendil-works/pi commit bdd9f0399d785189eb1920255e0a5a393bb389e3
    (packages/durable, version 1.3.0, MIT)
research_sources:
  - https://github.com/earendil-works/pi/tree/main/packages/durable
promotes_to: []
promoted_to: []
promoted_at:
---

# Petrus as a host for Pi Durable

## 1 Question

Petrus owns Petri-net semantics, one append-only History per Instance, and
explicit effect boundaries. Agenticus integrates the Pi coding agent through
a subprocess bridge. `@earendil-works/pi-durable` is a new TypeScript
durable agent harness: conversations, model turns, tool calls, and
application state commit to storage before anything is shown, and a restarted
process continues from the last checkpoint.

If Petrus were rebuilt on top of, around, or beside Pi Durable:

- Is the rebuild feasible?
- What would change, what would Petrus lose, and what would it gain?
- Which of the three shapes, on top, around, or beside, keeps the Petrus
  product promise with the least maintenance for a solo maintainer?

The Navigator's intuition: the Pi harness will keep evolving, and a Petrus
that composes with it could add Petri-net capabilities to coding agents in
the same process, with less infrastructure to own.

## 2 Settled constraints

These constraints bound the inquiry. They come from
[product principles](../../../product/principles.md) and the current
[runtime guide](../../../runtime-guide.md).

- The net instance owns durable state. Agent private state cannot override
  History. The runtime must remain useful without any agent.
- Execution is explainable from History. Canonical History is not compacted.
- Observed Activity results are recorded so replay does not repeat effects.
- A language change and a scope reduction are two separate decisions.
- Nothing in this story changes Petrus runtime code, manifests, or
  dependencies. Probes run in isolated scratch directories.

## 3 Method

1. Survey the upstream package at one pinned commit. Separate shipped
   behavior from plans. Record the npm-versus-GitHub mismatch if it persists.
2. Inventory what Petrus must preserve, with source anchors, and what is
   supported, qualification-only, experimental, or planned.
3. Run isolated executable probes against the pinned upstream source:
   same-process token scheduler with durable transitions, recovery across
   real process death, interruption before and after a recorded step, and
   cancellation or stale completion.
4. Compare the three shapes against the constraints and the probe evidence.
5. Record the open product trade-offs as Navigator questions. Close with a
   disposition and, if warranted, a decision record.

Grade every claim by provenance: `[E]` executable, `[D]` docs-verified,
`[R]` reported, `[X]` refuted.

## 4 Evidence

| Date | Artifact | Grade | Scope |
| --- | --- | --- | --- |
| 2026-10-21 | [Pi Durable upstream survey](artifacts/2026-10-21-pi-durable-upstream-survey.md) | `[D]` | Package identity, runtime model, recovery, storage, embedding, probes to run |
| 2026-10-21 | [Petrus preservation inventory](artifacts/2026-10-21-petrus-preservation-inventory.md) | `[D]` | Differentiators, durability boundaries, Pi integration routes, retain/port/remove table, maintenance footprint |
| 2026-10-21 | [Pi Durable reuse boundaries](artifacts/2026-10-21-pi-durable-reuse-boundaries.md) | `[D]` | Coding-agent dependency, transaction API, retention, isolation, versioning, inspection |
| 2026-10-21 | [Executable probes](experiments/README.md) | `[E]` | Same-process net, SIGKILL recovery on SQLite and JSONL, durable sleep, abort and stale completion, npm-versus-source mismatch |
| 2026-10-21 | [Pi Durable seams](artifacts/2026-10-21-pi-durable-seams.md) | `[D]` | Storage conformance, Session without Harness, host callbacks, custom task kinds, document semantics, scheduler size |
| 2026-10-21 | [History and session convergence](artifacts/2026-10-21-history-session-convergence.md) | `[D]` | Petrus events as entries, transcript in History, seq order, DST needs, model conflicts |
| 2026-10-21 | [Extension deltas](artifacts/2026-10-21-pi-durable-extension-deltas.md) | `[D]` | Candidate upstream changes, sizes, classes, beside-upstream alternatives, upstream cadence |

The three artifacts are dated subagent reports. The probes ran against a
scratch copy of the pinned source. Verify a cited claim against the current
source before reusing it.

Correction to the reuse-boundaries report, checked on 2026-10-21 `[E]`:
`contextRetentionMs` and `documentRetentionMs` are in-memory cache
lifetimes (`README.md:416-417`), not storage deletion. Compaction appends a
`pi.compaction` entry and keeps older entries in storage (`README.md:550`).
The model view is compacted; the transcript is not.

## 5 Findings so far

- `[D]` Pi Durable is a durable agent harness, not a workflow engine. Tasks
  are restartable phase callbacks with checkpoint commits. A phase reruns
  from its top after a restart. It supplies no Petri-net semantics.
- `[D]` One atomic commit can append entries, edit documents, and create
  tasks together. A Petri marking can be a committed document, and
  transition firings can be tasks created in the same commit. The task
  graph is an ownership graph, not a net.
- `[D]` Pi Durable gives no exactly-once guarantee for arbitrary external
  effects. Tool `replay: "safe"` opts into retry. This matches the Petrus
  at-least-once posture but not its terminal-freeze-before-projection rule.
- `[E]` Published npm `pi-durable@1.3.0` (2026-10-15) and the pinned GitHub
  source carry the same version with different public APIs: the source has
  `sleepUntil`, a `sleeping` task status, an `[Unreleased]` breaking
  section, and SQLite schema v2. All probes target the GitHub commit.
- `[E]` The Pi coding agent does not depend on `pi-durable`
  (`packages/coding-agent/package.json:43-49`). Only the separate `pi-env`
  package does. Embedding the harness does not reuse the interactive CLI,
  its TUI, or its project-local extension and skill discovery.
- `[E]` One `runtime.commit()` stores a marking-document change and the
  creation of two firing tasks atomically, in one `seq` (p1, 3/3 runs).
- `[E]` After a real SIGKILL, a phase reruns from its top and repeats an
  effect done before its next commit. A committed terminal outcome is not
  re-executed; the owner reruns its projection phase from the checkpoint and
  reads the stored outcome (p2, SQLite 3/3, JSONL 2/2). The host, not the
  runtime, chose this freeze-then-project separation.
- `[E]` A durable sleep survives a kill and resumes at the next checkpoint
  in a new process (p2).
- `[E]` A late completion after `abortTask` is rejected by the cancelled
  context and, failing that, by the durable abort-mark gate
  (`scheduler.ts:2341-2342`). The effect is not undone. Aborting an owner
  skips its remaining phases, so a child firing that had already completed
  is never projected (p3, 4/4 runs). The Petrus rule "an accepted terminal
  projects before the scope closes" would be host code.
- `[D]` Every recovery claim is single-host, single-process. Upstream states
  one process owns a storage at a time, with no cross-process locking, and
  SQLite runs `synchronous = NORMAL`. No power-loss or multi-host claim.
- `[D]` The largest Petrus maintenance footprint is Agenticus, about 46% of
  listed source lines. Its identity domains, custody, cleanup proof, and
  recovery classification have no verified upstream equivalent yet.
- `[D]` Petrus artifacts that are already language-neutral: net-definition
  v3, net-document v1, observation v1, golden traces, DST scenarios.

## 6 Open questions for the Navigator

> Answer inline below each question. Say "answered" when done.

### 6a Q1: Product scope

Is the target a general net runtime that works with zero agents, with Pi as
one optional integration, or a smaller durable application for Pi agents?
The first keeps the Petri kernel, arbitrary Activities, external ingress, and
Arx contracts as core. The second makes some of them deliberate lost scope.

**Answer:**

### 6b Q2: Loop ownership

Who owns the model and tool loop: the Pi session, the application, or the
Net? Native Pi reuse costs less loop maintenance and gives coarser recovery.
Net-owned phases keep finer History and carry a bounded mirror of upstream
behavior.

**Answer:**

### 6c Q3: Failure promise

Which failure promise matters: host restart, power loss, multi-host
failover, or provider-side reconciliation? Current Petrus evidence differs by
store and profile.

**Answer:**

### 6d Q4: Provider and placement breadth

Which qualification-only providers and placements, for example Codex A3,
Gondolin, ZeroMQ, Absurd, and retained territory, must survive? Reducing this
matrix may save more than changing language.

**Answer:**

### 6e Q5: Compatibility

Must old Python APIs or persisted runtime state stay readable? Net
definitions, History codec, DST artifacts, and provider stores each have
their own version policy.

**Answer:**

### 6f Q6: Inspection surface

How much of observation, explanation, fork, simulation, and Arx compatibility
must survive? These are product contracts beyond a durable queue and a
session store.

**Answer:**

### 6g Q7: Upstream dependency risk

Pi Durable is marked experimental and its API changes without notice. What
level of upstream churn is acceptable for the Petrus core, as opposed to an
adapter at the edge?

**Answer:**

## 7 Experiments

Experiment reports live under `experiments/`. Planned:

- `p1-same-process-net`: a tiny token scheduler with fork and join, with
  marking as a committed document and transitions as tasks.
- `p2-recovery`: real child-process death between commits, with duplicated
  external effect counted.
- `p3-cancellation`: abort and stale completion against the public API.

## 8 Shape comparison

Three shapes were compared against the settled constraints and the evidence.

| Shape | What Petrus stops owning | What Petrus keeps owning | Verified risk |
| --- | --- | --- | --- |
| **Beside**: Python Petrus, Pi Durable reached through an adapter | Nothing today; an optional second agent route | Everything it owns now | Python-Node bridge stays; two durable stores, two recovery models |
| **Around**: TypeScript Petri kernel embedded in a Pi Durable host | Task scheduler, checkpoints, sleep timers, storage, model and tool loop, telemetry | Marking authority, History codec, selection, terminal freeze and projection order, close-before-project rule, custody and secrets | Experimental upstream API; same version with different APIs; the harness never reuses the Pi CLI; single-process storage ownership |
| **On top**: Petrus semantics expressed as Pi Durable tasks and conversations | All of the above plus the semantic History | Nothing authoritative | Refuted by evidence: the task graph is ownership, not a net; transcript is for the model; no close-before-project rule |

`[E]` evidence supports feasibility of **Around** at the toy level. It does
not show that the Petrus kernel ports with its golden traces intact; no
golden fixture was checked. `[X]` evidence refutes **On top** as a way to
keep the product principles.

## 9 Disposition

Status: completed 2026-10-21. The Navigator chose Hypothesis C (marking as a
Durable document, no replay, break golden-trace compatibility) and asked for
a blank-page design; that design is [ES-065](../es-065-petrus-next-design/index.md),
which supersedes the recommendation below and section 10. The Navigator
questions in section 6 are carried to ES-065 with defaults. The text below is
kept as the dated recommendation at the time.

Driver recommendation, confidence about 80%:

- Do not rebuild Petrus **on top** of Pi Durable. The runtime supplies
  durability for tasks and transcripts, not Petri-net semantics, uncompacted
  semantic History, or the close-before-project rule.
- Do not start a full TypeScript rewrite now. Pi Durable is marked
  experimental, its published package and source diverge under one version
  number, and the Pi coding agent itself does not run on it yet. A core
  dependency on it would import that churn into the Petrus kernel.
- The credible shape is **Around**, as a bounded future option: a
  TypeScript Petri kernel that owns marking, History, and projection order,
  hosted by Pi Durable for scheduling, checkpoints, sleep, and storage. The
  probes show the primitives exist. The cost is a kernel port, a History
  codec port, and the host rules Pi Durable does not enforce.
- The cheapest win is independent of language: reduce the provider and
  placement matrix (Q4). Agenticus is about 46% of the source and most of
  its machinery has no upstream substitute in any shape.

Bounded next experiment, if the Navigator wants to keep this open: port one
Petrus golden trace to a TypeScript kernel on Pi Durable and compare the
History byte for byte. That answers the only question the toy cannot.

No roadmap item, decision record, or dependency change is created by this
story. A later decision record would promote or close it.

## 10 Hypothesis B: extend or rewire Pi Durable so Petrus can stand on it

Navigator hypothesis, 2026-10-21: instead of fitting Petrus to the runtime as
shipped, change the runtime, or build alternative components and rewire
them, so that the Petri-net History and the agent session become one log.
Single-process limit accepted. Three read-only reports in section 4 give the
evidence. The parent checked the decisive claims against source.

### 10a Layer view: what Petrus would stand on

- `[D]` Pi Durable is two layers. `createSession(storage, { now, setTimer })`
  returns the Session kernel alone: transactions, entries, documents, task
  records (`session.ts:76-88`). The Harness adds registry, scheduler, agent
  tasks, submissions.
- `[D]` Any task executes only through the Harness scheduler. A custom task
  kind registers through an extension; the built-in `GenerationTask`,
  `ToolTask`, and `CompactionTask` are always installed and name collisions
  are rejected (`registry.ts:8-19`). Replacing a built-in needs a fork.
- `[D]` Storage is pluggable. `MemoryStorage` is a first-class export. A
  1,682-line conformance suite states what a backend must satisfy.
- `[D]` `now` and `setTimer` are injectable at both layers. There is no
  public seam to choose which ready invocation runs next.
- `[D]` "One process owns a storage" is guidance. Nothing enforces it.

### 10b Ledger view: one log or two

- `[D]` One storage has one `seq`, strictly increasing per atomic commit,
  across entries, tasks, submissions, and documents. If the agent
  conversation and the net live in one storage, they already share one
  commit order. This is the part of the hypothesis that holds as shipped.
- `[D]` Records are typed tables, not one canonical append log. `EntryRecord`
  has a free `kind` and JSON `data`, so a History event fits in an entry.
  What it does not carry: Petrus dense positions, batch membership,
  occurrence identity, canonical bytes. An adapter record contract would
  define them. Existing golden traces would match only if the adapter
  preserves the canonical encoding.
- `[D]` Documents are Chord operation streams with checkpoints, not
  replay-derived state. `rewindable` history exists only for
  conversation-scoped documents. Marking as a stored document would make
  the document a second authority. The safe mapping: History entries are
  canonical; a document is a cache.
- `[D]` The JSONL main journal is not compacted. Compaction appends a
  summary entry. Rewind moves the head. Sidecars and latest-only documents
  are reclaimed. So the log of entries is append-only in practice; the
  storage as a whole is not.
- `[R]` `GenerationTask` hooks (`afterResponse`, `afterTools`) could emit one
  History entry per model round into the same storage. That would give the
  net finer visibility of an agent run without owning the loop. Whether the
  hook runs inside the generation commit or beside it was not verified.

### 10c Delta view: what must change upstream

| Petrus need | Beside-upstream component | Upstream delta | Class |
| --- | --- | --- | --- |
| Close-before-project | Owner task's abort handler: the abort invocation starts only after owned work is no longer live (`spec.md:1013-1016`); it reads stored child outcomes and projects | none | host rule |
| Transition worker with no model | Custom task kind, no `GenerationTask` installed in that conversation | none | additive |
| Selection policy | One coordinator task reads marking, applies policy, creates chosen firings in one commit | opt-in ready-task selection hook, medium, needs agreement | optional |
| Stable intent, at-most-once | Occurrence id as `requestId`; attempt ledger in History | generic effect ledger: large, cross-cutting | avoid |
| Replay-derived marking | History entries canonical, document as cache | replacing document authority: redesign | avoid |
| Deterministic run | Fake `now` and `setTimer`, `MemoryStorage`, coordinator creates firings in deterministic sets so scheduler order does not matter | test-only step driver, small-medium | optional |
| Multi-owner fencing | out of scope under single-process limit | storage-level fencing: substantial | later |

- `[D]` Upstream posture: `CONTRIBUTING.md` says keep the core minimal and
  favor extensions; maintainer approval before a PR. The Durable API moved
  fast in September and October (sleeping tasks, blocked tasks, crash-loop
  guard, typed reports, telemetry, document contract change). The Pi coding
  agent does not run on Durable, so Durable's roadmap follows other hosts.
- `[R]` A fork is not justified for the single-process target. Every
  need above has a beside-upstream component. The two optional deltas
  are small and additive, and can wait until a prototype shows the
  coordinator is not enough.

### 10d What it would take, sized

- Port the kernel to TypeScript: canonical net, marking, enabledness,
  selection, projection. Language-neutral artifacts (net-definition v3,
  net-document v1, golden traces, DST scenarios) are the acceptance tests.
  This is the dominant cost and it is independent of Pi Durable.
- History record contract on entries: positions, batches, identity,
  canonical encoding. Small spec, strict tests.
- Adapter: coordinator task kind, firing task kind, owner abort handler
  with projection, `requestId` from occurrence id. The p1 to p3 toy shapes,
  made real.
- Agent as Activity: one conversation per agent run, tools as an extension,
  one `deliver_token` tool back into the net, `pi-env` for the remote hand.
- DST harness: `MemoryStorage`, fake clock and timers, kill-and-reopen
  runner, independent checkers over History entries.
- Alternative rewiring worth one probe: a Petrus-owned `Storage` backend
  over the Petrus SQLite file that passes the conformance suite. That puts
  the Durable log inside the Petrus database instead of the reverse.

### 10e Driver view

The hypothesis holds better than Hypothesis A. The runtime does not need to
become a Petri-net engine. It needs to stay what it is: an atomic log with
one `seq`, pluggable storage, injectable time, and generic task kinds. The
Petri kernel sits beside the agent loop as a sibling task kind over the
same Session. The History and the session converge at the storage, not at
the record family. Upstream deltas are optional. The cost that remains is
the kernel port, and that cost exists in every TypeScript shape.

Bounded next experiment, p4: Session plus custom task kinds only. History
events as entries with a canonical encoding, marking replayed from entries,
`MemoryStorage` with fake `now` and `setTimer`, two runs with the same seed
give the same entry log; an owner abort handler that projects a completed
child; one `GenerationTask` hook emitting an entry per round with a scripted
model. No Petrus code, no live model.
