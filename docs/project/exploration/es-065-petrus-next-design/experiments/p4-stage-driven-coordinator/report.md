# ES-065 probe p4: the stage-driven coordinator on Pi Durable

Date: 2026-10-21. Executable probe of design decision D1 (dossier 3a1) with the
behaviors in 6a1, 6a2, 6b2, 6d1, 6d1a, and D3 (3a3), on
`@earendil-works/pi-durable` at `bdd9f03`. The dossier (1a2, 10a) asked for
this probe before any code is written. Result: **7 of 7 assertions hold, plus
one added case (A3b), 3 of 3 runs**; the runs are byte-identical after the
timestamps are removed (83 `ok` checks per run).

This is a toy on Durable, not Petrus code. It proves what Durable gives a host
that chooses the D1 shape; it proves nothing about Petrus semantics.

Grades: `[E]` executed here, `[X]` refuted, `[U]` could not test.

## 1 Versions

Same as [ES-064 README section 1](../../../es-064-petrus-as-pi-durable-host/experiments/README.md):
upstream `earendil-works/pi` at `bdd9f0399d785189eb1920255e0a5a393bb389e3`,
`packages/durable` `1.3.0` source (not the npm tarball), scratch copy
`/tmp/es064-pi-durable-bdd9f03-20261020T212407`, Node v26.8.2, macOS 26.6.2
arm64. Petrus at `bf06480ba5d39b8a00211db57490e6a1697bd9e9`, not run.

## 2 Method

- Storage: `MemoryStorage` (`src/storage/memory.ts:237`). Clock: `HarnessOptions.now`
  and `setTimer` (`src/harness/types.ts:631`, `:639`) with a fixed `now` of
  1 000 000 and a `setTimer` that records foreground timers and never fires them.
  No model is called (`createModels()` with no provider).
- Design under test, in [`p4-net.ts`](p4-net.ts): three conversation documents
  (`p4.marking` rewindable with fork `asOf`, `p4.staging`, `p4.instance`); task
  kinds `p4.coordinator` (phase `step`) and `p4.firing` (phases `run`, `due`);
  `stage(tx, key, batch)` as written in 6b2; the step as in 6a1, toy form: apply
  every undelivered batch, append one `p4.occurrence` entry, return the terminal
  outcome in the same callback.
- Scenarios, in [`p4-stage-driven-coordinator.ts`](p4-stage-driven-coordinator.ts):
  four Harnesses (worlds). World 1 runs A1, A2, A3, A3b, A7 on one instance;
  world 2 runs A4; world 3 runs A5; world 4 runs A6. Every world also checks, over every
  `CommitPublication`, that at most one `p4.coordinator` is non-terminal at any
  `seq` (6a1's invariant).
- Observations come from `harness.subscribeCommits` (`src/types.ts:1083`),
  `harness.getTask`, `harness.waitForTask`, `harness.inspect`,
  `Conversation.entries`, `harness.snapshot`, `harness.snapshotAsOf`, and, after
  quiescence, `MemoryStorage.scanTasks` (`src/storage/memory.ts:547`) read
  directly to count tasks by kind.
- Runs: 3, logs in [`logs/`](logs/). Pass count: 3/3 runs, 7/7 assertions each.

## 3 Assertions

### A1 Host commit creates the coordinator; the step commit is its terminal commit `[E]`

| Expected | Observed (run 1; runs 2 and 3 identical) |
| --- | --- |
| One `p4.coordinator`, conversation-owned, id recorded in `p4.instance` | 1 task, id 9, `owner=undefined`, `conversationId=1`, `background=false`; `instance.coordinator=9` |
| The step delivers the batch | marking `{p:1}`, no undelivered batch |
| Terminal state and marking change share one `seq` | coordinator statuses `2:pending 3:running 4:terminal`; commit `seq=4` holds the marking change, the staging change, the `p4.occurrence` entry, and the terminal record |
| Not held in `completing` | no `completing` status in any publication |

### A2 Two host stages racing `[E]`

| Expected | Observed |
| --- | --- |
| `Promise.all` of two stages with different keys creates one coordinator | stage k2: `saw=terminal created=12`; stage k3: `saw=pending created=null`; coordinators created: 1 |
| Both batches delivered; marking is the sum | step 2 delivered `[k2,k3]`; marking `{p:3,q:3}` |
| No non-terminal coordinator at quiescence | 0 |

Why it holds: both `root.commit` calls queue on the Session line before the
scheduler's pass can reserve the task it observes from the first commit
(`scheduler.ts:375` observes publications; reservation is its own commit,
`seq=7` in the A7 timeline), so the second stage reads the record `pending`.

### A3 Stage racing a running step `[E]`

| Expected | Observed |
| --- | --- |
| While the step waits at a gate before its callback, the record is `running` | `harness.getTask(14)` = `running` (persisted at reservation, `seq=10`) |
| The racing host stage sees `running` and creates nothing | stage k5: `receipt=staged saw=running created=null`; its commit (`seq=11`) changed only `p4.staging` |
| The batch is delivered by that step's callback or by a new coordinator | **path: the gated step's callback** read staging inside the callback and delivered `[k4,k5]` in one commit (`seq=12`) |
| At quiescence: no undelivered batch, no non-terminal coordinator | 0 and 0; marking `{p:13,q:13}` |

This is the 6b2 sentence "a stage that lands while a coordinator is reserved
but has not yet entered its callback sees it `running` and creates nothing; the
callback then reads that batch", observed as written.

### A3b (added) Stage issued while the callback holds the line `[E]`

Not in the assigned list; added because it is the other path of 6a1 and 6a3
("a stage that lands after it finds the coordinator terminal and creates the
next one"). The gate is inside the callback, after its reads.

| Expected | Observed |
| --- | --- |
| A host stage issued while the step callback holds the Session line does not settle until the callback does | stage k7 unsettled after 20 ms with the gate held; settled after release |
| It then sees the coordinator `terminal` and creates the next one | `saw=terminal created=18`; coordinator 16 delivered `[k6]` only (`seq=15`), stage k7 landed at `seq=16`, coordinator 18 delivered `[k7]` (`seq=18`) |
| No batch is left without a coordinator | undelivered 0, live coordinators 0; marking `{p:113,q:113}` |

### A4 Faulted coordinator `[E]`

| Expected | Observed |
| --- | --- |
| A step that throws on a poison batch is terminal `faulted`, not rerun | coordinator 9: `terminal/faulted`, `error.message="poison batch poison-1"`, 1 step invocation, `restarts=0`; `onReport` got `task_faulted` (`scheduler.ts:1901`) |
| The poison batch stays undelivered; no live coordinator | undelivered `[poison-1]`; live 0 |
| Stage with the SAME key creates a fresh coordinator (recorded one is terminal) | `receipt=duplicate saw=terminal created=11`; 11 faulted too |
| Stage with a NEW key creates a fresh coordinator | `receipt=staged saw=terminal created=13`; 13 faulted too (the poison is still first in staging); undelivered `[poison-1,fresh-1]` |
| After the step skips poison (variant), a redelivered key wakes the instance and the batches are delivered | `probe.poison="skip"`; stage `poison-1` again: `receipt=duplicate saw=terminal created=15`; 15 completed with `batches=[fresh-1]`, skipped `poison-1`; marking `{q:7}`; 4 coordinators in total, max 1 live at any `seq` |

The "second script variant" is a flag read by the step at run time, switched in
the same process on the same storage. It stands for a redeploy of fixed code
over the same storage; `MemoryStorage` cannot be reopened by a second process.

### A5 Firing terminal commit `[E]`

| Expected | Observed |
| --- | --- |
| The firing's `run` commit returns terminal completed and, in the same callback, stages its outcome and creates a coordinator when the recorded one is terminal | firing 12: `receipt=staged saw=terminal created=13` |
| Terminal state, staged batch, and the new coordinator share one `seq` | commit `seq=7`: firing 12 `terminal`, coordinator 13 `pending` (`owner=undefined`), `p4.staging` change with key `t1#1`, `p4.instance` change |
| The firing is not held in `completing` | statuses `5:pending 6:running 7:terminal` |
| The new coordinator projects the outcome | coordinator 13 completed; marking `{p:1,q:5}` |

`completing` is only for a task whose own owned work is live
(`src/types.ts:215`); a conversation-owned firing that owns nothing goes
straight to `terminal`.

### A6 Abort, freeze first `[E]`

| Expected | Observed |
| --- | --- |
| A timer firing sleeps on the fake clock | firing 12 `sleeping`, `checkpoint.phase=due`, `until=4600000`, clock 1000000; one foreground timer armed for 3 600 000 ms, never fired |
| Host commits `frozen=true`, then `Conversation.abort()` | `root.abort()` resolved after 0 ms; 3 commits during the abort (mark, abort invocation reserved, terminal) |
| The sleeping firing becomes terminal `aborted` without advancing the clock | `{status:terminal, outcome:{status:aborted}}`; clock still 1000000 |
| The firing's abort invocation `stage(outcome: aborted)` (6d1a) on a frozen instance writes nothing | `receipt=frozen created=null` |
| A host stage after the freeze returns `frozen` and creates nothing | `receipt=frozen saw=none created=null`; 0 publications for that commit (a no-write commit stores nothing, `session.ts:742`); staging holds only `seed` |
| No non-terminal coordinator, no live task afterward | live coordinators 0, `inspect().tasks.length=0`, 1 coordinator in total |

### A7 Annotations as entries `[E]`

| Expected | Observed |
| --- | --- |
| `p4.occurrence` entries readable afterward in `seq` order, interleaved with document changes | `Conversation.entries({order:"ascending"})` (`harness.ts:143`): entries 11, 13, 15, 17, 19, all `p4.occurrence`, `byTaskId` = 9, 12, 14, 16, 18. Publication timeline: `seq=4 entry#11 marking staging coordinator#9:terminal`, `seq=6 staging` (stage k3), `seq=8 entry#13 marking ...`, `seq=11 staging` (stage k5), `seq=12 entry#15 ...`, `seq=15 entry#17 ...`, `seq=18 entry#19 ...` |
| A rewindable marking answers `snapshotAsOf` at an occurrence entry with the marking as of that step | entry 11 -> `{p:1}` steps 1; 13 -> `{p:3,q:3}` steps 2; 15 -> `{p:13,q:13}` steps 3; 17 -> `{p:113,q:13}` steps 4; 19 -> `{p:113,q:113}` steps 5; each equals the sum of the batches the entries list so far |

`snapshotAsOf` resolves the entry's `commitSeq` and reads the document at that
`seq` (`session.ts:461`, `:485`), so an entry and a marking change in one
commit are one point in history. That is the D3 reading (3a3) and open
decision 11f, observed to work with entries rather than a `log` field.

## 4 Findings

- D1 holds on `bdd9f03` as written: every assertion in 6a1, 6a2, 6b2, 6d1, and
  6d1a that this toy can express was observed. Nothing in the design must change.
- The 6b2 liveness test needs `tx.task(id)` inside the commit callback
  (`src/types.ts:915`); it exists, so no harness-level read outside the
  transaction is needed, and the test and the write are atomic.
- The step commit is the coordinator's terminal commit because a returned
  `terminal` state commits with the callback's writes (`TaskRuntime.commit`,
  `src/types.ts:272`) and a conversation-owned coordinator owns nothing, so it
  never holds as `completing`. The same holds for firings (A5).
- A stage sees the coordinator `pending` (created, not reserved), `running`
  (reserved, before its callback), or `terminal` (its commit landed first, A3b);
  a stage cannot observe the record while the callback holds the line, because
  its own commit queues behind. A stage never observed `completing` or
  `waiting`, which the D1 coordinator cannot enter.
- Under a freeze, the firing's abort invocation (6d1a) stages and receives
  `frozen`; the instance-abort rule in 6d1 wins over the firing-level rule, with
  no second rule. The dossier may state this in 6d1a.
- A faulted coordinator does not block the instance: the next stage, duplicate
  or new, creates a fresh one (6b2, 9i). Until the poison is handled, every
  fresh coordinator faults on the same batch; the design accepts this.

## 5 Unsupported cases

- Kill points (6d2 to 6d5) were not run here; ES-064 p2 covered them under the
  p1 shape, and 6d0 says the mechanisms do not depend on the shape. A D1 kill
  test needs SQLite and a child process; out of scope for this probe.
- Claims, selection, pure folds, inhibit arcs, agent arcs, and the `restore`
  abort policy are not in the toy.
- One process, one storage, in memory; no multi-process or power-loss evidence.
- The scripts were run with `--experimental-strip-types` and not type-checked.

## 6 Reproducibility

```sh
cd /tmp/es064-pi-durable-bdd9f03-20261020T212407
mkdir -p es065-probes/logs
cp <this directory>/p4-net.ts <this directory>/p4-stage-driven-coordinator.ts es065-probes/
node --conditions=source --experimental-strip-types es065-probes/p4-stage-driven-coordinator.ts
```

Expected last line: `p4 PASS`. Three runs here: exit 0 each; logs
`logs/p4-run1.log` to `p4-run3.log` (210 lines each) differ only in timestamps.

## 7 Source anchors (`packages/durable`)

| API | Anchor |
| --- | --- |
| `Tx.task(id)` (liveness test inside a commit) | `src/types.ts:915` |
| `Tx.appendEntry(conversationId, draft)` | `src/types.ts:941` |
| `Tx.createTask(task, input, { ownership })` | `src/types.ts:948`; `TaskOptions.ownership` `src/types.ts:377` |
| `Tx.doc(token, conversationId)` | `src/types.ts:971` |
| `TaskRuntime.commit` returning a terminal state | `src/types.ts:272`; `NextTaskState` and the `completing` rule `src/types.ts:215` |
| `TaskRuntime.sleepUntil` | `src/types.ts:330` |
| `defineDoc` rewindable semantics | `src/types.ts:52`; `src/documents.ts:46` |
| `Session.snapshotAsOf` | `src/types.ts:1151`; implementation `src/session/session.ts:461`, reads at the entry's `commitSeq` `:485` |
| `Conversation.commit` (host commit bound to the conversation) | `src/harness/harness.ts:135` |
| `Conversation.entries` | `src/harness/harness.ts:143` |
| `Conversation.abort` -> `abortConversation` | `src/harness/harness.ts:162`; `src/harness/scheduler.ts:602`, mark at `:611` |
| `Harness.resume`, `getTask`, `inspect`, `waitForTask`, `waitForIdle` | `src/harness/harness.ts:277`, `:287`, `:298`, `:329`, `:334` |
| `Session.subscribeCommits`, `CommitPublication` | `src/types.ts:1083`, `:901` |
| `HarnessOptions.now`, `setTimer` | `src/harness/types.ts:631`, `:639`; `hostTimers` `src/timers.ts:51` |
| `MemoryStorage`, `scanTasks` | `src/storage/memory.ts:237`, `:547` |
| A throw faults the task | `src/harness/scheduler.ts:1901` |
| Run-mode commit rejected after an abort mark | `src/harness/scheduler.ts:2341-2342` |
| Live statuses include `completing` | `src/harness/scheduler.ts:67` |
| Scheduler observes commits (new tasks from host commits) | `src/harness/scheduler.ts:375` |
| A no-write commit stores nothing | `src/session/session.ts:742` |
| `EntryRecord.byTaskId` | `src/types.ts:442` |
