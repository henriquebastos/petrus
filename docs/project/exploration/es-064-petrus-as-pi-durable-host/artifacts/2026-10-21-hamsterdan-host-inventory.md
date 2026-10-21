# Hamsterdan host inventory (read-only, 2026-10-21)

Scope: `/Users/henrique/me/open-source/hamsterdan`, `src/hamsterdan` only. Line counts are `wc -l`.
Net counts come from one `build_net_v5()` call: 111 places, 141 transitions, 8 Activity gates, 11 no-input doors.
Markers: [D] read in code, [R] inferred. Paths are relative to `src/hamsterdan/`.

Question answered: which responsibilities the host carries because the Petrus Engine (one-instance Net + JSONL History + Motus Dispatch) does not carry them.

## 1. Ingress: GitHub webhook to Net token

Two stores sit in front of the Engine, both SQLite, both host-owned.

**Layer A, `github_app/webhooks.py` (416 lines), `WebhookCustody`.** GitHub-specific.
- Signature: HMAC sha256 over the raw body against `x-hub-signature-256`; content-length, size, content-type, header-length checks first (`webhooks.py:162-183`).
- Dedup key: `x-github-delivery` UUID, canonicalised, `inbox.delivery_id PRIMARY KEY`; a second insert returns `Receipt(..., "duplicate")` (`webhooks.py:152-156`, `190-196`).
- Parse into one `Observation` (installation, repo, PR number, comment fields) (`webhooks.py:206-247`).
- Schema `inbox(delivery_id, event, observation, status pending|terminal|failed, attempts, reason, error_class, next_attempt_at)` with WAL (`webhooks.py:150-160`). Survives restart; rows stay `pending` until acknowledged (`webhooks.py:342-347`), retry with backoff and attempt budget (`webhooks.py:349-368`), operator requeue (`webhooks.py:400-413`).
- Ordering: `eligible()` admits a delivery only when it is the earliest pending row for its PR subject and its `next_attempt_at` is due (`webhooks.py:315-340`). Generic FIFO-per-subject.

**Layer B, `host/v5/ingress.py` (912 lines), `V5IngressNormalizer` + `V5IngressStore`.** Mixed.
- Normaliser reads current provider truth (PR snapshot, policy, human review, workflow runs) and projects it into typed door values: `on_close` alone, or `on_head`, `on_draft|on_ready`, `on_human`, optional `on_runs`, optional `on_comment` (`ingress.py:177-256`). GitHub-specific. Note: the webhook payload itself is only a wake hint; the token content is a fresh GitHub read [D] (`ingress.py:186`, `service.py:402-418`).
- `_DOOR_ORDER` fixes the delivery order of doors inside one batch: head 0, lifecycle 1, human 2, runs 3, comment 4 (`ingress.py:36-44`); `_validate_values` rejects any other order or incomplete batch (`ingress.py:754-800`). Generic idea (ordered multi-token batch), Hamsterdan-specific content.
- Token identity: `github-delivery:{uuid}:{door}` for webhooks (`ingress.py:171-172`, `744`), `host-reconcile:{subject}:{revision}:{digest}` for reconciliation (`ingress.py:436`). The Engine's identified delivery is the only Net-side dedup (`runtime.py:232-237`; topology docstring `topology.py:14-16`).
- Schema (`ingress.py:272-305`): `v5_ingress_manifests(delivery_id PK, subject, revision, topology, schema_version, entries, UNIQUE(subject,revision))`; `v5_authority_grants(subject PK, phase, incarnation, head, base, policy, revision, source_kind, source_id)`; `v5_reconciliation_manifests(source_id PK, subject, revision, digest, ...)`. Manifest and grant commit in one `BEGIN IMMEDIATE` transaction before any Engine delivery (`ingress.py:259-266`, `353-393`). Survives crash between normalisation and delivery: replay reads the frozen manifest, not GitHub again (`application.py:235-250`).
- Authority grant: `_reduce` folds the batch into `CurrentClaim(phase, incarnation, head, base, policy)`; a new head while running bumps `incarnation`; draft -> quiescent; ready -> running with bump; close -> terminal (`ingress.py:702-727`, `claim.py:21-29`). The grant is "host-before-net": the host knows the current authority before the Net folds it (`claim.py:1-11`).
- Reconciliation produces the same door tokens without a webhook: `project_reconciliation()` (`ingress.py:174-175`), `stage_reconciliation` skips when the projection digest is unchanged or custody is pending (`ingress.py:412-456`), and `application.reconcile` delivers it (`application.py:390-409`). Triggers: startup `sweep("startup")`, periodic sweep over `applications/*/*/*/history.jsonl`, and runnable wakes (`service.py:370-400`, `495-507`, `779-796`). Watched-author filter for new unbound subjects (`service.py:653-679`).

Accepted-vs-folded checks against History (`runtime.py:249-284`) and the manifest-then-fold loop (`application.py:265-269`, `runtime.py:286-308`) are generic replay-after-restart logic.

Generic: dedup by source id, per-subject FIFO, retry/backoff, frozen manifest replay, identified delivery, ordered batch. GitHub-specific: signature, header parsing, projection content, policy digest, approvals math, run fingerprint.

## 2. Timers

`host/v5/timers.py` (927 lines), `V5TimerStore`, one SQLite file per PR subject.
- Schema: `v5_timer_meta(schema_version, topology, subject, last_generation)`, `v5_timer_operations(operation PK, generation, command_json, result_json, ack_identity, ack_delivered)`, `v5_timers(timer_id PK, incarnation, sequence, head, due_at_us, arm_operation, state armed|superseded|cancelled|matured...)` (`timers.py:35-75`, `266-322`).
- Arm/cancel: the Net emits one persistent `TimerCommand` token (`reminders.py:1-8`, `rem.p.commands` `reminders.py:311`); the host reads it (`runtime.py:421-428`), `apply()` is idempotent by operation and checks contiguous generation, arms a new row and supersedes the old armed row, or cancels (`timers.py:402-470`); the result `TimerCommandApplied` is delivered back through `on_timer_command_applied` with identity `ack_identity` (`application.py:417-420`, `reminders.py:326`).
- Due: `claim_due()` selects a matured armed row and marks it; `TimerDue` goes through `on_timer` with `maturity_identity(timer_id, due_at)` (`timers.py:552-619`, `application.py:424-430`, `reminders.py:325`). `next_due()` feeds the `RunnableIndex` so the host wakes the Instance (`application.py:431`, `service.py:650-651`, `runnable.py:108-123`).
- Recovery: on open, the store is rebuilt or reconciled from History facts; an unacknowledged arm with no file fails closed; corrupt files are quarantined (`timers.py:170-245`, `809-917`). About 420 lines of the file are validation/rebuild [D].
- Why host-owned: the Engine has no clock and no durable wait; the Net can only express intent as a token, so the host must hold wall-clock state and re-inject maturity as identified ingress [D] (`reminders.py:1-8`). Generic.

## 3. Per-PR Engine custody

- One Engine + one `history.jsonl` per subject `github:{inst}:{repo}:pr:{n}` under `applications/{inst}/{repo}/{n}/` (`runtime.py:152-230`, `service.py:375-385`). Root binding file labels topology `v5` and fails closed otherwise (`host/binding.py` 207 lines, `application.py:185-194`).
- Activation: `HostService._activate_instance` resolves the app, takes a per-key lock, applies eligible custody rows in order, optionally reconciles, then `settle()` (`service.py:681-777`). `settle()` loops drain -> deferred wakes -> timer ack -> timer command -> timer due until an external wait (`application.py:411-433`).
- Recovery after an Engine exception: reload from History, never infer absence (`runtime.py:232-247`, `297-307`, `310-325`).
- Current authority: `current_claim()` compares a fresh GitHub read with the stored grant and raises if they differ (`application.py:196-207`). `_publisher_fence` compares the Activity's recorded claim in History (`active_claim`, `runtime.py:370-402`) with the fresh claim right before the HTTP call (`application.py:209-219`, called from `effects.py:130`).
- External operation identity: each effect carries a stable operation string from the Net (`reply:{comment_id}` `conversation.py:16-17`; `findings:{head}:i{inc}` `review.py:109`; `reminder:{timer_id}` `gates.py:258`; mutation `op_key` `mutation.py:132-133`). Agent runs derive `pi:sha256(operation\0attempt)` (`pi.py:321`).
- Gate code size: `host/v5/gates.py` 490 lines (5 comment gates; each: lookup-first, fence, classify into typed terminals, `gates.py:1-32`, `206-490`); `host/v5/mutation.py` 283 lines (reconcile -> claim -> agent -> re-claim -> publish with exact ref CAS -> reconcile on CAS loss, `mutation.py:131-224`); `host/v5/review.py` 361 lines (request custody store + deferred/moved/unable classification, `review.py:86-166`, `194-271`); `host/v5/rerun.py` 171 lines. Sum of host-side gate/fence code: 1,305 lines. The fence loop in each gate is ~10-20 lines; the rest is outcome classification [D].
- Durable publication Activities (`reply_gate`, `dash_gate`, `announce_gate`) go through a Motus `LocalDispatch` queue and `Worker`; the other five are inline identified (`gating.py:56-58`, `runtime.py:166-176`, `210-224`). Agent route custody is another SQLite store, `AgentRouteStore` (`host/agenticus.py` 481 lines, `167-318`), settled by scanning History for terminal Activities (`runtime.py:327-365`).
- Wake hints: `RunnableIndex` SQLite `wakes(instance, kind, identity, due_at)` (`host/runnable.py` 165 lines) drives `run_due` and `pump` (`service.py:509-540`, `779-796`).

## 4. Agents

- Protocol (`agents/protocol.py` 547 lines): three request/result pairs; every call takes `operation`, `attempt`, `is_current` (`protocol.py:212-240`). Requests are self-contained snapshots: `ReviewRequest.prior_findings/prior_comments/prior_replies/applied_changes` (`protocol.py:118-133`), `ConversationRequest.comment_context/dashboard/gates/findings/allowed_intents` (`protocol.py:148-160`). No session or transcript field exists [D].
- Pi runner (`agents/pi.py` 578 lines): every run is fresh. `EpisodeId`/`TurnId` derive from the operation id, one prompt, one workspace archive, one turn (`pi.py:372-384`). `_wait` polls, cancels on `is_current()` false ("stale-authority") or timeout (`pi.py:498-530`). No continuation, follow-up, or steer path exists [D]; `PI_CONTINUATION_CAPABILITIES` is imported in `host/agenticus.py:22` but the runner does not use it [R].
- Conversation is managed outside the model. The host builds the context each time from the Net marking: `conversation_context()` reads `dash.memory` and `review.memory` places before the comment folds (`runtime.py:454-469`), `_classify` builds the `ConversationRequest` and calls `converse` once (`application.py:271-323`). The agent returns one intent; the host turns it into a `CommentSeen` token in the manifest (`application.py:302-323`). Conversation state lives in Net places: `conv.memory` baton `ConvMemory(served, pending, blocked, faulted)` keyed by reply id (`conversation.py:331-334`, `256-266`); the reply text goes out through `reply_gate` with identity `reply:{id}` (`gates.py:226-246`).
- Review rounds: Net opens one `RoundOpen` per admitted head with `prior_findings` from `review.memory` and holds the baton (`review.py:140-160`); host composes `ReviewRequest`, stores it by `(operation, attempt)` in `V5ReviewRequestStore` so a retry reuses the same request (`review.py:86-166`, `203-226`); `RoundDeferred`/`RoundWake` reissue with `attempt+1` (`review.py:206-232`, `runtime.py:477-542`).
- Mutation: agent produces a diff in a credential-free workspace; host publishes commit via App Git objects and exact ref CAS (`mutation.py:131-224`, `host/git_publish.py` 472 lines, `353-363`).
- Agent runs are Petrus Agenticus `PiA2RuntimeHost` operations (`pi.py:16-18`), so the agent runtime is also a Petrus concept; the host only maps protocol to it.

## 5. GitHub effects

`github_app/effects.py` (776 lines), `CommentPublisher`.
- Identity: HTML marker `<!-- hamsterdan:{kind} operation={op} head={head} -->` appended to the body; kinds `conversation|finding|readiness|reminder` (`effects.py:28-30`, `80-84`). Dashboard uses a single fixed marker and is upserted (`effects.py:254-308`).
- Lookup-first: `_find(marker)` over the bot's own comments before any POST; after a boundary error or an unproven 201, `_recover` searches again (`effects.py:112-169`). Operation-scoped search across heads for reply and reminder (`effects.py:171-230`).
- Fence: `self.fence(...)` is called right before each POST attempt, bound to `_publisher_fence` (`effects.py:130`, `application.py:209-219`).
- Payload collision raises `ValueError` -> gate `Fault`; boundary exhaustion -> gate `Blocked` (`effects.py:127-129`, `gates.py:14-23`).
- Git publication: tree/commit via App API, then GraphQL compare-and-swap on the ref with expected head (`git_publish.py:82-181`, `353-363`); reconciliation walks first-parent PR history for a prior operation (`git_publish.py:183-276`).
- "Hamsterdan never merges": there is no merge call in `github_app` or `host` [D]; the readiness announcement text says humans keep merge authority (`gates.py:89`, `readiness.py:5`).
- GitHub-specific: everything here. Generic shape: external effect = (operation id, lookup, fence, do, classify).

## 6. Topology

`readiness/net_v5/topology.py` (90 lines) composes `startup` + nine loops: life, ci, esc, review, mutation, conversation, dashboard, reminders, readiness (`topology.py:41`). Built net: 111 places, 141 transitions. Per loop (places/transitions): ready 23/40, review 19/21, rem 14/17, dash 11/12, mut 10/10, esc 10/9, life 9/8, conv 7/6, ci 6/5, startup 2/2; 11 doors with no input (`on_head, on_draft, on_ready, on_close, on_comment, on_human, on_runs` `life.py:307-314`; `on_timer, on_timer_command_applied` `reminders.py:325-326`; `on_review_round_wake` `review.py:496`; `on_announce_wake` `readiness.py:527`).
- Activity transitions (8): `conv.reply`, `dash.publish`, `esc.rerun_gate`, `mut.git_gate`, `ready.gate`, `rem.gate`, `review.agent`, `review.publish` (`GATES` per loop, e.g. `conversation.py:43`, `review.py:59-65`). Each returns one of a declared variant set routed by color (`gating.py:99-180`).
- All other 122 transitions are pure folds (`petri_handler`) on token data: zero guards, zero read arcs, cross-loop influence by mailed facts only (`topology.py:3-16`).
- Net source size: 4,053 lines across `net_v5/*.py` plus `contracts/readiness_v5.py` 1,491 lines of typed token models.

## 7. Export and operator

- `host/export.py` (1,089 lines): offline evidence package for one PR. Copies History, builds a seq-indexed timeline (`history_index`, `export.py:246-274`), extracts every dashboard board document (`export.py:276-288`), joins Activity operations with Pi transcripts by `pi:` operation id (`export.py:121-131`, `309-411`), copies inbox rows and matching raw deliveries (`export.py:501-633`), writes a README and names every missing piece (`export.py:1-21`, `748-901`). Reads only; no credentials.
- `operator.py` (1,269 lines, top-level): CLI for qualification: `preflight`, `create` scenario PRs, `prepare-broker`, `inspect`, `inspect-authority`, `qualification-setup` (`operator.py:1219-1240`). Uses the operator's `gh`/git identity (`operator.py:1-6`). Not a runtime component.
- `host/__main__.py` (270 lines) adds `inspect_instance` (`__main__.py:104`).

## 8. Table

Columns: component | lines | GitHub-specific (G) or generic (N) | with a durable runtime that has atomic commits, per-conversation agent inbox, durable timers, task ownership/abort, and one seq-ordered log: replace / reduce / leave.

| component | lines | G/N | judgment |
|---|---|---|---|
| `github_app/webhooks.py` signature+parse | ~110 of 416 | G | leave [D]; HTTP edge stays app code |
| `github_app/webhooks.py` inbox, FIFO, retry | ~300 of 416 | N | replace [R]; an ordered durable log with dedup by delivery id covers status/attempts/eligible |
| `host/v5/ingress.py` normaliser | ~100 | G | leave [D]; projection of GitHub truth into typed facts is domain code |
| `host/v5/ingress.py` manifest store, door order, validation | ~800 | N | reduce [R]; atomic commit of "event + derived authority" into the log removes the second SQLite store and lineage checks; door order stays as a small app rule |
| `host/v5/claim.py` + grant reduce | 32 + ~30 | N | leave [D]; current-authority rule is domain logic, but storage moves into the log [R] |
| `host/v5/timers.py` | 927 | N | replace [D]; `sleepUntil`-style durable timer with operation identity removes arm/ack/due ledger and rebuild |
| `host/runnable.py` wake index | 165 | N | replace [R]; runtime scheduling owns wakes |
| `host/v5/runtime.py` Engine open/reload, History scans | 644 | N | reduce [R]; replay-on-exception and record scans (`active_claim`, `_settle_agent_routes`, deferred-wake validation) become log queries |
| `host/v5/application.py` settle loop, reconcile, classify | 542 | mixed | reduce [R]; settle loop (`411-433`) goes away; reconcile and `_classify` stay |
| `host/service.py` custody loop, sweep, pump, locks | 878 | N | reduce [R]; per-subject ownership and abort replace `_locks`, `_apps`, `run_due`, `pump`; sweep stays as a periodic task |
| `host/agenticus.py` route store | 481 | N | reduce [R]; task ownership covers claim/settle of agent operations |
| `host/v5/gates.py` | 490 | G | leave [D]; lookup/fence/classify are provider semantics |
| `host/v5/mutation.py` + `git_publish.py` | 283 + 472 | G | leave [D] |
| `host/v5/review.py` request store + gate | 361 | mixed | reduce [R]; request custody by (operation, attempt) becomes a log entry; classification stays |
| `host/v5/rerun.py` | 171 | G | leave [D] |
| `github_app/effects.py`, `gateway.py`, `transport.py`, `auth.py` | 776+525+326+278 | G | leave [D] |
| `agents/protocol.py` | 547 | N | leave [D]; validation of agent output is app contract |
| `agents/pi.py` fresh-run driver | 578 | N | reduce [R]; a per-conversation inbox lets review rounds and conversation continue a thread instead of rebuilding context; `_wait`/cancel maps to task abort |
| `readiness/net_v5/*` + `contracts/readiness_v5.py` | 4,053 + 1,491 | N (domain) | leave or re-express [R]; the decisions are the product; timer and wake doors (4 of 11) and deferred/wake plumbing would shrink |
| `host/export.py` | 1,089 | mixed | reduce [R]; a single seq-ordered log with agent transcripts attached removes the join and the "missing piece" bookkeeping |
| `operator.py` | 1,269 | G | leave [D] |

Totals: host package 7,703 lines (`host/*.py` + `host/v5/*.py`); of these, timers + runnable + ingress store + route store + settle/pump loops ≈ 3,300 lines are generic durability plumbing [R].

## Residual risks and open questions

- Line splits inside files (for example ~800 of 912 in `ingress.py`) are estimates from function boundaries, not measured.
- The "would replace" column assumes the target runtime gives atomic commit of event plus derived state and identified delivery; if dedup must stay app-side, `ingress.py` reduces less.
- Agent continuation is not used today; the value of a per-conversation inbox for review rounds is inferred, not proven by current code.
- `mutants/` and `src/hamsterdan2` were not inventoried.
