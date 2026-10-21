# p3-cancellation

Abort and a stale completion against the public API, in one process on
SQLite. `work_a` performs its external effect, then waits 800 ms for an
"external call" that ignores `runtime.signal`, then tries to commit its
completed result.

| Scenario | Call during the external call | Shows |
| --- | --- | --- |
| A | `harness.abortTask(workAId)` | the stale completion is rejected twice over; the abort handler decides the outcome; the effect stays done |
| B | `harness.abortTask(schedulerId)` | bottom-up cascade; the owner's remaining phases do not run; a completed child is never projected |
| C | `root.abort(context)` | conversation abort reaches the conversation-owned scheduler tree |
| D | `harness.abortTask(id)` on a terminal task | returns `terminal`; the outcome does not change |

Files:

- `p3-cancellation.ts`: the probe (copy of `<scratch>/es064-probes/p3-cancellation.ts`).
- `../shared/toy-net.ts`: shared net and tasks (imported as `./toy-net.ts`).
  The stale-completion code path is in the `effect` branch of the
  `es064.transition` `run` phase.
- `logs/p3-run1.log`: full output of one passing run.
- `report.md`: findings.

Run (after the setup in [`../README.md`](../README.md) §3):

```sh
cd /tmp/es064-pi-durable-bdd9f03-20261020T212407
node --conditions=source --experimental-strip-types es064-probes/p3-cancellation.ts
```

Exit code 0 and `p3 PASS` mean every assertion in all four scenarios held.
Each scenario uses a fresh `mkdtemp` directory, removed at the end.
