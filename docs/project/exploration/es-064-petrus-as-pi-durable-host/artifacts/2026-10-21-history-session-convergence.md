# History and Durable session convergence

**Sources inspected.** Pi Durable checkout: `/Users/henrique/.cache/checkouts/github.com/earendil-works/pi`, commit `bdd9f0399d785189eb1920255e0a5a393bb389e3`, clean `main` at that commit. Petrus checkout: `/Users/henrique/me/open-source/petrus`, commit `011781c357b049accab80e9e3f89b30d5922da56`; working tree has unrelated changes, including untracked ES-064 content. Petrus source claims below refer to committed content. No tests were run. Tags: **[E]** executed; **[D]** source/docs verified; **[R]** inference; **[X]** refuted. “Executed” here describes research commands, not product tests.

## Answer

**[R] Yes, one process could host both over one storage layer, but the current models do not already form one replay log.** Durable entries can carry Petrus event payloads and a rewindable document can hold derived marking snapshots. That mapping alone does not preserve Petrus’s canonical History ordering, event identity, atomic batches, or byte-stable traces. The reverse direction—putting transcript entries into Petrus History—is also possible only with a new Petrus record contract and replay rules for transcript data.

## 1. Petrus events in Durable

- **[D]** `EntryRecord` has application-defined `kind`, optional JSON `data`, optional model messages, assigned ID and conversation ID, and optional head/edit/task attribution. This is a flexible envelope for event payloads, but it does not define Petrus event kinds or semantics. Pi `src/types.ts:428-449`.
- **[D]** A Durable document can be session-scoped or conversation-scoped. Only a conversation-scoped document can declare `history: "rewindable"` and fork `asOf`; session documents have no history/fork setting. Pi `src/types.ts:706-743`.
- **[D]** Petrus’s portable Net document makes each timeline entry’s marking complete; navigation selects that stored marking directly. In observed documents, metadata may retain a canonical History record, but metadata is not a second state authority. Petrus `spec/net-document-v1.md:181-204`.
- **[R]** Thus, a practical mapping is event entries in a Durable conversation (or a dedicated session-scoped stream), plus a rewindable conversation document containing marking snapshots. That is a derived view, not an equivalent of Petrus History replay. A single conversation also partitions ownership; session-scoped state is not rewindable under this document contract.
- **[D]** Petrus observation History pages expose dense zero-based positions, canonical schema-5 records, and a frontier; a cursor within an append batch is not an externally observable atomic runtime state. Petrus `spec/observation-protocol-v1.md:50-65`.
- **[R]** Durable entry IDs are Session-global IDs, and `byTaskId` can attribute task-produced entries. They do not, by themselves, encode Petrus’s History position, batch boundary, or occurrence identity. Re-encoding event JSON may preserve semantic fields while losing canonical bytes and byte-stable traces. An adapter would need explicit position, stable IDs, batch membership, canonical encoding, and transactional append behavior.

## 2. Transcript entries in Petrus History

- **[D]** Petrus History is the semantic source of truth for replay; DST’s checkers validate dense, causally legal records, record prerequisites, unique terminal families, and monotone occurrence/time/watermark facts. Petrus `docs/process/deterministic-simulation-testing.md:434-442`.
- **[D]** Petrus observation folds History record projections without invoking handlers or obsolete code. Petrus `spec/observation-protocol-v1.md:61-65`.
- **[R]** Transcript data could join that log if Petrus defines a new canonical record family and specifies its ordering, identity, encoding, replay behavior, and compatibility. Existing History replay cannot be assumed to rebuild model context: its current record projection contract covers runtime facts, and no transcript record contract was found in the inspected specs.
- **[R]** Even with transcript records added, one replay would rebuild marking and context only if deterministic reducers for both are specified and the log stores all required context facts. Provider calls and model behavior must remain external effects, not replayed side effects. This is a proposed integration, not shipped behavior.

## 3. Durable ordering and deletion

- **[D]** Durable `Seq` is strictly increasing per atomic storage commit; gaps are allowed. Pi `src/types.ts:34-37`.
- **[D]** Storage exposes one atomic `commit(writes)` returning a sequence. The API also exposes entry lookup with its commit sequence. Pi `src/types.ts:1180-1183,1202-1203`.
- **[R]** This gives a total order of commits within one storage, including batches containing entries, tasks, submissions, and document changes. It does not imply an event-level total order among records in one batch; they share a commit sequence. Durable records remain separate typed tables, not one canonical append log.
- **[D]** Session commit callbacks serialize on the Session mutation line through storage settlement and baseline adoption. Pi `packages/durable/docs/spec.md:1697-1701`.
- **[D]** Durable’s JSONL `main.jsonl` is explicitly not compacted in the initial implementation. Sidecars can be reclaimed after an authorizing base/retirement; SQLite replaces live task rows, and document retention rules reclaim latest-only records while preserving rewindable records. Pi `packages/durable/docs/spec.md:5381-5387,5391-5398,5417-5429,5453-5458`.
- **[R]** “Append-only” therefore needs qualification: JSONL’s main commit journal is not compacted, but storage records are not all append-only, and sidecar reclamation occurs. Conversation rewind/head movement changes visible context; it need not delete entries. Compaction places a summary/head and changes model context rather than proving the underlying history is erased.

## 4. DST versus Durable host/runtime support

- **[D]** Petrus DST controls schedule, collaborator outcomes and fault placement, uses independent checkers over observable production facts, and treats configured HistoryStore as durable truth. Petrus `docs/process/deterministic-simulation-testing.md:103-114`.
- **[D]** The checkers compare fresh reload against the durable frontier, validate History, enforce terminal-before-projection, delivery identity, lifecycle fences, and commit authority. Petrus `docs/process/deterministic-simulation-testing.md:429-443`.
- **[D]** The DST design controls logical time through an injected simulated clock and runs bounded explicit drive steps; it also discards live objects and rebuilds after simulated process crash. Petrus `docs/process/deterministic-simulation-testing.md:363-372`.
- **[D]** Pi Durable defines host callbacks, including a timer callback, and Memory storage copies retained writes and read results. These establish host scheduling hooks and in-memory storage semantics, not Petrus’s controlled schedule, injected History/Dispatch faults, independent semantic checkers, or process-kill/reload runner. Pi `src/types.ts:196-203`; `packages/durable/docs/spec.md:5381-5387`.
- **[R]** Durable callbacks and Memory storage could be components in a DST harness, but DST would still need explicit clock/schedule control, fault seams, independent replay checkers, and a runner that kills and reconstructs the process. The cited Durable host callback contract does not establish those facilities.

## 5. Model conflicts

- **[D]** Durable entries and tasks are conversation-owned: entries carry `conversationId`; task records carry `conversationId` and optionally an owning task. Pi `src/types.ts:428-443,646-660`.
- **[D]** Petrus coordinator applies actions against one writer-owned Instance; events resolve occurrence IDs against that Instance. Petrus `src/petrus/engine/_coordination.py:740-749`.
- **[R]** Durable’s conversation is a natural unit for transcript ownership and task attribution. Petrus’s Instance is the authority for net marking and firing lifecycle. Treating either as the other’s owner would need an explicit mapping, particularly when tasks or conversations span multiple firings or nets.
- **[D]** Durable models nested task ownership and task states; Petrus records firings and occurrences in History. Pi `src/types.ts:646-704`; Petrus `docs/process/deterministic-simulation-testing.md:434-441`.
- **[R]** A task tree is not equivalent to a firing sequence: task creation, waiting, abort, and child ownership need separate semantics from firing begin, activity dispatch, terminal freeze, projection, and replay.
- **[D]** Petrus commits a frozen activity result before deterministic projection; source acceptance likewise commits before projection. Petrus `src/petrus/engine/_coordination.py:771-779,792-801`.
- **[R]** Abort behavior also needs an explicit bridge: Durable records abort marks and task lifecycle; Petrus lifecycle fences and close/reset semantics govern whether late work may affect the marking. Mapping abort directly to a firing terminal could violate Petrus’s close-before-projection rule.

## Evidence limits

**[D]** Petrus’s net document supports observed timeline entries with complete marking and supporting History metadata; Durable supports typed storage records and rewindable conversation documents. Neither inspected contract specifies a shared canonical log or a tested cross-system adapter. The requested artifact path was not written because this session had no write-capable tool.