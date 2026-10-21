# ES-064 executable probes

Date: 2026-10-21. Three isolated feasibility probes of `@earendil-works/pi-durable`
as a host for a toy token scheduler. They answer three questions from
[ES-064](../index.md) §3 step 3 with executable evidence. They are not Petrus
code, do not change Petrus, and prove nothing about Petrus semantics.

Grades: `[E]` executable here, `[D]` docs or source verified, `[R]` reported
and not verified, `[X]` refuted.

## 1 Versions

| Item | Value |
| --- | --- |
| Upstream repository | `earendil-works/pi`, commit `bdd9f0399d785189eb1920255e0a5a393bb389e3` (2026-10-21 00:14 +0200) |
| Package | `packages/durable`, `@earendil-works/pi-durable` `package.json` version `1.3.0`, `CHANGELOG.md` has an `[Unreleased]` section |
| Reference cache (read-only) | `/Users/henrique/.cache/checkouts/github.com/earendil-works/pi` |
| Scratch copy (writable) | `/tmp/es064-pi-durable-bdd9f03-20261020T212407` (`git archive HEAD` of the cache; `.git` removed) |
| Node | v26.8.2 (package requires `>=22.19.0`) |
| npm | 11.19.1 |
| TypeScript | 7.0.2 (root devDependency) |
| vitest | 4.1.11 |
| Host | macOS 26.6.2, Darwin 25.6.0 arm64 |
| Petrus | commit `011781c357b049accab80e9e3f89b30d5922da56` (not run) |

## 2 Finding: npm `pi-durable@1.3.0` is not the pinned source `[E]`

Both carry version `1.3.0`. Their public task API differs.

| Check | npm tarball `1.3.0` | source at `bdd9f03` |
| --- | --- | --- |
| `dist.shasum` / `time.modified` | `e0d25c2b885d1df15f29fa88f51bf07c36a881d8`, 2026-10-15T19:13:35Z | n/a (21 commits touched `packages/durable` after 2026-10-15) |
| `TaskRuntime.sleepUntil` | absent (`grep -c sleepUntil dist/types.d.ts` = 0) | present (`src/types.ts:330`) |
| `TaskState` status `sleeping` | absent | present (`src/types.ts:627`) |
| `CHANGELOG.md` head | `## [1.3.0] - 2026-10-15` | `## [Unreleased]` with "Breaking Changes: `TaskRuntime.sleep()` is removed ... `sleepUntil`"; SQLite schema version 2 |
| Latest tag reachable | `v1.3.0` | `v1.3.0` (commit is after the tag) |

Evidence: [`shared/evidence/npm-versus-source.txt`](shared/evidence/npm-versus-source.txt).
Consequence: a probe installed from npm cannot exercise durable sleep, and a
SQLite file written by the source cannot be opened by npm `1.3.0`
(`CHANGELOG.md` `[Unreleased]`). All probes below use the source.

## 3 Setup `[E]`

Upstream `AGENTS.md` says: install with `npm ci --ignore-scripts`, do not run
`npm run build` or `npm test` unless asked, run single vitest files with
`node <root>/node_modules/vitest/dist/cli.js --run <file>`, and run examples
with `node --conditions=source --experimental-strip-types`.

```sh
SCRATCH=/tmp/es064-pi-durable-bdd9f03-20261020T212407
mkdir -p "$SCRATCH"
cd /Users/henrique/.cache/checkouts/github.com/earendil-works/pi
git archive HEAD | tar -x -C "$SCRATCH"
cd "$SCRATCH"
npm ci --ignore-scripts --no-audit --no-fund        # 331 packages, exit 0
(cd packages/telemetry && npm run build)             # tsc; needed: its root export has no "source" condition
(cd packages/chord && npm run build)
(cd packages/codemode && npm run build)
(cd packages/ai && ../../node_modules/.bin/tsc -p tsconfig.build.json)   # see caveat
mkdir es064-probes && cp <this directory>/shared/toy-net.ts <this directory>/p*/*.ts es064-probes/
```

Caveat on `packages/ai`: `npm run build:offline` fails because
`src/providers/data/*.json` is git-ignored generated model data
(`check-model-data.ts`: "Model data is missing or stale"). Hydrating it needs
a network fetch of `models.dev`, which this work did not do. Plain `tsc`
emits `dist/` with `TS2307` errors on the missing JSON imports. The probes
call `createModels()` with no provider, which does not load those modules;
`test/examples/12-tasks.ts`, `13-recovery.ts`, and `24-child-tasks.ts` run
to completion on this build. No model is called anywhere.

Durable itself needs no build: its exports carry a `source` condition.

## 4 Probes

| Probe | Question | Result |
| --- | --- | --- |
| [p1-same-process-net](p1-same-process-net/report.md) | Can a committed document be the marking and tasks created in the same commit be the firings? | PASS, 3/3 runs |
| [p2-recovery](p2-recovery/report.md) | What survives a real SIGKILL before and after a recorded step, on SQLite and JSONL? Does a durable sleep resume across a restart? | PASS, 3/3 SQLite, 2/2 JSONL |
| [p3-cancellation](p3-cancellation/report.md) | What does abort do to a running effect, and what happens to a completion that arrives after the abort? | PASS, 4/4 runs |

Shared code: [`shared/toy-net.ts`](shared/toy-net.ts) defines the toy net,
the marking document, the scheduler task, and the transition task. The
scripts import it as `./toy-net.ts` from `<scratch>/es064-probes/`.

Supporting upstream tests, run unchanged on the scratch copy `[E]`:
`harness-sleep`, `harness-tasks-recovery`, `harness-cancellation-barrier`,
`harness-task-graph`: 4 files, 46 tests passed
([`shared/evidence/upstream-tests.txt`](shared/evidence/upstream-tests.txt)).
The full `npm test` was not run (upstream forbids it by default and it
includes workerd tests).

## 5 Toy semantics versus Petrus semantics

The toy in `shared/toy-net.ts` is deliberately small so that every
observation is about Pi Durable, not about the toy.

| Toy | Petrus |
| --- | --- |
| Places hold an integer count; no token identity, colors, FIFO order | Distinct token occurrences, colors, FIFO queues, per-binding enumeration |
| Weight-1 consume arcs only | Consume, read, inhibit arcs with weights, guards, filters, timers |
| Conflict: definition order, one firing per transition per step | Selection policy, recorded as `CandidateSelected` |
| Marking: one `latest` document, plus a `log` string array | One append-only History; marking is derived by replay |
| Firing: consume in one commit, produce in a later projection commit after the task is terminal | `FiringBegun` + `TokensConsumed`, Activity terminal frozen, then separate projection transaction |
| Lost firing: consumed tokens stay consumed, no restoration | No input restoration either; but cancellation is recorded in History and a late exact report can be quarantined |
| Scheduler is a task; the whole net is one task tree | Instance is the authority; Engine composes; Dispatch and Workers are separate |

Nothing here tests Petrus. The probes only show which guarantees Pi Durable
gives a host that chooses this shape.

## 6 Local recovery versus power loss or multi-host

Every "survives" claim below is about a SIGKILLed Node process on one
macOS host with the file system intact. It is not evidence about:

- Power loss or host failure. Upstream `README.md:762` says SQLite runs
  `journal_mode = WAL` with `synchronous = NORMAL` (`chord/src/sqlite/node.ts:237-238`):
  "commits survive process crashes; the newest may be lost on power or host
  failure." JSONL was run with `{ fsync: true }`, which flushes sidecars
  before the main marker (`jsonl/storage.ts:295`, `:510`); no power-loss test
  was run.
- Multi-host or multi-process ownership. `README.md:783`: "One process owns a
  storage at a time; there is no cross-process locking." No probe opened one
  storage from two live processes.
- Clock skew. Sleep deadlines are stored on `HarnessOptions.now`
  (`README.md:162-164`); both probe processes used the same host clock.

## 7 Decision-relevant summary

- `[E]` One `runtime.commit()` stores a marking change and the creation of
  several firing tasks atomically (p1: one `seq` with 2 new `es064.transition`
  records and the marking document change).
- `[E]` A phase reruns from its top after a kill; an external effect done
  before the next commit happens again (p2 `effect`: 2 lines in
  `effects.log`). This is at-least-once, as upstream documents.
- `[E]` A committed terminal outcome is not re-executed after a kill; the
  owner's projection phase reruns from its checkpoint and projects the stored
  outcome (p2 `projection`: 1 effect line, `restarts=1` on the scheduler).
  This is the same shape as Petrus "terminal freeze before projection", at
  the toy level, when the host puts the terminal outcome and the projection
  in different tasks or phases.
- `[E]` A durable sleep survives a kill and resumes at the next checkpoint
  in a new process, timed by that process (p2 `sleep`, SQLite and JSONL).
- `[E]` An abort marks the task durably; a late `runtime.commit()` from the
  aborted run invocation is rejected twice over: by the cancelled invocation
  context and, with a never-cancelled context, by the Session-line abort-mark
  gate (`scheduler.ts:2341-2342`). The abort handler then runs in a fresh
  invocation. The external effect itself is not undone (p3 A).
- `[E]` Aborting an owner skips its remaining phases: a child firing that
  had already completed is never projected (p3 B: `work_b` is
  `terminal/completed` in storage, marking unchanged). Petrus requires an
  accepted terminal to project before a scope closes; a host on Pi Durable
  must implement that rule itself.
- `[X]` "npm `pi-durable@1.3.0` is the pinned source": refuted (§2).
