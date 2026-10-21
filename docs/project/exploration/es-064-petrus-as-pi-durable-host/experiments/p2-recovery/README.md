# p2-recovery

Real child-process SIGKILL at three points of the toy net from p1, then
resume from SQLite or JSONL storage in a second process.

| Kill point (`ES064_KILL_AT`) | Where the child stalls | What it shows |
| --- | --- | --- |
| `effect` | after `work_a` appended to `effects.log`, before its terminal commit | the duplicated external effect, counted |
| `projection` | after `work_a` and `work_b` committed terminal, before the scheduler's projection commit | a recorded step is not re-executed; projection resumes from storage |
| `sleep` | after `work_b` committed a durable `sleepUntil(now + 2500 ms)`, before it is due | a sleep resumes at its checkpoint in a new process |

Files:

- `p2-recovery.ts`: the parent. Spawns the child, waits for its kill marker,
  sends `SIGKILL`, counts effects, spawns a `resume` child, asserts.
- `p2-child.ts`: the child. `start` mode creates the net and stalls at the
  kill point; `resume` mode opens the same storage, records task states
  before any task code runs, waits for the scheduler, and writes
  `resume-summary.json`.
- `../shared/toy-net.ts`: shared net and tasks (imported as `./toy-net.ts`).
- `logs/p2-sqlite-run1.log`, `logs/p2-jsonl-run1.log`: full output of one
  passing run per storage.
- `report.md`: findings.

Run (after the setup in [`../README.md`](../README.md) §3):

```sh
cd /tmp/es064-pi-durable-bdd9f03-20261020T212407
node --conditions=source --experimental-strip-types es064-probes/p2-recovery.ts sqlite
node --conditions=source --experimental-strip-types es064-probes/p2-recovery.ts jsonl
```

Exit code 0 and `p2 PASS (<storage>)` mean every assertion in all three
scenarios held. Each scenario uses a fresh `mkdtemp` directory, removed at
the end. The `start` child keeps a `setInterval` so that the event loop stays
alive until the parent kills it.
