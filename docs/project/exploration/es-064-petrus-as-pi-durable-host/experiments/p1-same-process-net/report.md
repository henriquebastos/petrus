# p1 report: same-process toy net on Pi Durable

Date: 2026-10-21. Upstream `earendil-works/pi` commit `bdd9f03`,
`packages/durable` 1.3.0 + Unreleased, source build. Node v26.8.2, macOS
arm64. Versions and setup: [`../README.md`](../README.md) §1 and §3.

## 1 Question

Can a Pi Durable document be the authority for a Petri marking, with
transition firings as tasks that the same commit creates, and does the
runtime run forked firings concurrently and join them?

## 2 Setup

Net (toy semantics, see [`../README.md`](../README.md) §5):

```text
start --fork--> a, b
a --work_a (external effect)--> a_done
b --work_b (deterministic)--> b_done
a_done + b_done --join--> done
```

- Marking: `defineDoc` `es064.marking`, scope `conversation`, history
  `latest`, `checkpointWhen: () => false` (`shared/toy-net.ts`).
- Scheduler: task `es064.scheduler`, phases `step` and `project`. `step`
  reads the marking inside `runtime.commit()`, consumes the input tokens of
  every enabled transition, creates one `es064.transition` child task per
  firing with `tx.createTask(..., { ownership: { kind: "task", taskId } })`,
  and returns `{ status: "waiting", on: created, policy: "allSettled" }`.
  `project` reads each firing's terminal outcome with `tx.task(id)` inside a
  second commit and adds the produced tokens.
- Transition: task `es064.transition`, phase `run`; the `effect` handler
  appends to `effects.log` before it commits its terminal outcome.
- Storage: `openNodeSqliteStorage` in a fresh temp directory.
- Observation: `harness.subscribeCommits()` records every
  `CommitPublication`; `harness.taskGraph()` samples live transition tasks.

Command:

```sh
node --conditions=source --experimental-strip-types es064-probes/p1-same-process-net.ts
```

## 3 Assertions, expected versus observed

| # | Assertion | Expected | Observed | Grade |
| --- | --- | --- | --- | --- |
| 1 | Scheduler outcome | `completed` | `completed`, result `places.done=1`, `firings=4` | `[E]` |
| 2 | Final marking | `done=1`, all others 0 | `{"start":0,"a":0,"b":0,"a_done":0,"b_done":0,"done":1}` | `[E]` |
| 3 | Firing count | 4 (`fork`, `work_a`, `work_b`, `join`) | 4 | `[E]` |
| 4 | In-flight set at the end | empty | empty | `[E]` |
| 5 | External effect count in one process | 1 | 1 | `[E]` |
| 6 | Commits that both change the marking and create pending `es064.transition` records | 3 (`fork`; `work_a`+`work_b`; `join`) | 3: `seq=4`, `seq=9`, `seq=15` | `[E]` |
| 7 | One commit creates both forked firings together with the marking change | yes | `seq=9 firingTasksCreated=2 scheduler=waiting places={"start":0,"a":0,"b":0}` | `[E]` |
| 8 | Task graph shows both forked firings live at the same time | at least one sample | 2 samples, first `["10:pending","11:pending"]` | `[E]` |
| 9 | A reopened Harness reads the same marking with no task code run | same `places` | same | `[E]` |
| 10 | Scheduler record is terminal in storage | `terminal` | `terminal` | `[E]` |

Full output: [`logs/p1-run1.log`](logs/p1-run1.log). Marking `log` after
the run:

```text
initial marking start=1
fire fork#1 consume=[start] task=9
project fork#1 produce={"a":1,"b":1}
fire work_a#2 consume=[a] task=10
fire work_b#3 consume=[b] task=11
project work_a#2 produce={"a_done":1}
project work_b#3 produce={"b_done":1}
fire join#4 consume=[a_done,b_done] task=12
project join#4 produce={"done":1}
quiescent
```

## 4 Findings

- `[E]` Atomic marking-plus-firings commit. One `runtime.commit()` holds the
  document delta (consumption) and the new task records. The publication for
  `seq=9` carries two pending `es064.transition` records, the scheduler's
  `waiting` state, and the marking document value in one `CommitPublication`.
  This matches ES-064 §5 finding 2 and `README.md:92-97` ("Commit: an atomic
  write ... can append entries, edit documents, and create tasks together").
- `[E]` Enablement is computed against committed state. The scheduler reads
  the marking through `tx.doc()` inside the commit callback, not from a
  phase-local variable, so a rerun of `step` after a crash sees the committed
  marking (p2 confirms this).
- `[E]` Fork gives concurrency at the task level. The two forked firing
  tasks are created together and were both live in the task graph at once.
  In this run they were observed as `pending` together; the scheduler
  reserves and runs them in ID order inside one process. No claim is made
  about parallel execution of handler code beyond the event loop.
- `[E]` Join is `waiting` with `allSettled` on the firing IDs, as
  `README.md` "Child Tasks" documents. The scheduler ran no code while
  waiting.
- `[E]` Projection is a separate commit from the firing's terminal commit.
  This separation is the host's choice; the runtime does not require it.
- `[D]` The task graph is an ownership tree, not the net: it shows
  `es064.scheduler` owning `es064.transition` tasks, and nothing about places
  or arcs. Net structure lives only in the host's input and document.

## 5 Unsupported cases

- Token identity, colors, FIFO order, read or inhibit arcs, guards, weights,
  net timers: not modeled. The toy is count-based.
- No History: the marking document is `latest`, so earlier markings are not
  readable. A `rewindable` document with `snapshotAsOf()` exists
  (`README.md` "Your Own State") but was not tested.
- No test of what happens when the `step` commit callback throws, or when
  the registry lacks the task definition at reopen (upstream
  `harness-tasks-recovery.test.ts` covers the latter, `[D]`).
- MemoryStorage was not used; SQLite was.

## 6 Reproducibility

Three consecutive runs passed: `p1-run1.log`, `p1-run2.log`, `p1-run3.log`
in the scratch directory (`exit=0`, last line `p1 PASS`). Task IDs (8-12)
and commit sequence numbers (4, 9, 15) were identical across runs. The
number of task-graph samples varies (2 in run 1) because sampling is
event-driven.

## 7 Source anchors

- `packages/durable/src/types.ts:245-331` `TaskRuntime` (`commit`,
  `outcomes`, `sleepUntil`).
- `packages/durable/src/types.ts:910-1005` `Tx` (`doc`, `createTask`,
  `task`).
- `packages/durable/src/types.ts:898-904` `CommitChange`, `CommitPublication`.
- `packages/durable/src/documents.ts:39-57` `defineDoc`.
- `packages/durable/test/examples/24-child-tasks.ts` (pattern this probe follows).
- `packages/durable/README.md` "Concepts", "Child Tasks", "Task Graph",
  "Your Own State".
