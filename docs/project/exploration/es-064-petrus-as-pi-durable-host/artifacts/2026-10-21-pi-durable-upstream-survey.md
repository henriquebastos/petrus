# Pi Durable upstream investigation

## Executive findings

The target is unambiguously **@earendil-works/pi-durable**, not “Py Durable”: repository https://github.com/earendil-works/pi, package at `packages/durable`. The current refreshed upstream `main` inspected is **bdd9f0399d785189eb1920255e0a5a393bb389e3**; cache `/Users/henrique/.cache/checkouts/github.com/earendil-works/pi`, existing checkout fetched and fast-forwarded, clean working tree. Package version **1.3.0**, MIT, Node >=22.19.0; package metadata lists Chord/Pi AI/Codemode/Telemetry peer suite pinned at 1.3.0 (`packages/durable/package.json`). Official package docs: https://github.com/earendil-works/pi/tree/main/packages/durable .

This is a durable agent/conversation/task runtime, not a general-purpose workflow engine with user-defined deterministic workflow scripts. Task phases are restartable callbacks with explicit checkpoint/commit boundaries; model and tool work are durable tasks. A Petri-net can own its marking in its own committed document and schedule transitions as tasks, but the runtime does not supply Petri-net semantics; avoid making an ordinary phase-local variable the marking authority. Its atomic transaction API can commit marking changes and task creation together.

## Runtime model and recovery

Harness is storage plus a single atomic commit line; entries/documents/tasks commit atomically, and no change is exposed before persistence. Conversations are transcript records, documents typed JSON, tasks durable state machines saving checkpoints at steps. Generation owns tool tasks; task commits are state-machine transitions (`README.md:90-111`). `Harness.open(storage, {models, registry}, context)`, `root()`, `resume()` resumes unfinished work (`README.md:113-136`). `requestId` deduplicates submission creation, not arbitrary outside effects.

A phase is not replayed from an instruction journal: on restart it starts at the top from its committed checkpoint. Sleep must end a phase; subsequent code belongs in another phase (`README.md:138-162`). Thus work performed before the next commit can run again after crash. External effects have ambiguity windows: effect succeeds but process dies before result/commit => repeated effect unless idempotent/deduplicated externally. Tool `replay: "safe"` explicitly opts into retry; sample subagent tool uses this and transactionally reuses child/submission (`README.md:634-674`). No exactly-once guarantee for arbitrary effects is claimed.

Task child ownership supports waiting, allSettled/failFast fanout, abort propagation bottom-up, and completion waits for owned work (`README.md:681-706`). Sleeping deadlines persist; host can supply clock/timer. Cloudflare DO example uses SQLite binding + alarm/onWake; arms before work, wakes `resume()` (`README.md:162-210`). Crashes count against restartLimit (default five); tasks park for operator retry, report faults (`README.md:212-220`).

Cancellation: `root.abort()` withdraws queued inputs and aborts current work, waits idle; ownership controls child cancellation, background tasks survive unless explicitly included (`README.md:634-679`). No dedicated general human-wait primitive identified in examined docs; task waiting on another task and persisted sleep are implemented. Signals/inbox concepts include durable queued submissions (`README.md:96-99`), but verify API details before assuming arbitrary signal semantics.

## Storage, embedding, determinism

Public storage adapters include memory, JSONL, SQLite Node and Cloudflare exports (`package.json` exports). SQLite/JSONL enable restart persistence; memory does not. DO example demonstrates single-host ownership. The docs do not establish safe multi-process concurrent ownership/leader election: require one owner/host per storage unless separately validated; shared storage is not evidence of distributed scheduling.

Agent configuration persists model, thinking, extensions/tools/instructions/cwd by name and resolves against process registry (`README.md:100-102`). Provider session UUID persists and passes to pi-ai; forks get new identity (`README.md:125`). Extensions/hooks/tools are process-installed (`README.md:222-224`); embedding reuses Pi AI/model API and agent behavior, but not coding-agent CLI session/context/extensions automatically. No evidence that Pi coding-agent interactive session is itself the durable substrate.

Determinism is application responsibility: callback code/version and external world are not captured as replayable deterministic history. Task definitions have names/versions and registry changes; missing/unmigratable tasks block, restart limit parks (`README.md:212-220`). Sleeping uses common clock across processes (`README.md:160-164`). This is checkpoint recovery, not arbitrary code-version replay.

## Petri-net implication

A Petri marking can remain authoritative as a durable document updated in `conversation.commit`/task `runtime.commit`, atomically with transition task creation. The task graph is a dependency/ownership graph, not a Petri net. The runtime scheduler schedules tasks sequentially per phase but supports concurrent child tasks. Therefore use it as persistence/lifecycle substrate while implementing transition enablement/firing against committed marking; do not represent marking only in sequential local script state. Evidence: atomic commit and docs (`README.md:92-97`), child fanout (`README.md:681-704`).

## Maturity and probes

Package has broad APIs and examples, testing/conformance utilities and worker tests; package test command is `vitest --run && ... && npm run test:workers` (`package.json`). This is active monorepo code, but no test suite was run here. Maintenance direction includes migration of agent harness APIs into Durable (agent changelog says durable sessions now belong here); assess API churn/version history before adoption.

Cheap probes for a worker (repo root, Node >=22.19, dependencies installed):
1. `cd packages/durable && npm test` — runtime, retention, worker test layers; no live LLM required only if tests are hermetic (inspect test config first).
2. `rg -n 'replay|requestId|crash|restart|sleepUntil' packages/durable/test` — select existing recovery/idempotency tests.
3. `rg -n 'createTask|waiting|failFast|allSettled|abortTask' packages/durable/test` — fanout/cancellation coverage.
4. `rg -n 'openNodeSqliteStorage|JSONL|concurrent|lock' packages/durable/test packages/durable/src/storage` — storage ownership/concurrency evidence.
5. Build-only `cd packages/durable && npm run build` — types/API consistency; does not validate runtime guarantees.

Scope note: source identity verified from package repository metadata and root README (root `README.md:81`); no GitHub issue/PR history or full coding-agent integration internals were investigated. Claims above distinguish documented contract from inferred effect windows; tests not run.
