# Pi Durable host seams

Repository: `/Users/henrique/.cache/checkouts/github.com/earendil-works/pi`, commit `bdd9f0399d785189eb1920255e0a5a393bb389e3` (`main`); explicit local checkout, not refreshed; clean working tree. Evidence below is source/docs at that commit. Petrus was not needed for this mapping. Tags: [D] source or normative specification verified; [R] inference. No runtime tests were executed [E].

## Storage

- [D] **Pluggable as shipped.** `Storage` is the backend seam. Implement atomic `commit`, global ID minting, conversation/entry/task/submission/document exact reads and paginated scans, `findLatestHeadMarker`, and `close`, with exact ordering/ancestry/history behavior. Contract includes detached values; commit-visible read-after-write; strictly increasing sequence (gaps allowed); global IDs remain above all stored/minted IDs across reopen. See `packages/durable/src/types.ts:1179-1215`, `packages/durable/docs/spec.md:5152-5181,5213-5232` (commit `bdd9f039...`).
- [D] `createStorageConformance()` supplies runner-independent cases; provider must call and await callback exactly once per case. Suite is semantic coverage, including paging, documents, errors, and close; it does not itself certify a backend until run. `packages/durable/src/testing/storage-conformance.ts:90-95`; provider contract `packages/durable/src/testing/types.ts:13-18`.
- [D] Memory is a first-class exported backend, not test-only: `MemoryStorage` implements Storage and suite explicitly covers memory, SQLite, JSONL. `packages/durable/src/storage/memory.ts:232-237`; `packages/durable/src/index.ts:127-128`; spec `packages/durable/docs/spec.md:5280`.
- Seam status: a host can provide a conforming storage without upstream changes [D].

## Session and Harness

- [D] Session is usable alone: `createSession(storage, {now, documentRetentionMs, setTimer})` returns the Session kernel; transactions, entries, documents, and tasks are Session facilities. `packages/durable/src/session/session.ts:76-88`; `packages/durable/src/session/session.ts:121-137`.
- [D] Harness layers conversation handles, registry, task graph, submissions, and `TaskScheduler` over `SessionImpl` (`packages/durable/src/harness/harness.ts:191-206`). Therefore Session task records/transactions can be used without executing tasks. **To execute/resume any task, use Harness scheduler** [D]; custom task execution is registered in Harness, not a standalone Session runner (`packages/durable/src/tasks.ts:1-8`; scheduler declaration `packages/durable/src/harness/scheduler.ts:232-258`).
- Status: Session kernel is pluggable as shipped; replacing scheduler while preserving task execution needs upstream change [R].

## Host callbacks and clock

- [D] `HostCallback` names `now`, `settings`, `registry`, `env`, `models`, `setTimer`, `onWake` (`packages/durable/src/types.ts:146`). Harness options carry these host-provided dependencies; Scheduler receives registry/models/env/now/onWake/timers (`packages/durable/src/harness/harness.ts:201-224`).
- [D] Fake clock is supported through `now`; fake timers through `setTimer` (Session and Harness both accept it). `createSession` exposes both (`packages/durable/src/session/session.ts:76-88`); Harness passes callback to Session timers and scheduler timers (`packages/durable/src/harness/harness.ts:206,223-224`). `onWake` is host wake integration, not a clock. Fake inputs make time/timer behavior controllable [R]; external provider/model/environment effects still require controlled host implementations for full deterministic runs.
- Status: callbacks pluggable; no upstream change required [D].

## Tasks, extensions, hooks

- [D] `defineTask` types an executable TaskDefinition; extension installs tasks. Registry permanently includes GenerationTask, ToolTask, CompactionTask and rejects colliding names (`packages/durable/src/tasks.ts:1-8`; `packages/durable/src/harness/registry.ts:8-30`).
- [D] Custom kinds are executable by scheduler and can use generic task runtime/transactions and task-specific hooks. `hook(task, handlers)` binds handlers to task name (`packages/durable/src/harness/define.ts:35-38`). Extensions also register tools/sections/wrappers. GenerationTask and ToolTask contain Pi-specific agent/model/tool pipeline behavior; generic custom task does not thereby gain those semantics (`packages/durable/src/harness/generation.ts:122-124`; `packages/durable/src/harness/tool.ts:125-130`). Built-ins cannot be replaced because collisions are rejected. Status: extend via custom task/extension; replacing built-in behavior requires upstream change [D].

## Documents

- [D] Addresses consist of kind, scope, optional family key; singleton means absent key. `findDocument` resolves logical address, `document(id, at)` addresses an incarnation. Families enumerate by scope; lifetime differs by scope/history. Spec `packages/durable/docs/spec.md:5130-5148,5251-5265`.
- [D] `latest` retains current value, with reclamation allowed; `rewindable` conversation documents reconstruct at historical sequence within half-open lifetime. Historical reconstruction selects base and replays Chord deltas; return includes materialized value and replay count. This is document-content replay, not replay of entries [R]. Spec `packages/durable/docs/spec.md:5263-5270`.
- Status: built-in document semantics pluggable through Session API; alternate history semantics need upstream change [R].

## Scheduler size and ownership

- [D] `scheduler.ts` is 2,507 lines. Generic core includes task admission/reservation, durable state transitions, blocked/sleeping/wake handling, ownership/abort propagation, checkpoint/runtime commits, completion/fault/orphan handling, recovery and task lifecycle. Agent-specific prompt/model/tool pipeline is in `generation.ts` and `tool.ts`, outside scheduler (`packages/durable/src/harness/scheduler.ts:232-258`; `packages/durable/src/harness/generation.ts:122-124`; `packages/durable/src/harness/tool.ts:125-130`).
- [R] Generic scheduling core is most of scheduler.ts, approximately 2,000–2,300 lines; no clean line boundary separates shared machinery from Pi task outcome/telemetry integration. A narrower estimate would imply an unsupported exact extraction boundary.
- [D] The “one process owns a storage” rule is specification/operational guidance, not a cross-process lock enforced by Storage. Session serializes commits on its mutation line and storage atomically applies each batch; spec says Session owns mutation line and backends must not add a second caller-facing commit mutex (`packages/durable/docs/spec.md:5232-5241`). There is no evidence here of process-ownership enforcement [R]. Enforcing exclusive process ownership is host/backend responsibility [R].
