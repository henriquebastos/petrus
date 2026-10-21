# p2 report: recovery across a real process kill

Date: 2026-10-21. Upstream `earendil-works/pi` commit `bdd9f03`,
`packages/durable` 1.3.0 + Unreleased, source build. Node v26.8.2, macOS
arm64. Versions and setup: [`../README.md`](../README.md) §1 and §3.

## 1 Question

When a Node process that runs the toy net is killed with `SIGKILL`, what does
a second process over the same storage repeat, what does it not repeat, and
does a durable sleep survive? Measured on SQLite and on JSONL.

## 2 Method

Parent `p2-recovery.ts` spawns `p2-child.ts start` with
`ES064_KILL_AT=<point>`. The child creates the net (marking `start=1`,
scheduler task) and calls `harness.resume()`. At the kill point it writes
`marker-<point>` and stalls on a never-resolving promise. The parent sees the
marker, sends `SIGKILL`, and checks `exit.signal === "SIGKILL"`. The parent
then spawns `p2-child.ts resume`, which opens the same storage, reads the
scheduler and transition records before any task code runs, calls
`waitForTask(schedulerId)`, and writes a JSON summary. The parent asserts on
the summary and on `effects.log`, which lives outside the storage.

The stall decision comes from the environment variable, not from task
input, so the resumed task does not stall again.

Storage:

- SQLite: `openNodeSqliteStorage(join(dir, "session.sqlite"))`, WAL,
  `synchronous = NORMAL` (`chord/src/sqlite/node.ts:237-238`).
- JSONL: `openNodeJsonlStorage(join(dir, "session-jsonl"), context, { fsync: true })`.

Commands:

```sh
node --conditions=source --experimental-strip-types es064-probes/p2-recovery.ts sqlite
node --conditions=source --experimental-strip-types es064-probes/p2-recovery.ts jsonl
```

## 3 Scenario `effect`: kill after the external effect, before its commit

| # | Assertion | Expected | Observed (SQLite run 1) | Grade |
| --- | --- | --- | --- | --- |
| 1 | First child exit | `signal: "SIGKILL"` | `{"code":null,"signal":"SIGKILL"}`, 6 ms after the marker | `[E]` |
| 2 | Effects before resume | 1 | 1 | `[E]` |
| 3 | `work_a` record at reopen, before any task code | `pending`, checkpoint `run`, `restarts=1` | `{"status":"pending","checkpoint":{"phase":"run"}}`, `restarts=1` | `[E]` |
| 4 | Scheduler record at reopen | `waiting` on `[10,11]` | `waiting`, `on:[10,11]`, `policy: allSettled`, `restarts` undefined | `[E]` |
| 5 | Effects after resume | 2 | 2: `work_a#2 task=10` at two timestamps | `[E]` |
| 6 | Marking log holds one `fire work_a` line | 1 | 1 (consumption was not repeated) | `[E]` |
| 7 | Final outcome and marking | `completed`, `done=1`, 4 firings, nothing in flight | as expected | `[E]` |
| 8 | `onReport` calls | none | `[]` | `[E]` |

Finding `[E]`: the phase reran from its top and the effect happened again.
Duplicated external effect count: 1. This is what `README.md:160` says: "a
phase reruns from its top after a restart". The task record counted the
restart (`scheduler.ts:393-398`). Consumption was not repeated because it
was committed in the scheduler's `step` commit before the firing ran.

## 4 Scenario `projection`: kill after the recorded step, before projection

Here the "recorded step" is the terminal commit of both forked firing tasks
and the projection is the scheduler's `project` commit.

| # | Assertion | Expected | Observed (SQLite run 1) | Grade |
| --- | --- | --- | --- | --- |
| 1 | First child exit | `SIGKILL` | `SIGKILL`, 13 ms after the marker | `[E]` |
| 2 | Both firings terminal in storage at reopen | yes | yes | `[E]` |
| 3 | Scheduler at reopen | `pending`, checkpoint `project` with `firings:[10,11]`, `restarts=1` | exactly that | `[E]` |
| 4 | Marking at reopen lacks `project work_a` | yes | yes | `[E]` |
| 5 | Effects after resume | 1 | 1 | `[E]` |
| 6 | Projection after resume uses the stored outcomes | `project work_a#2`, `project work_b#3` lines appear | they appear; then `join` fires and the net completes | `[E]` |

Finding `[E]`: a committed terminal outcome is not re-executed. The owner's
phase reruns from its checkpoint and reads the outcomes with `tx.task(id)`.
At the toy level this is the same shape as Petrus "freeze the terminal, then
project in a separate transaction" (`src/petrus/engine/_coordination.py:771-780`,
cited in the preservation inventory). The difference: Pi Durable does not
impose the separation; the host chose it by putting the effect in a child
task and the projection in the owner's next phase.

## 5 Scenario `sleep`: kill while a durable sleep is stored

`work_b` is the `sleep` handler: `runtime.sleepUntil(now + 2500, { phase: "deliver" })`.

| # | Assertion | Expected | Observed (SQLite run 1) | Grade |
| --- | --- | --- | --- | --- |
| 1 | `work_b` record at reopen | `sleeping`, checkpoint `deliver`, `until` about marker + 2500 ms | `{"status":"sleeping","checkpoint":{"phase":"deliver"},"until":1792542758624}` | `[E]` |
| 2 | Resume child opened before `until` | yes | lead 2305 ms | `[E]` |
| 3 | Net finished only after `until` | yes | 29 ms after `until` (JSONL: 78 ms) | `[E]` |
| 4 | Resume ran `deliver`, not `run` | `deliver work_b#3` event, no `run work_b` event | as expected | `[E]` |
| 5 | Effects after resume | 1 | 1 | `[E]` |

Finding `[E]`: the sleep deadline is stored with the checkpoint, and a new
process honours it with its own timer (`README.md:138-164`;
`scheduler.ts:490`, `:1429-1434`). The sleeping task did not count a restart
(it held no invocation). A sleep that is already due at reopen would run at
the first scheduling pass (`harness-sleep.test.ts:188`, `[D]`, upstream test
passed here).

## 6 JSONL

All three scenarios passed on JSONL with `{ fsync: true }` with the same
assertions (`logs/p2-jsonl-run1.log`). Observed differences: none in task
states or counts; the sleep delta was 78 ms instead of 29 ms. The JSONL
backend keeps the whole history in memory (`README.md:763`), which the
probe did not measure.

## 7 Unsupported cases and limits

- Not tested: kill during a commit (between the SQLite write and the WAL
  flush), kill during `Harness.open()`, kill while the abort handler runs
  (upstream `harness-tasks-recovery.test.ts:291-408` covers close-based
  variants, `[D]`, passed here).
- Not tested: the crash-loop guard. `settings.restartLimit` defaults to 5
  (`types.ts:576`, `scheduler.ts:1365-1367`); the probes restart once.
- Not tested: power loss, host failure, two processes on one storage, clock
  skew. See [`../README.md`](../README.md) §6.
- Not tested: memo-based deduplication of the effect
  (`test/examples/13-recovery.ts` shows `runtime.memo()` as the upstream
  idiom; it is intent-before-effect, not exactly-once).
- The `effect` kill point stalls after the effect by design; a kill that
  lands between `appendFileSync` and the marker write is the same case.
- The toy does not record the duplicated effect anywhere durable; Petrus
  would record one Activity with two operational attempts.

## 8 Reproducibility

SQLite: 3 consecutive runs passed (`p2-sqlite-run1..3.log` in the scratch
directory). JSONL: 2 consecutive runs passed. Timing lines (ms after the
marker, sleep delta) vary; task IDs and states did not. Each scenario runs
in about 0.2 s plus the 2.5 s sleep; the whole script takes about 4 s.

## 9 Source anchors

- `packages/durable/src/harness/scheduler.ts:374-417` `open()`: `running`
  to `pending`, restart count, parking.
- `packages/durable/src/harness/scheduler.ts:1429-1434` due-sleep check.
- `packages/durable/src/types.ts:325-330` `sleepUntil`; `:620-628`
  `sleeping` state.
- `packages/durable/src/storage/sqlite/migrations.ts:115` schema version 2
  (`sleepingStatus`).
- `packages/chord/src/sqlite/node.ts:237-238` WAL and `synchronous = NORMAL`.
- `packages/durable/src/storage/jsonl/storage.ts:77-80`, `:295`, `:510`
  `fsync` option.
- `packages/durable/README.md:138-164` "Sleeping and Waking Up";
  `:212-220` "Failures and Recovery"; `:760-783` "Storage".
