# Code Context

## Scope, evidence, and conclusion

Read-only inventory of Petrus at HEAD `011781c357b049accab80e9e3f89b30d5922da56`, for comparison with a possible TypeScript durable Pi coding-agent runtime. No implementation or migration choice is made here. All claims below are **[D], source/docs verified**, unless explicitly labeled inference. No tests, provider calls, installs, builds, or runtime operations were executed. Existing test sources establish what is tested, not that this checkout currently passes. Historical executable results remain historical.

`git status --short` showed only the pre-existing user edit in `docs/project/exploration/es-063-minimal-computation-calculus-over-petri-nets/experiments/s0-the-machine/harness.py` (3 added/3 removed lines); it was not edited or used as evidence of HEAD behavior. There were no staged files. The requested external report is the only file written by this investigation.

**Bottom line:** Petrus is not principally a Python wrapper around Pi. Its distinctive asset is a replayable, inspectable Petri-net process authority with explicit effect boundaries, plus substantial qualification/security machinery around agent execution. A TypeScript rewrite can preserve its language-neutral artifacts and remove Python↔Node bridging, but Pi sessions alone do not establish replacement of canonical History, lifecycle fencing, stable Activity intent, recovery, territorial custody, or deterministic simulation. Conversely, retaining every experimental provider/placement combination is not required merely to preserve the core semantics. Scope reduction and language substitution are separate decisions.

## Files Retrieved

Focused source and normative anchors (ranges include declaration and implementation portions inspected; this is a verification map, not a claim of exhaustive review of every line):

1. `docs/project/briefing.md` (1–53), `docs/runtime-guide.md` (61–98, 100–173, 188–201): current support boundary and application ownership.
2. `docs/product/principles.md` (1–end): net-owned authority, uncompacted History, capture before interpretation, zero-agent operation, explicit host ownership.
3. `spec/event-history.md` (26–197): one History, outbox/result freeze, scope ordering and schema 5.
4. `spec/handler-contract.md` (106–178): business handlers, Activity bridge, typed binding limits, purity.
5. `spec/net-definition-v3.md` (23–173): canonical flat net, interoperability, deferred semantics.
6. `spec/net-document-v1.md` (25–79, 152–250): definition/layout/timeline, provenance, identity and serialization.
7. `spec/observation-protocol-v1.md` (19–98), `spec/simulation-http-v1.md` (1–82): Arx-facing read-only observation and bounded simulation transports.
8. `spec/traces/README.md` (26–65), `tests/petrus/impetus/petrinet/test_golden_replay.py` (13–end): golden conformance corpus and manifest-driven replay.
9. `src/petrus/impetus/instance/__init__.py` (818–850, 1342–1423): Instance authority and pre-append Activity preparation; completion and source doors at 1716 and 2193.
10. `src/petrus/impetus/history/__init__.py` (115–608, 874–1007): typed canonical records and movement-only marking replay.
11. `src/petrus/impetus/binding/__init__.py` (20–150): exact Handler/ActivityHandler seam and derived bridge.
12. `src/petrus/engine/__init__.py` (102–112, 465–501, 543–581), `src/petrus/engine/_coordination.py` (498–520, 740–835): live composition, poison fate, commits and recovery.
13. `src/petrus/engine/sqlite.py` (9–35), `src/petrus/engine/postgres.py` (26–62), `src/petrus/engine/absurd.py` (16–113): provider-owned writer and transaction composition.
14. `src/petrus/impetus/history_store/jsonl.py` (14–59, 87–124), `src/petrus/impetus/history_store/sqlite.py` (74–141, 302–342), `src/petrus/impetus/history_store/postgres.py` (160–298): different physical guarantees; do not flatten these into “durable.”
15. `src/petrus/motus/activity/__init__.py` (124–175, 258–374, 436–466), `src/petrus/motus/dispatch/__init__.py` (25–90, 179–230), `src/petrus/motus/dispatch/local.py` (97–175, 273–387): Activity data, dispatch/worker custody and cancellation.
16. `src/petrus/agenticus/runtime/pi.py` (72–83, 449–511, 549–643), `src/petrus/agenticus/runtime/pi_helper.mjs` (1–90, 145–238): exact Pi dependency and framed subprocess bridge.
17. `src/petrus/agenticus/runtime/pi_a2_host.py` (450–474, 531–737, 880–937, 1053–1180, 1285–1324, 1401–1522), `src/petrus/agenticus/runtime/pi_recovery.py` (129–198, 528–604): supported composition, cleanup-gated bodies, stable operation replay.
18. `src/petrus/agenticus/thread/lifecycle.py` (138–210, 308–396, 478–650), `src/petrus/agenticus/attachment/episode.py` (335–395, 495–538), `src/petrus/agenticus/attachment/_retention.py` (161–196, 266–435): Thread/Episode/Turn, Attachment settlement, retained custody.
19. `src/petrus/agenticus/program/agent_net.py` (439–493, 639–687), `src/petrus/agenticus/runtime/agent_net_runner.py` (416–550, 804–847): separate net-owned model/tool loop and recovery seam.
20. `src/petrus/fabric/model.py` (95–232), `src/petrus/fabric/ingress.py` (18–46): authenticated-address protocol concepts and identified recipient ingress, not shared marking.
21. `src/petrus/simulation.py` (74–145, 216–243, 296–358), `src/petrus/testing/dst.py` (292–456): product simulation versus production-code DST profile contracts.
22. `tests/dst/boundaries.py` (41–113): precise simulated/real crash qualification and unmodeled boundaries.
23. `docs/project/roadmap/cv10-composable-execution/index.md` (23–80), `docs/project/roadmap/cv19-deterministic-simulation-testing/index.md` (76–129, 132–260), `docs/project/roadmap/cv20-approachable-petrus/index.md` (39–126): bounded completion versus remaining work.
24. `docs/project/exploration/es-062-consolidation-and-coherence-baseline/index.md` (26–81, 98–148), `docs/project/exploration/es-063-minimal-computation-calculus-over-petri-nets/index.md` (78–140): unresolved architecture and compiler investigation, not permission to prune or rewrite.

Project orientation also read README, Ariad entrypoint/skill, decision/roadmap/debt/worklog/exploration indexes, development guide and engineering conventions. Explicit read-only scope overrides the usual implementation/commit lifecycle; no repository artifacts or history were changed.

## Key Code

The minimum contract is not an agent loop:

```python
# src/petrus/impetus/binding/__init__.py:32–41
Handler = Callable[[Binding, tuple[Arc, ...]], Mapping[NetPath | str, Sequence[Token]] | HandlerResult]
class ActivityHandler(Protocol):
    def prepare(self, binding: Binding) -> ActivityInvocation: ...
    def project(self, binding: Binding, result: object) -> Mapping[NetPath | str, Sequence[Token]] | HandlerResult: ...
```

`prepare` is deterministic and runs before the durable begin. Its detached invocation is frozen with the firing's token accounting as `ActivityRequested`. Motus executes the Petri-agnostic Activity. The Instance records the terminal before running deterministic `project`:

```python
# src/petrus/engine/_coordination.py:771–780
self.instance.record_activity_completion(occurrence, outcome, at=self._clock.now())
self._committed()
firings.append(self.instance.complete(occurrence, at=self._clock.now()))
```

This separation is why completed external work need not be repeated after a projection crash. It is not equivalent to persisting a model chat transcript after a tool invocation.

`ScenarioProfile` (`src/petrus/testing/dst.py:422–441`) supplies `validate`, `validate_fault`, `create`, `load`, `apply`, `observe`, `drop`, `close`; `ResourceScenarioProfile` adds resource gauges. Production semantics stay in the runtime. World supplies deterministic mechanics, not a duplicate application implementation.

## Architecture

### 1. Semantic authority and differentiators

- **Canonical Net**: immutable flattened topology; places and transitions share static addressing; typed-place colors lower into effective arc inscriptions; consume/read/inhibit arcs, weights, pure CEL/named filters and guards, timers and optional completion. Named/anonymous occurrence-bound implementations are separate from portable definition. See `spec/net-definition-v3.md:41–65` and `spec/handler-contract.md:138–178`.
- **Marking and enabledness**: FIFO queues, distinct token occurrences, per-binding enumeration rather than only testing a FIFO head, conservative default selection with explicit policy seams. Output is per arc, not one merged firing-wide token. Read tokens are accounted without being forwarded by default passthrough. `src/petrus/impetus/petrinet/enabledness.py:154–237,346–396`; golden fixtures pin representative cases.
- **Instance**: one canonical append-only History; semantic replay derives marking, watermark, in-flight firing, registrations, lifecycle and selection state. Instance, not Worker or agent session, accepts process facts. A transition with no selecting inputs is a source delivery door, not a perpetually scheduled task (`instance/__init__.py:1342–1375`).
- **Logical time**: timers and maturation are driven through recorded/logical instants, not incidental wall time; generated instance UUID7 is explicitly an opaque identity exception, not the semantic clock (`instance/__init__.py:834–847`).
- **History**: explicit consumed/read/produced token records and lifecycle facts, never overwritten by agent memory, summaries or snapshots. No global inter-instance History. Operational attempts and queues are not semantic Activity identity. The current codec is schema 5; earlier record schemas are refused, not transparently migrated (`spec/event-history.md:66–116,192–197`).
- **Recoverability**: stable invocation and identified ingress, exact duplicates acknowledged, changed content fails; accepted effects cannot be retroactively undone by cancelled queues. History supports explanation and replay without re-performing effects.
- **Application/library posture**: Engine composes one live Instance, not a fleet controller or application lifecycle framework. Applications own process hosting, providers, domain policy, clients and credentials. Arx owns presentation, not execution authority.

These are preservation requirements only if the replacement retains Petrus's product promise. Choosing a narrower Pi-agent application rather than a generic zero-agent-capable net runtime is a product change, not a transparent refactor.

### 2. Exact durability and atomicity boundaries

| Boundary | Current rule and consequence |
|---|---|
| Preparation → begin | Validate/prepare before append. Stable Activity invocation joins firing-begin and input accounting; preparation failure is not an accepted net fact. `instance/__init__.py:1342–1423`. |
| Begin → Dispatch | Backend-owned histories commit intent before separately publishing work; fresh load repairs dispatch from History. Joined PostgreSQL/Absurd composition can atomically commit or vanish begin batch + task spawn + doorbell on the same connection. Do not generalize joined atomicity to SQLite History + LocalDispatch. `_coordination.py:501–516,812–835`; `engine/absurd.py:16–35,61–102`. |
| Activity terminal → projection | Freeze terminal first, then a separate projection transaction. Frozen success/failure survives projection crash. Recollection may be needed if History terminal acceptance itself failed. `_coordination.py:745–780`. |
| Source acceptance → projection | Identified external event and begun source occurrence commit before pure projection; exact redelivery reconstructs unfinished accepted work or acknowledges completed work. `_coordination.py:781–810`. |
| Scope close/reset → cancellation | Commit exact scoped queue cleanup and occurrence cancellation in History; reset closes N and opens N+1 atomically; only then issue recoverable Dispatch fences. An accepted terminal must project before closing. No input restoration or proof that external effects did not happen. `engine/__init__.py:475–501`; `spec/event-history.md:135–190`. |
| Engine exception | Any writing-door exception poisons the whole composition; rollback/release where applicable, then fresh load only. Reentrancy refused. `engine/__init__.py:547–581`. |
| Writer ownership | PostgreSQL Engine store-backed fence; SQLite Engine POSIX file lock and process/fork checks. Raw storage is not automatically a hosted authority. In-memory and JSONL remain single-owner assumptions. `engine/postgres.py:26–52`; `history_store/sqlite.py:74–141`. |
| Physical JSONL | Open/write/close, no fsync policy; no batch atomicity. Torn line fails load; complete-line partial batch can parse but resume refuses semantic divergence. No automatic repair. Process-crash posture is not power-failure guarantee. `history_store/jsonl.py:45–59,87–124`. |
| External effect | No generic exactly-once guarantee. Durable providers retry one logical invocation through operational attempt epochs; downstream idempotency/reconciliation remains essential. Real Worker SIGKILL test explicitly has two executions and one idempotent external effect (`tests/dst/boundaries.py:73–81`). |

Cancellation differences matter: LocalDispatch can accept an exact late report from fenced claimants for canonical quarantine; Absurd rejects post-cancellation stale reports and can retire tombstones. Inline/InMemory cancellation/results remain volatile. Generation-name-only ingress is quarantined, not silently redirected; proven closed generation is recorded dropped. Quarantine is an audit disposition, not an automatic reprocessing queue (`docs/runtime-guide.md:149–173`).

### 3. Motus and operational seams

Motus has ordinary synchronous/asynchronous typed Activities, payload conversion, retries, Engine-facing Dispatch, Worker-facing claim/heartbeat/terminal operations, and sync/async Worker composition. `ActivityAttempt` carries instance scope; shared Workers resolve scoped implementations without putting routing into business input (`dispatch/__init__.py:25–90`; `docs/runtime-guide.md:100–131`).

Implemented providers: Inline, InMemory, Local SQLite dispatch, optional Absurd; optional ZeroMQ Worker transport. ZeroMQ v2 carries Instance identity and rejects v1 peers. Transport does not own durable custody. Local supports explicit provider clock for deterministic tests and durable retry/backoff/lease epochs (`dispatch/local.py:43–97,273–387`).

Execution territory provider contracts cover lease identity, attachments, command execution, artifacts/private files, cancellation, reconciliation, cleanup. The tree contains both `motus/execution` contracts and `_execution` implementations/compatibility surfaces. **Do not infer that underscore/non-underscore placement alone establishes support or dead code**: CV10 still limits its substrate qualification, and ES-062 explicitly says the compatibility module is used (`es-062.../index.md:48–53,71–81`).

### 4. Agenticus: sessions, territory and replacement

Agenticus is a substantial second area of ownership: catalog resolution and descriptors; Program ownership; Thread/Episode/Turn and Continuation lineage; installation Connection custody/materialization; scoped Hands/grants; effect policy; Attachment and territory lifecycle; runtime operations/results/recovery.

**Identity domains must not collapse:** process Instance is not agent Thread; Thread is not a native Pi session file; Episode is not one Activity attempt; Continuation is not a credential; runtime Attachment/grant/authority epochs are ephemeral fences, not stable logical operation identity.

- Thread owns Episode/Turn/Continuation lineage. Continuation bodies can be adapter-owned opaque state, with stable reference and compatibility checks. It is not a substitute for net History (`thread/lifecycle.py:478–650`).
- Episode host owns an independently leased execution territory. Activities borrow an existing Attachment; Workers do not acquire destroy/export authority by executing an Activity.
- Settlement order is explicit: close admission, drain calls, discard stages, export bounded archive, destroy territory, consume cleanup evidence. Unverified cleanup leaves uncertain custody and blocks successor attachment; successor requires different Episode and Attachment IDs and a new epoch (`attachment/episode.py:335–395,495–538`).
- Retention is a separate host-custody lifecycle: release exact lease/archive, recover, reclaim exact custody, or verified retire. SQLite record/fence implementation is in `attachment/_retention.py:161–196,266–435`; this is **hermetic single-host qualification**, not general multi-host retained environments.
- Codex A3 tests qualify reusing Episode territory across replacement operation, reconstructed host reclaim, Activity retry, and replacement Local Worker terminal replay. Exact tests in `tests/petrus/agenticus/runtime/test_codex.py:1373–1817`. The runtime service freezes terminal before reply so replacement Worker need not restart runtime work. Fakes/simulated Codex are not live-provider evidence.

### 5. Current Pi integration (three materially different ownership choices)

**Native Pi A2:** Python adapter launches Node helper with absolute SDK entrypoint and isolated HOME/PATH, new process session, stdin/stdout JSONL frames, drained stderr and explicit limits. Sends provider/model/prompt, optional prior session JSONL, exact authorized tool schemas, and transient credential input. `pi.py:549–643`. Pinned SDK and pi-ai version is `0.83.0`, commit `6e48c10f5b1f5cfc90d6cb21abf26a3e1e8a6bd7`; optional `pi-cc-patch` 1.0.1 is separately fingerprinted (`pi.py:72–83`). This is evidence of the repository's integration pin, not a statement about current upstream availability.

Helper uses public `ModelRuntime`, `SessionManager`, `SettingsManager`, `DefaultResourceLoader`, `defineTool`, `createAgentSession`. It disables retries and compaction, ambient extensions/skills/templates/themes/context loading, and built-in tools; installs only the chosen extension and scoped custom Hands tools. Tool requests go back across the framed bridge. Session resume comes from admitted private bytes, not ambient user session discovery. It validates a bounded version-3 native session JSONL and returns final text + session + optional refreshed auth through the transient protocol (`pi_helper.mjs:145–238`). Credential bytes are not canonical History or workspace archive content.

**A2 recovery/host:** persist stable work intent before dispatch; terminal same-input replay occurs before probe/new authority/territory acquisition; changed identity conflicts; surviving executing rows become `indeterminate`, never blind redispatch or orphan-output promotion. This is at-most-once operation identity, not exactly-once paid provider execution. Bodies/archive are staged and cleanup-gated; their storage and operation ledger are distinct, with publication-failure classification tests rather than an assumed universal transaction. See `pi_recovery.py:143–198,528–604`, `pi_a2_host.py:531–737,880–937`, and decision `2026-08-05T1405Z-pi-a2-recovery-separates-work-identity-from-process-fences.md:22–55`.

After reconstruction **new** work obtains current installation credentials once and rotates retained READY custody; terminal replay/readiness remains credential-free. Failed refresh cannot fall back to stale authority (`2026-09-06T1800Z-pi-a2-refresh-on-reconstruction.md:9–38`; `pi_a2_host.py:1285–1324`).

**Application-owned A5 / Net-owned A5:** additional `pi_application.py` and helper wrap application-owned public-loop behavior; distinct `pi_model_phase.py`/helper call a bounded public model phase and let `agent_net.py` own classification, ordered tools and repetition. The net-owned route has one model Activity and separate Hands Activities, opaque transcript references in History, idempotent Thread projections, and explicitly classifies reconstructed in-flight external work indeterminate before first advance. It is not the supported native A2 route.

`2026-08-05T0923Z-net-owned-pi-loop-mirrors-a-bounded-public-seam.md:23–66,93–111` is critical: no private Pi loop is copied; untouched `runAgentLoop` is the oracle. Bounded mirror excludes steering/follow-up queues, parallel tool batches, dynamic grants, implicit retries/compaction and provider reconciliation. A TypeScript runtime could remove IPC while still choosing any of these three loop authorities; that choice changes durability granularity and maintenance responsibility.

### 6. Supported vs qualification-only vs planned

| Area | Current maturity |
|---|---|
| Core Net/History/Engine, stores, dispatch/workers, Python DSL, observation/net documents, bounded simulation | Implemented; backend-specific failure guarantees and explicit semantic deferrals remain. Pre-release APIs do not imply stable historical compatibility everywhere. |
| Agenticus Pi A2 Local host | **Supported with scripted runtime client only**: local composition/workspace/cleanup, terminal replay and restart classification. `docs/runtime-guide.md:61–94`. |
| Exact installed Pi + live models/providers; other catalog descriptors | Experimental/qualification-only; opt-in installation/provider tests excluded from routine/release suite. A descriptor is not a support claim. |
| Codex A3 Gondolin + retained territory + replacement Local Worker | Hermetic qualification-only. CV10 blocked beyond DS1–DS4 bounded results: no live providers, multi-host custody/fencing or power-loss claim (`cv10.../index.md:36–80`). |
| Fabric and processes call/spawn | Unfinished prototype/historical evidence, subject to rewrite; not supported distributed application platform. |
| CV19 | Done: supported pytest-independent deterministic World test kit, current v4 plus replay of v1–v3; campaigns, failure retention and real-boundary operation. Not formal verification or all-provider matrix coverage. |
| CV20 | Active: portable document/layout/direct-marking timeline + paired Arx arrangement/manual forks/bounded hosted simulation accepted. DS3 application-bound targeted simulation/live correlation still open; DS1/2/4/5 planned. |
| Compiler / generated richer handlers | Exploration. ES-059 completed promising typed functional experiments; ES-060 paused; ES-063 active tiny-calculus sessions, no kernel rewrite/API accepted. ES-063 index has stale “No session has run” metadata but table marks S0 Done (lines 5–12 vs 109–120); do not mistake metadata for zero experiments or infer implementation from user-edited harness. |

### 7. Handler generation is not removal of business logic

Existing production derivation already avoids ordinary bridge ceremony. `@activity` exposes callable signature/declaration/converter; `DerivedActivityHandler` binds unique nominal parameter colors to weight-one consume/read inputs, canonicalizes invocation payload and fans frozen result to matching outputs. `@direct` and typed guards likewise adapt ordinary functions; ambiguous same-color/weighted/source/heterogeneous/registration shapes need explicit Petri-aware bindings (`spec/handler-contract.md:144–154`; `binding/__init__.py:59–150`).

Decision `2026-07-26T1723Z-typed-activity-signatures-derive-ordinary-handler-bridges.md:22–51` explicitly retains prepare/project phases and business-specific escape hatch. Annotations do not infer business correlation, compensation, acceptance policy or domain routing.

ES-063's lens (`index.md:78–95`) separates (1) plain business fold, (2) mechanical shape adaptation, and (3) conditional routing displaced from topology. Proposed compiler generates (2), moves appropriate parts of (3) into graph/guards, leaves (1) as ordinary testable functions. This is a hypothesis under investigation, not an existing universal compiler. Rewriting hand-authored business handlers as generated code is not automatically simplification.

### 8. Portable contracts, replay and Arx

**Retain byte-level artifacts independently of Python:** Net-definition v3 schema/positive-negative fixtures, Net-document v1 schema/fixtures, observation examples, golden trace manifest and fixtures, DST expanded scenarios, semantic decisions and failure narratives.

Important TypeScript hazards already discovered by Petrus/Arx:

- v3 permits only integer lexical spelling and JS-safe integer range; `1.0` or `1e0` is refused despite numeric equality. Plain `JSON.parse` cannot alone preserve that lexical distinction or detect duplicate members.
- Path order is Unicode scalar order, **not JavaScript UTF-16 `.sort()`**. Preserve U+E000 versus U+1F600 conformance vectors, no locale sort/normalization.
- Strict duplicate-key, surrogate, non-finite, wrong-type and unknown-field refusal cannot be delegated solely to generated JSON Schema.
- Semantic arc order/multiplicity, dense positions, effective inherited colors and derived declaration URIs must survive round trips.
- Net identity hashes canonical definition bytes, not layout/timeline. Exact deterministic serialization matters for identity (`spec/net-definition-v3.md:67–121`; `spec/net-document-v1.md:56–79,219–246`).

Net-document timeline is **not canonical History**: append-ordered tree entries each carry complete marking, parent, provenance (`observed`, `simulated`, `manual`) and non-authoritative metadata. Selecting a manual branch does not mutate production; navigation reads stored markings without invoking old code (`net-document-v1.md:152–204`).

Observation v1 snapshot atomically captures current state and History frontier; pages are strict exclusive-prefix cursors. A cursor inside a batch is explanatory prefix, not necessarily a historically observable atomic state. Historical status/enabledness is not available by rerunning obsolete guards/completions. Scope-aware consumers fold History because snapshot v1 has no `active_scopes`. HTTP is subordinate, application hosted; GET/OPTIONS cannot drive Engine (`observation-protocol-v1.md:19–98`).

Product `simulate()` is not DST. `implementation-free-v1` runs fresh real Engine under hard admission/resource bounds: no handler implementations, only inline CEL where admitted, weight-one arcs, at most one selecting consume input, bounded output shape, no external waiting/Dispatch; returns Net-document with simulated provenance (`simulation.py:74–145,296–358`). HTTP is fixed already-admitted application Net, exact-definition race check, synchronous one-at-a-time, no auth, jobs or persistence; CORS is not authorization (`simulation-http-v1.md:1–46`). Planned application-bound targeted simulation must not be advertised as this existing profile.

DST runs production recovery logic through controlled clock/schedule/fault/profile seams; scenarios retain expanded choices and version identities, not just seed. v4 resource budgets coexist with older artifact replay; `Budget` still authors v3. Independent detached checkers, declared fair-liveness phase, bounded campaigns and process-killable runner are substantive assets. ES-062 warns against deleting apparently redundant older fixtures (`index.md:77–81`). Agenticus/Fabric/processes breadth remains an explicit review topic, not proven full DST coverage.

### 9. Fabric boundaries and debt

Fabric carries identities, envelopes, endpoints, receipts and routing/authentication protocol state. Recipient drains envelope through identified Engine/Instance delivery and only then acknowledges (`fabric/ingress.py:35–46`). Sender routing does not mutate recipient marking. Call and spawn are distinct process lifecycle protocols, not ordinary flattened subnet calls; `src/petrus/processes/{call,spawn,postgres}.py` remains prototype application coordination.

Carried debt verified from item metadata:

- `docs/project/debt/items/2026-07-09T2100Z-macro-shadowed-scope-references-escape-construction-checks.md:1–18`: CEL free-variable analysis is not fully scope-aware.
- `.../2026-07-09T2200Z-cel-data-exposure-has-no-unified-design.md:1–18`: expression-slot exposure differs; cross-language CEL adoption itself is a revisit trigger.
- `.../2026-07-09T2310Z-token-element-validation-is-per-boundary-not-kernel-wide.md:1–18`: standalone value trust versus boundary validation, despite authoritative write checks.
- `.../2026-07-20T1114Z-toxic-fabric-delivery-can-block-later-inbox-work.md:1–18`: first poisoned envelope stops ordered drain; fairness/quarantine policy incomplete.
- `.../2026-07-21T0030Z-process-lineage-lacks-retirement-and-orphan-recovery.md:1–18`: child lineage permanent; retirement/revocation/orphan policy absent.
- `.../2026-09-08T0300Z-process-tests-assume-short-wall-clock-budgets.md:1–18`: tests sensitive to scheduling/runner contention.

Several tempting “cleanup targets” are already Paid debt (old oracle traces, scope/filter identity, Absurd async overlap witness, SQLite initialization race, ZeroMQ readiness race, remote territory cancellation lookup). Their historical descriptions must not be reported as current open bugs.

## Maintenance footprint (not migration-time estimates)

Cheap static physical line counts from recursive `*.py`, including blank/comment lines and package init files; test helpers included. No bytecode, dependencies, explorations or generated artifacts counted. This is size, **not complexity-adjusted effort, coverage, test case count or a port schedule**.

| Subsystem | Source files / lines | Mirrored test files / lines |
|---|---:|---:|
| Impetus | 25 / 10,105 | 40 / 10,416 |
| Motus | 20 / 7,772 | 11 / 8,420 |
| Agenticus | 46 / 20,473 | 32 / 17,284 |
| Engine | 7 / 1,942 | 9 / 8,216 |
| Fabric | 4 / 696 | 1 / 318 |
| Processes | 5 / 637 | 1 / 503 |
| Testing DST | 2 / 2,659 | `tests/dst`: 42 / 23,161 |

Additional JavaScript helpers: Pi native 238 lines; Pi application 102; Pi model phase 68; Gondolin sidecar 586. Table excludes root `simulation.py`, `simulation_http.py`, `telemetry.py`, integration/project test directories and packaging/scripts. Agenticus alone is roughly 46% of the listed Python source footprint. That signals where provider/authority breadth lives, not where safe deletion is proven.

Maintenance costs visible in code/contracts:

- Multiple storage durability/fencing shapes and crash-window matrices; retry/lease/cancellation semantics cannot be tested only by happy-path workflow examples.
- Python + Node + pinned SDK helpers and optional external provider packages; exact installation probes, model catalog pins and SDK behavior oracle maintenance.
- Security-sensitive local permissions/symlinks/ownership, credential buffers, authority epochs, cleanup proof and process termination; a same-language SDK reduces translation but does not remove those obligations.
- CEL semantic/data-exposure mismatch and strict cross-language JSON admission.
- Product observation, offline artifacts, simulation and external Arx compatibility alongside kernel logic.
- Full checks require Python 3.14, uv, Docker/Postgres harness, Node, Graphviz, ps, flock, system Python and Git metadata. Provider/guest/install checks are separately marked and excluded; process timing remains carried test debt (`docs/process/development-guide.md`, Project Commands).
- Canonical History and operation dedupe retention grow intentionally; no free compaction solution follows from changing language.

## Retain, port, or conditionally remove

| Asset | Language-neutral retention | TypeScript work if preserving behavior | Removal condition |
|---|---|---|---|
| Net semantics / History | Specs, typed record meaning, golden traces, identities, invariant tests | Kernel, enabledness, binding, replay, strict codecs, declaration addressing, logical timers | Only deliberate product reduction or verified equivalent that passes semantic cases; an agent SDK is not demonstrated equivalent. |
| Stores / Engine | Durability cuts, writer/failure rules, portable encodings | Transactions/fences, outbox repair, poison/reload behavior and integration tests | Alternative durable runtime must prove the same boundaries under faults, not merely persist workflow state. |
| Motus dispatch/workers | Invocation/attempt separation, cancellation/retry matrix, scope identity | Needed selected providers, Worker lifecycle and transport | Verified queue/substrate equivalent plus idempotence/lease/terminal-ack/cancellation tests; optional provider pruning requires explicit supported-profile decision. |
| Python DSL / typed bridge | Canonical lowering contract and compile/roundtrip examples | New TS authoring/type-schema layer; TS types erase at runtime, so signatures need explicit runtime metadata/schema or compiler support | Python frontend may be retired if consumers agree, artifacts remain readable and new frontend is accepted. This is distinct from deleting business rules. |
| Pi IPC helpers | Frame/security/oracle tests and support statements | Direct SDK adapter may replace translation/process plumbing | Verify equivalent isolation, cancellation, limits, cleanup, authority and session semantics. In-process import is not automatically equivalent to a killable subprocess. |
| Agenticus Program/Thread/territory | Identity/custody/grant invariants and qualifications | Selected lifecycle/recovery/security adapters; no obligation to mechanically port every provider | Upstream sessions/SDK APIs must demonstrably cover lineage, capability fences, territory ownership and crash ambiguity before deleting their local owners. No such upstream comparison was performed here. |
| Net-owned Pi loop | Bounded semantic oracle and per-phase History | Net implementation or stable public phase primitive | Full Pi loop equivalent only if relinquishing net-owned per-model/tool durability is accepted; otherwise require tested upstream phase seam. |
| Fabric/processes | Historical protocol lessons and debt | Only if distributed inter-instance composition remains in scope | Strong scope-reduction candidate because prototype, but remove consumers and record deferred product capability; no claim upstream Pi replaces authenticated process authorities. |
| Arx protocols / documents | Existing schemas, fixtures, canonical bytes and provenance | Producer/consumer parity, strict parsing/hash/ordering | Only coordinated compatibility/version decision. Do not replace timeline with opaque SDK session navigation and call it equivalent. |
| DST | Expanded fixtures, safety/liveness properties, fault cuts, reports | Scheduler/interpreter/profile adapters, test runner and independent checkers | Can replace mechanics with upstream test kit only after exact replay/resource/failure semantics verified; keep regressions and older formats unless compatibility explicitly retired. |

No category has a verified upstream replacement from this investigation. Deletion proposals remain conditional, not findings that Pi already supplies them.

## Current test inventory for parent verification

No tests run. Representative exact existing anchors:

- `tests/petrus/impetus/petrinet/test_golden_replay.py:13–end`: manifest hashes, raw migration contracts, parametrized replay of all eight fixtures (`passthrough_chain`, `fifo_queue`, `inhibitor_arc`, `conflict_selection`, `per_arc_passthrough`, `guard_enumeration`, `source_delivery`, `heterogeneous_fanout`). Corpus is necessary but not complete core conformance: timers, durable effects, scopes and backend recovery need native tests too.
- `tests/petrus/impetus/instance/test_instance_replay_properties.py`; `tests/petrus/impetus/test_net_definition.py`; `tests/petrus/impetus/test_net_document.py`; `tests/petrus/impetus/test_net_document_lineage.py`: replay/strict portable laws.
- `tests/petrus/engine/test_postgres_engine.py:254–304`: accepted source work survives completion commit refusal; 374–435: fence refusal/poison-fresh-load. `test_sqlite_engine.py`, `test_engine.py`, `test_coordinator.py` own other compositions.
- `tests/petrus/agenticus/runtime/test_pi_a2_host.py:381–420`: cleanup-gated body publication; 549–570: terminal replay before authority; 665–804: executing-row classification, real killed-host reconstruction/current-credential refresh; 873–919: publication/cleanup refusal.
- `tests/petrus/agenticus/attachment/test_episode.py:66–124,125–260`: settlement ordering/uncertain custody/concurrency; `test_retention.py` covers retained custody.
- `tests/petrus/agenticus/runtime/test_codex.py:1373–1620,1703–1817`: replacement runtime/retained host/Local Worker replay, hermetic lane only.
- `tests/petrus/agenticus/runtime/test_agent_net_runner.py`, `test_pi_model_phase.py`, `test_pi_application.py`, `tests/petrus/agenticus/program/test_agent_net.py`: distinct loop ownership seams. `test_pi_real.py`, `test_codex_real.py`, `test_agent_net_real.py` are opt-in qualification, not ordinary support evidence.
- `tests/dst/test_dispatch_refusal_world.py`, `test_lifecycle_world.py`, `test_lifecycle_cancellation_world.py`, `test_joined_world.py`, `test_retry_world.py`, `test_local_terminal_world.py`, `test_generated_runtime_world.py`, `test_process_runner.py`: production fault/recovery and replay kit.
- `tests/dst/boundaries.py:41–113` names exact six boundary nodes. Notably real open-transaction **connection close** is not authority OS SIGKILL; postcommit authority object reconstruction is not automatically a process kill. Actual Worker and ZeroMQ process kills are separately named.

Historical full-suite evidence exists in `docs/project/decisions/records/2026-09-06T1800Z-pi-a2-refresh-on-reconstruction.md:40–56`: 2,595 passed in a native Linux arm64 environment at that delivery. It does not establish current HEAD validation. No fresh pytest collection count was obtained because even collection can import mutation-producing harnesses.

## Unresolved product tradeoffs and confidence limits

1. Is the target a general zero-agent-capable net runtime with optional Pi, or a smaller durable Pi application? This determines whether the Petri kernel, arbitrary Activities, external ingress and Arx contracts are core or deliberate lost scope.
2. Who owns the loop: Pi session, application, or Net? Native Pi reuse costs less local loop maintenance but gives coarser effect visibility/recovery. Net-owned model/tool phases preserve finer History while carrying bounded upstream behavioral mirror cost.
3. Which failure promise is needed: host restart, power loss, multi-host failover, or provider-side reconciliation? Existing evidence is not uniform; stronger promises cannot be inferred from SQLite/PostgreSQL labels.
4. Which provider/placement breadth is worth retaining for a solo maintainer? Reducing qualification-only matrices could save more surface than changing syntax, but it loses optionality and needs consumer review.
5. Is old Python API/runtime state compatibility required? Net-definition, History codec, DST and provider stores have different version policies. Net identity exists in documents, but ES-063 explicitly identifies no net fingerprint in History as an unresolved experiment question (`index.md:117,138–140`); no safe arbitrary changed-code resume claim should be invented.
6. Does compiler investment reduce authoring cost enough versus a smaller explicit handler API? ES-056 records a negative sugar experiment (about 540 machinery lines for 510→440 wiring lines at an external historical revision, `index.md:57–84`), not a mandate for a larger compiler.
7. How much inspection/explanation/fork/simulation must survive? Those are substantive product contracts beyond a durable queue and session manager.

Confidence is high in the ownership/support classification and cited boundaries, moderate in breadth completeness: selected implementation portions and tests were read, not every backend or runtime line. External Pi source, Arx current repository, Hamsterdan current consumers, actual installed dependencies and live provider behavior were **not** verified. No performance, security audit, migration feasibility, or effort estimate is claimed. Potential documentation coherence issue (ES-063 stale session metadata) is reported, not repaired.

## Start Here

Open `src/petrus/engine/_coordination.py:498–520,740–835` first. It exposes the behavior that a durable TypeScript runtime must either preserve or explicitly abandon: history-first intent, joined versus separate dispatch, terminal freeze before projection, source acceptance and fail-closed recovery. Then read `docs/runtime-guide.md:61–94` before treating Agenticus or Pi integration as production-qualified. For a rewrite comparison, use the retention table above as an obligation checklist rather than using source-line reduction as the acceptance criterion.
