> Copied on 2026-10-21 from the Obsidian conduit `Conduits/2026-10-21 Petrus Next/02-collapse/dossier.md`, first edition, as accepted. Links of the form `../01-expand/...` and `../03-expand/...` refer to the conduit's working lanes and backlog in the vault, which are not mirrored here. Everything the dossier needs is in this directory: `assets/`, `revisions.md`, `additions.md`, `continuities.md`, `verification.md`.

# 1 Petrus Next: design dossier, first edition

## 1a Purpose and status

- **1a1** This dossier explains a design, from a blank page, for the next Petrus: an agentic Petri-net runtime built as a host and extension of Pi Durable, in Pi's monorepo shape, with Hamsterdan as the first application beside it. It is written for a reader who remembers none of the exchanges that produced it.
- **1a2** Status: a design record, reviewed in two reader passes and two evidence passes. It authorizes no implementation. One design decision (D1 in 3a) needs an executable probe before code is written; the probe is action 10a.
- **1a3** Audience: the solo maintainer of Petrus and Hamsterdan, deciding what to build and in what order.
- **1a4** Reading order: 2 for the problem, 3 for the conclusions, 4 to 8 for the design at four altitudes, 9 for traces, 10 for the implementation sequence, 11 for open decisions, 12 for sources.

## 1b Terminology

| ID | Term | Meaning in this dossier |
|---|---|---|
| 1b1 | Pi Durable | The `@earendil-works/pi-durable` package at commit `bdd9f03`: a durable agent harness with an atomic log, tasks, documents, conversations, and pluggable storage. |
| 1b2 | Petrus | The runtime designed here: four runtime packages (`net`, `runtime`, `document`, `agent`) and a later `cli`; Hamsterdan is a fifth package in the same repository, an application, never part of Petrus. |
| 1b3 | Hamsterdan | A GitHub PR-readiness application: a Petri net, a GitHub edge, and agent bindings. Today 25,906 lines of Python on the current Petrus; here redesigned as v6. |
| 1b4 | Net, place, transition, token, marking | A Petri net; places hold typed tokens; a marking is the content of all places; a transition fires by consuming and producing tokens. |
| 1b5 | Binding | One transition plus the tokens it would consume and the variables they bind. |
| 1b6 | Occurrence | One firing of one binding, with an occurrence id minted by the step that fired it. |
| 1b7 | Pure fold | A transition whose handler has no external effect. |
| 1b8 | Arc (effect, agent, timer) | A transition whose handler touches the world: calls an external system, runs a model conversation, or waits for a time. Each such firing is a Durable task. |
| 1b8a | Coordinator | The runtime task that performs one step; at most one non-terminal coordinator per instance. |
| 1b8b | Instance document, staging document, marking document | The three Durable documents of an instance: status and the recorded coordinator task id; staged batches with their keys and delivery marks; the marking. |
| 1b8c | Entry, annotation | A Durable entry is an immutable transcript record; an occurrence annotation is an entry of kind `petrus.occurrence` written by a step. |
| 1b8d | Project, projection | Applying a staged outcome to the marking: producing the tokens an occurrence declared. |
| 1b8e | Selection policy | The pure function that chooses which enabled bindings fire in a step. |
| 1b8f | Terminal place | A place whose marking means the instance has finished. |
| 1b8g | Gate, loop | Hamsterdan terms: a gate is v5's name for an effect arc; a loop is one concern's set of places and transitions. |
| 1b8h | ES-064, p1 to p4, Hypothesis A, B, C | The Petrus exploration story that preceded this design; its three executed probes and the fourth, pending one; its three evaluated shapes (port as is, extend Durable, marking as document). |
| 1b8i | DST, Chord | Deterministic simulation testing; the replicated-document library Durable uses for documents. |
| 1b8j | Golden traces, net-definition v3, net-document v1 | Petrus artifacts today: byte-stable firing traces, the net schema, the portable instance file. |
| 1b8k | Refire, incarnation | Refire: an operator command that runs an occurrence again under its operation id. Incarnation: Hamsterdan's counter of a PR's head changes. |
| 1b8m | Terminal (task), faulted | A task is terminal with outcome `completed`, `failed`, `faulted` (an uncaught error), `aborted`, or `orphaned`; every one counts as "not live". |
| 1b8n | Freeze, frozen | The instance document state after which stages are rejected and no step writes; reached by the step that finds the instance terminal, or by the host's freeze commit after an abort. |
| 1b8o | Abort policy `restore`, `lose` | Per transition, what the next step does with an occurrence aborted at firing level: produce the consumed tokens back, or nothing. |
| 1b8p | Receipt | What `stage` returns: `staged`, `duplicate`, or `frozen`. |
| 1b8q | Abort invocation | The run of a task's abort handler after its abort mark, once its owned work is no longer live. |
| 1b8r | Operation id | The occurrence id as handed to an app effect and used as `requestId` on `submit` (3a4). |
| 1b8s | Invariants 1, 4, 6 | Durable spec rules: one commit is atomic; external effects never run inside the mutation transaction; document drafts are revoked when the callback settles. |
| 1b8u | Phase, checkpoint | A Durable task runs as named phases; a checkpoint is the committed state that says which phase runs next after a restart. |
| 1b8v | Reserved, abort mark, `restarts`, non-background | Reserved: the scheduler has picked a ready task to run. Abort mark: the committed flag that makes a task's later run commits fail and starts its abort invocation. `restarts`: the count of times a task's phase was rerun after a restart. Non-background: a task without the `background` flag; abort cascades reach only those. |
| 1b8w | Kill point | A moment in a trace where the process is killed to test recovery. |
| 1b8x | Overloaded words | "Phase" is a task phase here and a PR phase in Hamsterdan's claim; "terminal" is a task status, an instance state, and a claim value; context says which. |
| 1b8t | Navigator, journeys, lane note, 03-expand | The human who holds direction (Ariad term); Hamsterdan's eleven end-to-end test scenarios; the five working notes under `../01-expand/`; the prepared backlog folder `../03-expand/`. |
| 1b9 | Instance | One running net: one marking document, one instance conversation, zero or one live coordinator task, any number of live firing tasks. |
| 1b10 | Stage | The runtime commit that admits a batch of tokens into an instance under a dedup key, and creates a coordinator if none is live. |
| 1b11 | Step | One coordinator run: one commit that projects staged batches, runs pure folds, consumes tokens for arcs, and creates their firing tasks. |
| 1b12 | Session, commit, `seq`, document, task, submission | Durable terms: the Session owns one storage's mutation line; a commit is one atomic write that returns a `seq`; a document is mutable JSON state; a task is a durable state machine; a submission is a durable request to a conversation. Section 5 explains each. |
| 1b13 | Evidence grades | `[E]` executed in an ES-064 probe against `bdd9f03` (all probes ran under the earlier "coordinator waits" shape; the dossier says so where it matters); `[D]` read in Durable's README or `docs/spec.md` (section or line numbers); `[R]` an estimate or a reading of Hamsterdan source; intent = a choice this design makes; p4 = pending the probe in 10a. |
| 1b14 | Door | A transition with no input place; the way tokens enter a net from outside. |
| 1b15 | Inhibit arc | An arc from a place to a transition that disables the transition while the place holds a token. |
| 1b16 | Claim | The authority facts an application derives from the external source at ingress (for Hamsterdan: phase, incarnation, head, base, policy); committed with the batch; effects fence against it. |
| 1b17 | Close-before-project | The rule that a firing is terminal in storage before any token it produced exists in the marking. |
| 1b18 | Lookup-first, fence | App rules for an effect: look for the effect's result in the external system under its identity before acting; check the current claim right before acting. |
| 1b19 | Baton, mailed fact | Hamsterdan terms: a baton is a loop's single memory token; a mailed fact is a token one loop produces into another loop's mailbox place. |
| 1b20 | Handle token | A token that represents a serialized resource, for example one per long-lived conversation; an arc that uses the resource consumes it and gives it back. |
| 1b21 | World | The runtime's test kit: `MemoryStorage`, a fake clock, scripted effects, and checkers over the stored markings. |
| 1b22 | Deferred variants | Hamsterdan effect results that mean "not now": custody-deferred ones (`RoundDeferred`, `ADeferred`) existed because the host staged custody after the net; quiescence ones (`PublicationDeferred`, `DashDeferred`) mean the PR is a draft. |

## 2 The problem

### 2a What exists

- **2a1** Petrus today is 45,334 lines of Python: a Petri-net kernel (`impetus`), an event History with replay, an activity dispatch and worker layer (`motus`), an agent runtime (`agenticus`, 20,473 lines), and an engine that coordinates them. Its portable artifacts are net-definition v3, net-document v1, golden traces, and deterministic simulation scenarios.
- **2a2** Hamsterdan today runs on it with 25,906 lines: a net of 111 places and 141 transitions (122 pure folds, 8 effect gates, 11 doors) and a host of 12,934 lines. About 4,600 host lines exist because the runtime had no durable timers, no durable ingress, and no persistent agent conversation: a timer ledger (927), an ingress manifest store (about 800) and webhook inbox (about 300), a wake index (165), an agent route store (481), a review request store (361), a settle loop (about 400), and an export join (about 800 of 1,089) (host inventory section 8; v5 inventory section 7).
- **2a3** Pi Durable exists upstream, is pinned and unmodified, and gives: one atomic commit across entries, documents, tasks, and submissions; a strictly increasing `seq` per storage; durable tasks with checkpoints and `sleepUntil`; ownership with bottom-up abort; rewindable documents with forks; conversations with an inbox; `MemoryStorage` and SQLite backends; an injectable clock. It does not give exactly-once for external effects, and it is not a workflow engine.

### 2b The question

- **2b1** If Petrus started today on Pi Durable, what would the system look like at each altitude, and which primitives must the runtime own so that an application like Hamsterdan carries no durability code of its own?

### 2c Settled constraints

| ID | Constraint | Source |
|---|---|---|
| 2c1 | Hypothesis C: the marking is a rewindable Durable document and the only authority. No event History, no replay. Golden traces retire. This is a new major version. | ES-064 |
| 2c2 | One process owns one storage, by rule; Durable does not enforce it. Multi-owner fencing is deferred. | README "Storage" |
| 2c3 | Hamsterdan is an application package beside the runtime packages, never part of Petrus. | brief |
| 2c4 | Pi Durable is not modified. Petrus uses public seams only. | landscape |
| 2c5 | Full affinity to Pi's monorepo conventions: workspaces, exact pins, `exports` with a `source` condition, flat tests, examples, `src/testing`, TypeBox, vitest, biome, `AGENTS.md` rules. | ES-064 survey, verified at `bdd9f03` |
| 2c6 | Language change and scope reduction are separate decisions; this dossier designs the vision, not a migration. | brief |

## 3 Conclusions

### 3a The design decisions, D1 to D4, and the standing choices

- **3a0** Rows 3a1 to 3a4 are the four decisions this expansion made; 3a5 to 3a9 are choices carried from ES-064 and confirmed here.

| ID | Decision | One-line reason | Grade |
|---|---|---|---|
| 3a1 | **D1 The coordinator never waits; a stage commit wakes the instance.** Every input to a net, including firing outcomes, timer dues, and agent answers, is a staged batch. The stage commit creates a coordinator task if none is live; the coordinator runs one step and completes. Firings are owned by the instance conversation. | Durable waits durably on tasks only; nothing wakes a task on a document change or a submission settlement (spec 5.5, 5.6). A coordinator parked on `allSettled` could not be woken by a webhook. | intent; Durable permits each part `[D]`; needs probe p4 |
| 3a2 | **D2 Pure folds run inside the step commit.** The coordinator consumes, folds, and produces in one commit until no pure transition is enabled, then creates tasks only for effect, agent, and timer arcs. Inhibit arcs are evaluated there too. | A fold has no external effect, so invariant 4 does not apply (spec 68, 1697-1701, 3490-3491). 122 of Hamsterdan's 141 transitions cost no task. The callback holds the mutation line, so fold cost delays every other commit on the storage. | intent; permitted `[D]` |
| 3a3 | **D3 Annotations document, the marking decides.** Each step appends occurrence annotations as entries; the marking document is the only authority; history is read by `snapshotAsOf(entryId)` on the rewindable marking. In probe p1 the annotation was a `log` field inside the marking document; entries are the default here, open decision 11f. | Replaces History and replay with Durable's own rewind. | intent; `snapshotAsOf` `[D]` |
| 3a4 | **D4 The occurrence id is the operation id.** Minted by the step commit from (instance, step seq, transition, binding digest); carried in the firing task's input; passed to app effects as the operation id and to `submit` as `requestId`. Application identities such as `review:{subject}:{head}:i{inc}` are binding data used by the app for lookup-first. | Durable has no `requestId` on task creation (`src/types.ts:370-391`), only on submissions. | intent; `[D]` |
| 3a5 | **Petrus is a Durable host and extension.** It calls `Harness.open(storage, options, context)`, chooses storage and clock, and contributes task kinds, documents, and tools through `defineExtension`. | Durable's own vocabulary (spec 2.2, 7.1). The storage decision belongs to Petrus, never to an app. | `[D]` |
| 3a6 | **Agents are arcs with three binding modes:** `fresh` (a conversation owned by the firing), `fork` (at an entry of a named conversation), `continue` (an ownerless, long-lived conversation). The net decides when an agent runs and what it receives; the app chooses how much it remembers. | Durable gives `createConversation`, `fork`, `submit` with `whenBusy` and `requestId`, and ownerless ownership (README, spec 6). | intent over `[D]` seams |
| 3a7 | **Ingress is a runtime primitive with an app edge.** Wake (webhook, poll, operator), read and project (app), stage (runtime, one commit, dedup by delivery id or snapshot digest), deliver (the next step). The webhook is a wake hint; the edge reads the source again. | Hamsterdan v5 does this in about 1,100 host lines (inbox FIFO about 300, manifest store about 800) and has run it in production. | shape `[R]` from v5 source; home intent |
| 3a8 | **Timers are sleeping firings.** Arm with `sleepUntil`, cancel with `abortTask`, due as a staged batch. The arm step records the firing task id in the timer token it produces, so a cancel transition knows what to abort. | Sleep survives a kill; an abort mark ends a sleep early. | `[E]` p2 scenario sleep, under the p1 shape; spec 5.6 `[D]` |
| 3a9 | **Four runtime packages plus the app, in Pi's shape:** `net` (pure), `runtime` (host and extension), `document`, `agent`; `hamsterdan` (app); `cli` later. About 6,600 runtime source lines plus about 9,400 for Hamsterdan v6, against 45,334 plus 25,906 today. | One package per responsibility; the app proves the primitives. | sizes `[R]`; conventions `[D]` at `bdd9f03` |

### 3b What is given up and what is gained

| ID | Given up | Gained |
|---|---|---|
| 3b1 | Byte-stable golden traces and replay under new code | Rewindable markings and forks from any entry, from upstream |
| 3b2 | Replay as the determinism test | Deterministic worlds over `MemoryStorage` and a fake clock, with checkers over consecutive marking versions |
| 3b3 | Event History, observation fold, reducers, replay runner, Motus dispatch and worker, Agenticus (about 31,000 lines) | Storage, recovery, ownership, abort, timers, conversations, compaction, from upstream |
| 3b4 | Exactly-once, which Petrus never had either | One operation id per occurrence; the app's lookup-first and fence (1b18) stay |
| 3b5 | Hamsterdan's timer store, ingress store, route store, wake index, settle loop, export join (about 4,600 host lines, 2a2) | A host entry of under 200 lines `[R]`; one timeline across net, agents, and effects |

### 3c Alternatives considered

| ID | Alternative | Why not |
|---|---|---|
| 3c1 | Keep the event History and replay, port the kernel as is (ES-064 Hypothesis A) | Every TS shape pays the kernel port; History would be a second authority beside Durable's documents; recovery would run twice. |
| 3c2 | Extend or fork Pi Durable (Hypothesis B) | Every need has a beside-upstream component; upstream favors extensions and moves fast; a fork is not justified for single-process. |
| 3c3 | Coordinator waits on firings (ES-064 p1 shape) | Cannot be woken by ingress (3a1). |
| 3c4 | Firings produce tokens into the marking themselves | Two writers of the marking; close-before-project would need a second rule. D1 gives it by construction. |
| 3c5 | Fork Pi's monorepo | Carries Pi's build order; Petrus uses only public seams; root scripts are copied instead. |

## 4 Landscape

### 4a Three systems, one process

![System context](assets/context.png)

*Figure 4af1. System context. Source: `assets/context.puml`.*

![One host process, three ownership layers](assets/container.png)

*Figure 4af2. One Hamsterdan host process with three ownership layers. Source: `assets/container.puml`.*

- **4a1** The deployed thing is one long-lived process behind an HTTPS endpoint registered as a GitHub App. Inside it, three layers of ownership: the application (Hamsterdan), the runtime (Petrus packages), the harness (upstream Pi, unmodified, grey in the diagram).
- **4a2** The runtime is the hub: it delivers tokens and calls fold handlers, runs effect tasks and agent arcs, and receives their results. The application declares a net and bindings; it executes nothing itself.
- **4a3** Pi today has no analogue of this layering: `pi-coding-agent` composes `pi-agent-core`, `pi-ai`, `pi-mcp`, `pi-tui` and does not use `pi-durable`.

### 4b Ownership lines

| ID | Concern | Hamsterdan (app) | Petrus (runtime) | Upstream Pi |
|---|---|---|---|---|
| 4b1 | Net definition, token types, pure folds | owns | validates, executes | |
| 4b2 | Enabledness, binding, selection, projection | | owns (`net`, pure) | |
| 4b3 | Marking authority | | owns the document and its single writer per step | stores, keeps rewindable history, forks |
| 4b4 | Firing as a task; occurrence id | | owns (`runtime`) | runs task kinds, abort, ownership |
| 4b5 | Ingress: read and project, derive claim | owns | | |
| 4b6 | Ingress: wake, stage, dedup, order, deliver | | owns | atomic commit |
| 4b7 | Timers | arms through a token | maps arm, cancel, due to sleeping firings | `sleepUntil`, recovery |
| 4b8 | Effects: lookup, fence, do, classify | owns | hands out the operation id; Durable commits intent and outcome | tool tasks, `replay` policy |
| 4b9 | Agents: prompt, tools, structured output | owns | owns binding modes | conversations, inbox, forks, compaction |
| 4b10 | Providers, workspaces, MCP | | | `pi-ai`, `pi-env`, `pi-mcp` |
| 4b11 | Timeline export, net-document | | owns (`document`) | one `seq`, gaps allowed |
| 4b12 | Signature check, GitHub models, publication | owns | | |

- **4b13** Rules: Petrus never calls GitHub, a model provider, or an MCP server. Hamsterdan never touches storage, tasks, or the scheduler; if it needs to, a primitive is missing in Petrus.

## 5 Pi Durable, what a host needs to know

![Pi Durable parts](assets/components.png)

*Figure 5f1. Parts of Pi Durable and who calls whom; spec section numbers in parentheses. Source: `assets/components.puml`.*

### 5a Six things to hold in mind

- **5a1 One Session, one mutation line, one `seq`.** A Session owns conversations, entries, tasks, submissions, and documents (spec 1). One commit is atomic across all of them (invariant 1). `Storage.commit(writes)` returns a `Seq`; sequences strictly increase and may have gaps (spec 10, line 5178). Phases of different tasks run concurrently on the event loop; their commits serialize on the Session line (spec 4, lines 1697-1700). One process opens one storage, by rule.
- **5a2 Documents are Chord operation streams with bases.** `defineDoc` declares kind, scope, history (`latest` or `rewindable`), and fork policy (`initial`, `current`, `asOf`). `tx.doc()` edits a draft; drafts are revoked when the callback settles (invariant 6). A rewindable document answers `snapshotAsOf(at: EntryId)` (spec 3.3, line 1298): rewinds key on entries. The marking lives here.
- **5a3 A task is a durable state machine with checkpoints.** Persisted statuses: `pending`, `running`, `waiting`, `sleeping`, `completing`, `terminal`; `ready` and `blocked` are runtime views. A checkpoint commit keeps the task `running` and the next phase runs in the same invocation (lines 1989-1990, 2008-2010). After a restart, `running` becomes `pending` with `restarts + 1` and the phase reruns from its checkpoint (spec 5.4). A throw faults the task (line 2006); only a crash reruns. Scheduling runs only after `resume()` or a progress call such as `submit` or `abortTask` (lines 744-752).
- **5a4 The effect sandwich.** Commit intent, perform the effect, commit outcome (spec 5.2). External effects never run inside the mutation transaction (invariant 4). After a crash in an intent phase the effect may have happened; the handler retries safely, polls a handle, or records interruption. Durable gives no exactly-once. SQLite commits survive a process crash; the newest commit may be lost on power loss (README "Storage").
- **5a5 Ownership is a tree and abort is bottom-up.** A task is owned by a conversation or a task; `background: true` is a flag on a conversation-owned task. Owner abort marks the owner, aborts owned work first, and runs the owner's abort invocation after its owned work is no longer live (spec 5.4, 5.5). A commit from the run invocation after the abort mark is rejected (`scheduler.ts:2341-2342`). `Conversation.abort()` reaches every live non-background task the conversation owns, including sleeping ones (lines 2140-2146, 2412-2414). A conversation is ownerless or owned by a task (spec 2311-2312; example `03-owned-conversations`); the cascade through that task aborts it (lines 2138-2146). The abort-mark gate is `src/harness/scheduler.ts:2341-2342`.
- **5a6 A conversation is a transcript scope with an inbox.** A run is the turns from an admitted input to the final answer. Submitting to a busy conversation queues in `pi.inbox`: `followUp` (placed when the run answers), `steer` (next turn boundary), or `reject` (`ConversationBusy`). A `write` of only `kind` and `data` is display-only and appends at once; a `write` with `model` enters context at the next boundary (spec 6). `reset` starts a new context head; `compact` writes a summary entry that is the new head marker; older entries stay (spec 8.7). `pi.provider` holds a UUIDv7 provider session id that survives reopen, reset, and compaction; a fork or child gets a fresh one.

![Effect sandwich and restart](assets/commit-and-recovery.png)

*Figure 5af1. The effect sandwich and what a restart reruns. Source: `assets/commit-and-recovery.puml`.*

![Task statuses](assets/task-states.png)

*Figure 5af2. Persisted task statuses and every transition, including the abort invocation. Source: `assets/task-states.puml`.*

![Conversation and run](assets/conversation-states.png)

*Figure 5af3. Conversation idle and busy, run, turn boundary, inbox placement. Source: `assets/conversation-states.puml`.*

### 5b Seams a host uses, and what has none

| ID | Seam | Spec | Use in Petrus |
|---|---|---|---|
| 5b1 | `Harness.open(storage, options, context)` | 2.2, 707-712 | `runtime/src/host.ts` chooses the storage |
| 5b2 | `HarnessOptions.now`, `setTimer`, `onWake` | 2.2, 5.6 | fake clock in tests; host wake |
| 5b3 | `HarnessOptions.conversationCreated(tx, conversation)` | 2.2, 373, 785 | create the marking, staging, and instance documents with the instance conversation |
| 5b4 | `defineExtension({ tasks, tools, sections, hooks })` | 7.1 | coordinator and firing task kinds |
| 5b5 | `defineDoc` | 3.1 | marking (rewindable, fork `asOf`), staging (rewindable), instance |
| 5b6 | `tx.createTask`, `tx.doc`, `tx.append`, `Conversation.commit` | 4, 5.1, 967-968, 1331-1333 | the stage and step commits; a host commit may create a conversation-owned task |
| 5b7 | `abortTask`, `Conversation.abort`, `Submission.abort`, `Submission.wait` | 5.4, 6 | instance abort, arc cancellation, agent await |
| 5b8 | None: ready-task reservation order | 2097 | avoided: the step creates all firings of one step in one commit |
| 5b9 | None: durable wait on a document change or a submission | 5.5 | avoided by D1; agent arcs hold an invocation on `wait()` |

## 6 Runtime behaviors

### 6a One step

![One step](assets/firing-step.png)

*Figure 6af1 (behaviors B1). One step under D1 and D2. Source: `assets/firing-step.puml`.*

- **6a1** The scheduler runs the coordinator at checkpoint `step`. Inside one commit callback, which holds the mutation line, it reads the marking, the staging document, and the instance document; applies every staged batch, outcomes and door tokens, in batch order, and the batch's claim; computes enabled bindings and the selection; runs pure folds inline until none is enabled; consumes the tokens of effect, agent, and timer bindings; creates one firing task per such binding, owned by the instance conversation, with the occurrence id in its input; appends occurrence annotations; marks the staged batches delivered; writes `frozen` when a terminal place is marked and no firing is live; and writes its own terminal outcome (spec 1932-1936: a returned outcome is committed with the callback's writes). Because the callback holds the line, no stage can land between its reads and its writes, so every staged batch is delivered by this step; a stage that lands after it finds the coordinator terminal and creates the next one. The step commit is the coordinator's terminal commit, so at most one non-terminal coordinator exists per instance at any `seq`. A step that finds the instance document `frozen` writes only its terminal outcome.
- **6a2** A firing runs at checkpoint `run`, calls the app handler with the binding and the operation id, and commits one terminal record together with `stage(outcome)`. That stage creates the next coordinator if none is live. Terminal and staged outcome land in one commit, so close-before-project (1b17) holds without a second rule. Grade: intent; p2 scenario projection, assertion 4, showed the property under the p1 shape `[E]`.
- **6a3** Commits serialize per storage (spec 4), so a stage's liveness test and a step's commit cannot interleave. One writer per step is kept so that step order and annotations have one origin.
- **6a4** Selection is a pure function in `net`: `select(bindings, policyState, now?)` with a declared tie-break (transition order in the definition, then token order in the place). The coordinator is its only caller and passes `now()` when the policy needs time. Given the same inputs, including `now()`, two coordinators select the same bindings.
- **6a5** Result variants for effect, agent, and timer arcs are declared in the net definition per transition and routed by color, as Hamsterdan's gates do today; a `Failed` occurrence projects the failure variant its transition declares.

### 6b Ingress

![Ingress](assets/ingress.png)

*Figure 6bf1 (behaviors B2). Stage then deliver. Source: `assets/ingress.puml`.*

- **6b0** An instance is created by the application host: `openInstance(definition)` creates the instance conversation and, through `conversationCreated`, the marking, staging, and instance documents in one commit. The mapping from an external subject to an instance and to a storage is application-owned; for Hamsterdan the subject `github:{installation}:{repository}:pr:{number}` maps to one instance, in one storage per PR under the default for Q2.
- **6b1** A wake source (signed webhook, a sleeping poll firing, an operator) reaches the app edge. The edge reads the external source again, projects the snapshot into an ordered batch of typed door tokens, and derives the authority claim (for Hamsterdan: phase, incarnation, head, base, policy).
- **6b2** `stage(instance, key, batch, claim)` is one commit: read the staging document; if the key is present, append nothing; else append the batch and claim. In both branches, if any batch is undelivered, read the coordinator task id from the instance document and that task's record; absent or terminal counts as none, so create one and record its id. The duplicate branch runs the liveness test too, so a redelivered webhook or a repeated poll wakes an instance whose coordinator faulted (9i). A stage that lands while a coordinator is reserved but has not yet entered its callback sees it `running` and creates nothing; the callback then reads that batch. A stage on a `frozen` instance returns receipt `frozen` and writes nothing. The key is a delivery id for webhooks and a digest of the snapshot for polls, so a webhook and a poll of the same fact dedupe each other.
- **6b3** Deliver is the next step. A crash between stage and step leaves the coordinator pending; it reruns and reads the staged batch; the source is not read again. Hamsterdan v5 has the same two-commit shape in `ingress.py:353-392` and `application.py:237-262`, replaying on redelivery only.

### 6c Agent arcs

![Agent arc](assets/conversation-arc.png)

*Figure 6cf1 (behaviors B3). An agent arc with three binding modes. Source: `assets/conversation-arc.puml`.*

- **6c1** The step consumes a handle token and an event token and creates the firing. In `run` the firing creates, forks, or addresses a conversation according to the binding mode, commits checkpoint `await` with the conversation id, then submits the input with `requestId = occurrence id` and `whenBusy: "reject"`, and holds an invocation on `Submission.wait()`. After a crash the phase reruns; `submit` with the same `requestId` returns the existing submission and the phase waits again.
- **6c2** The conversation's entries append to the same storage, in the same `seq` order as the net's annotations. On settlement the firing commits terminal plus `stage(outcome)`; the next step projects the handle token back and the result token into the net.
- **6c3** A long-lived conversation is ownerless and outlives firings; the net serializes it by holding one handle token per conversation, so Durable's own inbox is not used for ordering. A `fresh` conversation is owned by its firing and is aborted with it. `steer` is reserved for urgent context; a `write` with `model` carries context the model should see at the next boundary.

### 6d Abort and recovery

- **6d0** The `[E]` grades in this section come from probes that ran under the p1 shape (coordinator waits); the mechanisms they test (task reruns, rejected late commits, sleep across a kill, the abort cascade) do not depend on that shape, and probe p4 (10a) repeats them under D1.

![Abort and recovery](assets/abort-and-recovery.png)

*Figure 6df1 (behaviors B4 abort, B5a to B5d kill points). Source: `assets/abort-and-recovery.puml`.*

- **6d1 Abort.** Instance abort is a host operation with two parts, in this order: a freeze commit that writes `frozen` to the instance document, then `Conversation.abort()` on the instance conversation. Once `frozen` is committed, every later stage returns `frozen` and creates nothing, and every coordinator that runs writes only its terminal outcome (6a1, 6b2); so no new coordinator can appear between the two parts. The abort marks every live non-background task the instance owns, including a coordinator, and returns after they are terminal; a firing in an external call has its late commit rejected. One step commit may still land: a commit already queued on the Session line before the freeze commit (lines 2160-2161; a commit submitted after an abort mark is rejected, 5a5). That step projects what was staged before it. So at most that one queued step projects after an instance abort; everything staged later stays unprojected, state `Lost` in 6e (p3 scenario B, assertion 7 `[E]`), and every aborted arc is `Lost` too.
- **6d1a Firing-level abort.** An operator may abort one arc (`abortTask` on its firing) while the instance continues. The firing's abort invocation commits terminal `aborted` plus `stage(outcome: aborted)`; the next step applies the transition's declared policy: `restore` produces the consumed tokens back, `lose` produces nothing. Default: `lose`. A transition without an abort policy is `lose`. There is no `compensate` policy.
- **6d2 Kill point 1.** Before the step commit: the coordinator is pending at `step`; it reruns from the committed marking; nothing was consumed.
- **6d3 Kill point 2.** After a firing's effect, before its commit: the firing is pending at `run` with `restarts = 1`; the effect happens a second time (p2 assertion 5 `[E]`); the app's lookup-first and fence make it a no-op; consumption was not repeated (p2 assertion 6 `[E]`).
- **6d4 Kill point 3.** After firings are terminal and staged, before the next step: the coordinator reruns the step from the staged outcomes; no firing reruns (p2 scenario projection `[E]`).
- **6d5 Kill point 4.** While a timer firing sleeps: it is `sleeping` with `until` and checkpoint `due`; it wakes at `until` and runs `due`, not `run` (p2 scenario sleep `[E]`; the phase was then named `deliver`).

### 6e State machines

![Occurrence states](assets/occurrence-states.png)

*Figure 6ef1 (behaviors S1). One occurrence from fired to projected or lost. Source: `assets/occurrence-states.puml`.*

![Instance states](assets/instance-states.png)

*Figure 6ef2 (behaviors S2). One instance from open through quiescent, stepping, sleeping, terminal or aborted, to frozen. Source: `assets/instance-states.puml`.*

- **6e1** An occurrence is `Fired` by the step commit; becomes `Completed`, `Failed` (outcome `failed` or `faulted`), or `Aborted` by its task's terminal record; is `Projected` by the next step (for an aborted arc with policy `restore`, the step produces the consumed tokens back); or is `Lost` when the instance was aborted before that step (from `Completed`, `Failed`, or `Aborted`), or when the aborted arc's policy is `lose` or undeclared.
- **6e2** An instance is `Open` once its documents are committed; `Quiescent` when no coordinator and no firing is live, `Stepping` while a coordinator runs or firings are staging outcomes, `Sleeping` when only timer or agent arcs are live. It becomes `Terminal` when a terminal place is marked, and `Frozen` by the step that finds it terminal with no live firing. It becomes `Aborted` by the host's abort sequence (freeze commit, then `Conversation.abort()`) from `Open`, `Quiescent`, `Stepping`, or `Sleeping`, and `Frozen` once every owned task is terminal (6d1). A frozen instance rejects later stages and keeps its rewindable marking readable; a fork of the instance conversation at an entry with document policy `asOf` starts a new instance there.

## 7 Packages

![Packages](assets/packages.png)

*Figure 7f1. Packages and allowed dependencies. Source: `assets/packages.puml`.*

### 7a Repository and conventions

- **7a1** `petrus` is its own repository; Pi packages are dependencies pinned to one exact version, bumped together, one CHANGELOG line per bump. Root files follow Pi's root at `bdd9f03`: `package.json` with workspaces and a `cd`-chain build, `tsconfig.base.json` (ES2024, Node16, strict, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `.ts` imports), a `noEmit` root `tsconfig.json` with `paths`, `vitest.base.ts` with aliases, `biome.json` (tabs, width 3, line 120), `test.sh`, and `scripts/` with `biome-check`, `check-pinned-deps`, `check-runtime-deps`, `check-ts-relative-imports`, `check-entry-graphs` as `.mjs`. `AGENTS.md` adopts Pi's rules: no `any`, no inline imports, inline one-call helpers, no back-compat unless asked. TypeBox is the `typebox` package, pinned 1.3.27, as in `durable/package.json:153`.
- **7a2** Each package has `package.json` (`type: module`, `exports` with `source`, `types`, `import`, `files: dist`, `sideEffects: false`, `engines.node >=22.19.0`), `tsconfig.build.json`, `vitest.config.ts` with `resolve.conditions: ["source"]` and a self-alias, `README.md` with a TOC, `CHANGELOG.md` in Pi's format, `docs/spec.md`, `src/`, `src/testing/`, flat `test/*.test.ts`, `test/examples/NN-name.ts`.
- **7a3** The package scope `@petrus/*` is a deliberate deviation from `@earendil-works/pi-<name>`.

### 7b Packages and dependency rules

| ID | Package | Owns | May import | Size `[R]` |
|---|---|---|---|---|
| 7b1 | `net` | net-definition v3 as TypeBox, marking, enabledness, binding, selection policy, projection, occurrence record; pure, no I/O, no clock | `typebox` | about 2,500 |
| 7b2 | `runtime` | `openPetrus`, the extension, documents (marking, staging, instance), `stage`, the coordinator task kind (one phase, `step`), the firing task kind (`run`, `await`, `due`; the `await` phase body is supplied by `agent`), timers, effects, annotations, abort and freeze, operator commands (refire an occurrence, remove a staged batch, freeze), the `World` test kit with checkers and DST scenarios | `net`, `document`, `pi-durable`, `typebox` | about 2,500 |
| 7b3 | `document` | net-document v1 export and parse, lineage, timeline scan over one `seq` with gaps allowed | `net`, `typebox`, `pi-durable` (`Storage`, `Seq` only; review-enforced) | about 800 |
| 7b4 | `agent` | the `await` phase body for agent arcs, the three binding modes, the `deliver_token` tool, `pi-env` workspaces, a faux-model test kit | `runtime`, `net`, `pi-durable`, `pi-ai`, `pi-env`, `typebox` | about 800 |
| 7b5 | `hamsterdan` | contracts, the nine loops, the GitHub edge (webhook, read, project, poll), effects (publish, rerun, git), agent bindings, `main.ts` | the four above, `pi-durable` (SQLite storage entry), `pi-mcp`, `typebox`, `@octokit/*` | about 9,400 |
| 7b6 | `cli` (later) | run, inspect, export, fork `--as-of` | `runtime`, `document` | about 1,000 |

- **7b7** `check-runtime-deps.mjs` enforces what each `package.json` declares; symbol-level limits are review-enforced. The storage layout (document kinds `petrus.marking`, `petrus.staging`, `petrus.instance`; entry kind `petrus.occurrence`) is owned by `runtime/docs/spec.md`.
- **7b8** Testing: `net` has pure unit tests, spec fixtures exported as conformance, and seeded generators (Pi has no property-testing library). `runtime` reuses Durable's storage conformance, runs DST worlds over `MemoryStorage` with a fake clock and scripted effects, and recovery tests with a SQLite child process and SIGKILL markers (ports of ES-064 p2 and p3). `agent` scripts a faux model from literal `AssistantMessage` values, as Pi does. `hamsterdan` runs its eleven semantic journeys over the runtime `World`.
- **7b9** Petrus specs move: net-definition v3 to `net/docs/spec.md`; net-document v1 unchanged to `document/docs/spec.md`; firing semantics and handler contract rewritten as v2 across `net` and `runtime`; event History and golden traces retire; observation and simulation HTTP protocols wait for `cli`.

### 7c The runtime package tree

- **7c1** One line per file:

```text
runtime/src/
├── index.ts
├── types.ts          InstanceRecord, StepReceipt, StagedBatch, Claim, OperationId (= OccurrenceId)
├── host.ts           openPetrus(storage, options); openInstance(definition | NetDocument)
├── extension.ts      defineExtension: the two task kinds, no tools
├── documents.ts      marking (rewindable, fork asOf), staging (rewindable), instance (status, coordinator task id)
├── stage.ts          stage(instance, key, batch, claim): dedup, append, create a coordinator if none is live
├── coordinator.ts    task kind petrus.coordinator, one phase step (6a1); reads inside the callback; writes frozen on terminal; outcome only when frozen
├── firing.ts         task kind petrus.firing: run, await, due; terminal + stage in one commit
├── timers.ts         arm = sleepUntil; cancel = abortTask; due = staged batch
├── effects.ts        EffectBinding: (operationId, input, signal) -> declared variant
├── annotations.ts    entries of kind petrus.occurrence
├── abort.ts          instance abort: freeze commit, then Conversation.abort(); firing-level policy restore | lose
├── operator.ts       refire an occurrence under its operation id; remove a staged batch; freeze
├── errors.ts
└── testing/          World (MemoryStorage, fake clock, scripted effects), checkers, DST scenarios
```

- **7c2** The full trees for every package are in the packages lane note (12d).
- **7c3** Retention: delivered batches stay in the rewindable staging document; a later edition decides pruning (open item 03-expand 1h).

## 8 Hamsterdan v6

![Loops](assets/loops.png)

*Figure 8f1. The nine loops and the facts they mail; each loop names the arcs it binds. Source: `assets/loops.puml`.*

![One PR end to end](assets/pr-end-to-end.png)

*Figure 8f2. One PR from first push to close; every outcome returns as terminal plus stage before the next step. Source: `assets/pr-end-to-end.puml`.*

### 8a What stays

- **8a1** One concern per loop, one baton per loop, mailed facts only, no guards, no read arcs (v5 `topology.py:3-15`).
- **8a2** `life` as the admission hub: incarnation bumps on a new head, draft and ready transitions, close fan-out to seven loops, provisional head after a push.
- **8a3** The eight world touches and their application identities (`review:{subject}:{head}:i{inc}`, `findings:{head}:i{inc}`, `rerun:{lineage}:{fp}`, `push:{rid}:{head}:i{inc}`, `reply:{comment_id}`, `dash:{digest}`, `reminder:{timer_id}`, `ready:{head}:i{inc}`), now data in the binding, used by the app effect for lookup-first; the runtime's operation id is the occurrence id.
- **8a4** Lookup-first, fence against the current claim, classify into declared variants: app code.
- **8a5** The startup rule: no effect arc except `dash.publish` fires before the first board comment landed; an inhibit place seeded in the initial marking and consumed once by the first `DashLanded` fold.
- **8a6** Readiness as a two-step edge with loop-internal inhibit arcs; post-close drain transitions for intra-net late mail.
- **8a7** A2 recovery doors in v5 let an operator reissue a blocked or faulted effect under its identity; in v6 that is the runtime's refire command (7b2).

### 8b What the runtime takes over

| ID | v5 mechanism | v5 lines | v6 |
|---|---|---|---|
| 8b1 | Timer protocol (`TimerCommand`, `TimerCommandApplied`, `TimerDue`, five-state clock, `V5TimerStore`, settle loop) | 927 host + part of `reminders.py` | A timer arc: `sleepUntil(due, { phase: "due" })`; `due` commits terminal plus `stage(TimerDue)`; cancel is `abortTask`. Two doors and two token types disappear. |
| 8b2 | Ingress manifest store, authority grant, custody `Deferred` and `Wake` variants, `unstaged_custody` port | about 800 host + variants | Runtime stage then deliver; the claim is committed with the batch; `RoundDeferred`, `RoundWake`, `ADeferred`, `AWake` and their doors disappear; `PublicationDeferred` and `DashDeferred` stay because they mean a draft PR (1b22). |
| 8b3 | Legacy `facts` mailbox and nine `migrate_*` transitions | part of `readiness.py` | None; v6 starts from a new initial marking. |
| 8b4 | A2 recovery doors and retained requests | spread over loops | Reduced: the request is the firing task's input; recovery is a runtime command "refire the occurrence under the same operation id". |
| 8b5 | Review request freeze store | 361 host | The task input, frozen by the step commit. |
| 8b6 | Agent route store | 481 host | Task ownership; no route table. |
| 8b7 | Wake index, settle loop, locks | 165 + about 400 host | No coordinator is live between steps; every input is a stage commit. |
| 8b8 | Export join of History, inbox rows, transcripts | 1,089 host | `document` scans one `seq`. |
| 8b9 | Instance-level terminal | none in v5 | `life.done` marked by a final fold after every loop's `end` and, pending 11e, the conversation loop's idle baton; the step that finds `life.done` and no live firing freezes the instance; stages after the freeze are rejected. Decision 11e. |

### 8c Agent bindings

| ID | Agent | v5 | v6 binding | Why |
|---|---|---|---|---|
| 8c1 | Review | fresh run per round; prior findings re-sent | `fresh` per round; `fork` of the PR conversation as an option | A round judges the head on its own; prior findings are data. |
| 8c2 | Conversation | one-shot host call per comment; context rebuilt from net places; the model is an input-output box; replies concurrent | `continue` on one ownerless conversation per PR; each comment an input with entry kind `github.comment`; board facts and findings as a `write` with `model`; one intent as structured output; `whenBusy: "reject"` behind a handle token | The conversation keeps the PR's history itself. Behavior change: comments on one PR are classified one at a time; replies still publish concurrently. |
| 8c3 | Coding | fresh run, credential-free payload | `fresh`, owned by the firing, `pi-env` workspace | Unchanged; the firing's abort takes the workspace down. |

### 8d Size

- **8d1** Measured at `e804c02`: `src/hamsterdan` 25,906 lines: host 12,934 (of which `host/testing` 3,624), readiness 4,787, github_app 2,961, contracts 2,289, agents 1,164, testing 499, `operator.py` 1,269.
- **8d2** v6 estimate `[R]`: net about 4,300, contracts about 2,000, edge and effects about 2,500, agent bindings about 400, `main.ts` under 200: about 9,400, with no durability code. `host/testing` becomes `journeys.test.ts` over the runtime `World`.

## 9 Traces

| ID | Situation | What happens | Grade |
|---|---|---|---|
| 9a | Webhook while quiescent | Edge reads GitHub, stages a batch with the delivery id; the stage creates a coordinator; the step applies door tokens, folds inline, creates effect firings; firings stage outcomes; the next step projects them. | intent over `[D]` |
| 9b | Duplicate webhook delivery | Stage finds the key present; no write; receipt `duplicate`. | intent |
| 9c | Poll finds the same fact a webhook already staged | Same digest key; no-op. | intent |
| 9d | Timer due while a step runs | The `due` phase's stage commit waits on the Session line behind the step commit; it then finds the coordinator terminal and creates the next one, which projects the due token. If the stage lands before the step's callback, that callback reads it. | intent; p4 |
| 9e | Comment arrives while the PR conversation is answering | The handle token is held, so the conversation arc is not enabled; the comment waits in the net as a `CommentSeen` token; next step after the handle returns fires it. The model never sees two comments at once. | intent |
| 9f | Kill after an effect, before its commit | The firing reruns `run`; the effect repeats; the app's lookup-first finds the comment and returns the same outcome; consumption is not repeated. | `[E]` p2, under the p1 shape |
| 9g | Kill after a firing's terminal commit, before the next step | The coordinator is pending; it reruns and projects the staged outcome; the handler does not rerun. | `[E]` p2, under the p1 shape |
| 9h | Kill while a reminder sleeps | The firing is `sleeping` with `until`; it wakes at `until` into `due`. | `[E]` p2, under the p1 shape |
| 9i | A coordinator phase throws | The coordinator is `faulted`; the next stage, including a duplicate delivery or a repeated poll, sees no live coordinator and creates one; the failing batch is still staged, so the fault repeats until the cause is fixed or the batch is removed with the operator command (7b2). | intent; p4 |
| 9j | Operator aborts the instance during a review | Freeze commit, then `Conversation.abort()`: the review firing's late commit is rejected; the review conversation (fresh, owned) is aborted; a firing that had completed stays staged and `Lost`. | `[E]` p3 for the cascade, under the p1 shape; intent for the freeze |
| 9k | Operator wants to replay from before a bad head | Fork the instance conversation at the entry before that head with document policy `asOf`; the fork is a new instance with the old marking. | `[D]` README "More Conversations and Forks" |
| 9l | PR closed | Edge stages `[close]` with claim `terminal`; `life.admit_close` mails `CloseFact`; each loop ends; `life.done`; the step that finds no live firing freezes the instance; later stages are rejected. A new comment's stage returns `frozen`. Under the default for 11e the host then submits the question to the ownerless PR conversation directly and publishes the reply itself, outside the net and without an operation id; how the host serializes that conversation once the handle token is gone is part of 11e. | intent |

## 10 Implementation sequence and verification

| ID | Step | Depends on | Verified by |
|---|---|---|---|
| 10a | Probe p4 for D1 under `/tmp`: host commit creates a conversation-owned coordinator; two stages racing; a stage racing a running step (delivered by the step's callback or by the stage's own coordinator, never lost); a faulted coordinator followed by a stage; annotations as entries versus a `log` field; a firing's terminal commit creates the next coordinator; `Conversation.abort()` reaches a sleeping firing | nothing | the six assertions hold against `bdd9f03` with `MemoryStorage` and a fake clock |
| 10b | Repository scaffold: root files, scripts, CI, `net` package skeleton | 10a, decision 11a | `npm run check` green on an empty `net` |
| 10c | `net`: definition, marking, enabled, binding, selection, projection, fixtures, conformance | 10b | spec fixtures as tests; marking laws |
| 10d | `runtime`: documents, stage, coordinator, firing, timers, effects, annotations, abort, `World` | 10c | DST worlds; recovery with SIGKILL markers; ports of p1 to p3 pass |
| 10e | `document`: export, parse, lineage, timeline | 10d | net-document v1 goldens kept |
| 10f | `agent`: three bindings, `deliver_token`, workspaces | 10d | faux-model scripts; abort while queued and while running; reopen with a queued submission |
| 10g | `hamsterdan`: contracts, loops, edge, effects, bindings, `main.ts` | 10e, 10f | per-loop pure tests; eleven journeys over `World`; one journey with SIGKILL; one real PR |
| 10h | `cli` | 10e | later |

- **10i** Acceptance for the runtime as a whole: every consecutive marking version is one legal firing (checker); a firing is terminal before its tokens exist (checker); at most one non-terminal coordinator per instance at any `seq` (checker); the four kill points of 6d behave as traced; ES-064 p1 to p3 assertions hold under the D1 shape.

## 11 Open decisions

| ID | Decision | Default | What resolves it |
|---|---|---|---|
| 11a | Q1 Repository: own `petrus` repo with `@petrus/*` versus inside a Pi fork | own repository | Navigator |
| 11b | Q2 One storage per PR versus one per installation for Hamsterdan | per PR, as v5 | Navigator; export and operator needs |
| 11c | Q3 Is one storage with two record families (entries and documents) "one log"? | yes; occurrence annotations are entries, the marking is a document | Navigator |
| 11d | Q4 Net DSL as TypeScript code (typed tokens, functions) versus net-definition JSON with handlers bound by name | code, validated into a definition | Navigator; `net` package design |
| 11e | Q5 and 8b9: which Hamsterdan agent remembers the whole PR; what happens to questions after `life.done`, who publishes the reply, and who serializes the conversation without the handle token | the conversation agent remembers; after the freeze the net is closed and the host answers questions by submitting to the ownerless PR conversation directly | Navigator |
| 11f | Occurrence annotations as entries versus a `log` field inside the marking document (p1 used the field) | entries | probe p4 or the first implementation |
| 11g | Where staged batches live: a rewindable document per instance versus entries with a kind | document | the first implementation |
| 11h | Dashboard as a loop versus a document watch | loop | after `document` exists |

## 12 Sources

- **12a** Reconciliation record: [revisions](revisions.md), [additions](additions.md), [continuities](continuities.md).
- **12b** Lane notes with review records: `../01-expand/landscape/landscape.md`, `../01-expand/pi-durable-anatomy/anatomy.md`, `../01-expand/behaviors/behaviors.md`, `../01-expand/packages/packages.md`, `../01-expand/hamsterdan/hamsterdan.md`; each lane's `reviews/round-1.md`.
- **12c** Evidence: `../01-expand/pi-durable-anatomy/evidence/anatomy-research.md`; `../01-expand/hamsterdan/evidence/v5-net-inventory.md`, `host-inventory.md`, `wc.txt`.
- **12d** Full package trees: `../01-expand/packages/packages.md` section 1c.
- **12e** Petrus ES-064: `/Users/henrique/me/open-source/petrus/docs/project/exploration/es-064-petrus-as-pi-durable-host/` (index, six artifacts, probes p1 to p3 with reports and logs).
- **12f** Pi Durable at `bdd9f03`: `/Users/henrique/.cache/checkouts/github.com/earendil-works/pi/packages/durable/` (`README.md`, `docs/spec.md`, `src/`, `test/examples/`).
- **12g** Hamsterdan at `e804c02`: `/Users/henrique/me/open-source/hamsterdan/`.
- **12h** Diagram sources and renders: `assets/`.
