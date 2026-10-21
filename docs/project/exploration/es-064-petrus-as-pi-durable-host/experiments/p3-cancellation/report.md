# p3 report: abort and stale completion

Date: 2026-10-21. Upstream `earendil-works/pi` commit `bdd9f03`,
`packages/durable` 1.3.0 + Unreleased, source build. Node v26.8.2, macOS
arm64. Versions and setup: [`../README.md`](../README.md) §1 and §3.

## 1 Question

When a host aborts a firing task, an owner task, or the conversation while
an external call is in flight, what does Pi Durable do with the running
code, with the completion that arrives after the abort, and with the
marking?

## 2 Method

The toy net from p1 runs on SQLite with `probe.effectLatencyMs = 800`: the
`work_a` `run` phase appends its line to `effects.log`, waits 800 ms with a
plain `setTimeout` that ignores `runtime.signal`, logs `signal.aborted`, and
then calls `runtime.commit()` with its completed result. If that commit
rejects, it tries the same commit once more with `BACKGROUND_CONTEXT`, a
context that never cancels, to reach the Session-line gate rather than the
cancelled invocation context. The probe polls `harness.inspect()` until
`work_a` is `running` and its effect line exists, then issues the abort.

Command:

```sh
node --conditions=source --experimental-strip-types es064-probes/p3-cancellation.ts
```

## 3 Scenario A: `abortTask(work_a)` during its external call

| # | Assertion | Expected | Observed | Grade |
| --- | --- | --- | --- | --- |
| 1 | `abortTask` return value | `marked` | `marked` | `[E]` |
| 2 | `abortTask` joins the active run invocation | resolves only after the 800 ms call | 802 ms | `[E]` |
| 3 | `runtime.signal.aborted` when the call answers | `true` | `true` | `[E]` |
| 4 | Late `runtime.commit(completed)` with the phase context | rejected | rejected: `This operation was aborted` (`AbortError` from the cancelled invocation context) | `[E]` |
| 5 | Same commit with `BACKGROUND_CONTEXT` | rejected | rejected: `Task 10 has a durable abort mark` (`scheduler.ts:2341-2342`) | `[E]` |
| 6 | Any stale completion committed | no | no | `[E]` |
| 7 | Abort handler order | after the run invocation ended | `abort handler for work_a#2` after both rejections | `[E]` |
| 8 | `work_a` outcome | `aborted` | `aborted` (not `faulted`, although the phase threw after the abort mark) | `[E]` |
| 9 | Projection of the lost firing | `lost work_a#2 outcome=aborted`, no token in `a_done` | as expected | `[E]` |
| 10 | Consumed token in `a` | not restored (toy policy) | `a=0` | `[E]` |
| 11 | Scheduler | completes quiescent with `b_done=1`, `done` absent | `{"start":0,"a":0,"b":0,"b_done":1}`, `firings=3` | `[E]` |
| 12 | External effect | 1 line, not undone | 1 | `[E]` |

Finding `[E]`: a stale completion cannot reach storage. Two independent
gates reject it: the invocation's context is cancelled when the abort mark
commits (`scheduler.ts:653` signals the run), and the Session-line commit
rereads the record and refuses a run-mode commit that carries an abort mark.
The abort handler, not the late result, decides the outcome. What the
runtime does not do: undo the external effect, or record that the effect
happened. Only the host's `effects.log` knows.

## 4 Scenario B: `abortTask(scheduler)` during `work_a`'s external call

| # | Assertion | Expected | Observed | Grade |
| --- | --- | --- | --- | --- |
| 1 | Return value | `marked` | `marked` | `[E]` |
| 2 | Owned `work_a` | aborted by the cascade | `terminal`, outcome `aborted` | `[E]` |
| 3 | `work_a`'s late completion | rejected at the durable gate | rejected | `[E]` |
| 4 | Abort order | child abort handler before owner abort handler | `abort handler for work_a#2` then `scheduler abort handler task=8` | `[E]` |
| 5 | Scheduler outcome | `aborted` | `aborted` | `[E]` |
| 6 | Scheduler `project` phase after the mark | does not run | no `project work_*` or `lost work_*` line | `[E]` |
| 7 | `work_b`, which completed before the abort | `terminal/completed` in storage, never projected | `11:work_b:terminal/completed`, marking log ends at `fire work_b#3`, then `scheduler aborted; inFlight={10:work_a, 11:work_b}` | `[E]` |
| 8 | External effect | 1, not undone | 1 | `[E]` |

Finding `[E]`: abort runs bottom-up, as `README.md` "Child Tasks" says, and
an abort-marked owner runs no further phase (`scheduler.ts:1817-1818`). The
consequence for a net host: a child firing whose terminal outcome is already
committed is never projected onto the marking if the owner is aborted
first. Petrus requires an accepted terminal to project before a scope
closes (`spec/event-history.md`, preservation inventory §2). On Pi Durable
this rule is the host's job, for example in the owner's abort handler, which
in this toy only records `inFlight`.

## 5 Scenario C: `root.abort()` during `work_a`'s external call

| # | Assertion | Expected | Observed | Grade |
| --- | --- | --- | --- | --- |
| 1 | `root.abort()` resolves once the scope is idle | scheduler `terminal/aborted` | yes, after 810 ms | `[E]` |
| 2 | Live tasks after | none | `inspect().tasks.length === 0` | `[E]` |
| 3 | Cascade order | child before owner | held | `[E]` |
| 4 | External effect | 1 | 1 | `[E]` |

Finding `[E]`: a conversation-owned task tree is "current work" of the
conversation; `Conversation.abort()` reaches it without a model run. Tasks
created with `background: true` would be excluded (`README.md` "Abort and
Subagents", `[D]`, not tested).

## 6 Scenario D: `abortTask()` on a terminal task

`abortTask` returned `terminal` and the completed outcome stayed `[E]`
(`scheduler.ts:548-549`).

## 7 Unsupported cases and limits

- Not tested: a late completion that arrives after a process restart, with
  the abort mark committed in the first process (upstream
  `harness-tasks-recovery.test.ts:291-353` covers crash-at-each-abort-stage
  with close and reopen, `[D]`, passed here).
- Not tested: `abortOwned()` from inside a task, `failFast` join policy
  (p1 and p2 use `allSettled`), `abandonOnRestart`, `background: true`.
- Not tested: a phase that keeps running after `signal.aborted` and never
  returns. `README.md` "Errors" (line 812 onward) says `closed` waits for such code.
- The toy's "stale completion" is in-process. An external system that
  completes after the abort and reports through another channel is outside
  this probe; Petrus LocalDispatch can quarantine such a late exact report,
  Pi Durable has no inbox for task results.
- No compensation: the toy abort handler does not undo the effect, and the
  runtime offers no hook that would know whether the effect happened.
- The scheduler in scenario A is not aborted by a lost firing. That is a
  toy policy, not a runtime behavior.

## 8 Reproducibility

Four consecutive runs passed (`p3-run1..4.log` in the scratch directory;
`logs/p3-run1.log` here is run 4, the first with assertion B7). Timing
lines (802, 805, 810 ms) vary by a few milliseconds; task IDs, outcomes, and
event order did not. Each run takes about 3.6 s.

## 9 Source anchors

- `packages/durable/src/harness/scheduler.ts:545-571` `abort()`: mark
  commit, orphan rule, join of the run invocation.
- `packages/durable/src/harness/scheduler.ts:597-620` `abortConversation()`.
- `packages/durable/src/harness/scheduler.ts:1817-1818` abort mark ends a
  run invocation; fresh abort invocation.
- `packages/durable/src/harness/scheduler.ts:2327-2348` `#gated()`:
  Session-line commit gate, `has a durable abort mark`.
- `packages/durable/src/session/session.ts:944-946` `cancellationError`
  (`The operation was aborted`).
- `packages/durable/src/types.ts:248-253` `TaskRuntime.signal`; `:345-346`
  `TaskDefinition.abort`.
- `packages/durable/README.md` "Abort and Subagents", "Child Tasks"
  (Aborting: "abort runs bottom-up").
