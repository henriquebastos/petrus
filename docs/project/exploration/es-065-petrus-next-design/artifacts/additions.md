> Copied on 2026-10-21 from the conduit `Conduits/2026-10-21 Petrus Next/02-collapse/`; see dossier.md for the note on vault-relative links.

# 1 Additions

Understanding established during this expansion that did not exist at its
start. Sources under `../01-expand/` unless stated.

| ID | Addition | Source | Consequence |
|---|---|---|---|
| 1a | **D1** Stage-driven stepping: a stage commit creates a coordinator if none is live; the step commit re-reads staging inside its callback and creates a successor when undelivered batches remain. Durable permits a host commit and a firing's terminal commit to create conversation-owned tasks (spec 967-968, 1331-1333, 1714-1720, 1932). | behaviors.md D1; reviews/round-1.md section 2 | The runtime has one wake path; needs probe p4. |
| 1b | **D2** Pure folds run inside the step commit; inhibit arcs are evaluated there; nothing in the spec forbids app-supplied pure functions in the callback (spec 68, 1697-1701, 3490-3491); the callback holds the mutation line (1697-1700). | behaviors.md D2 | 122 of Hamsterdan's 141 transitions cost no task. Fold cost delays other commits. |
| 1c | **D3** Occurrence annotations as entries; the marking document is the only authority; rewind by `snapshotAsOf(entryId)`. | behaviors.md D3 | Replaces Petrus History and replay. |
| 1d | **D4** Occurrence id minted by the step commit from (instance, step seq, transition, binding digest); operation id for effects; `requestId` for `submit`; app identities are binding data. | behaviors.md D4 | One identity scheme for effects and agents. |
| 1e | Ingress is five parts: wake, read and project (app), stage (runtime), deliver (the next step). The webhook is a wake hint; the edge reads the source again (Hamsterdan `ingress.py:177-187`). Dedup key: delivery id or snapshot digest. | behaviors.md 1b3; landscape.md 1b | Webhooks and polling are one primitive. |
| 1f | Timers are sleeping firings: arm with `sleepUntil`, cancel with `abortTask`, due as a staged batch (p2 scenario sleep; spec 5.6). | behaviors.md 1b4 | Hamsterdan's 927-line timer store disappears. |
| 1g | Agents are arcs with three binding modes: `fresh` (owned by the firing), `fork` (at an entry), `continue` (ownerless, long-lived). The `await` phase holds an invocation on `Submission.wait()`; rerun after a crash resubmits with the same `requestId`. | behaviors.md 1b5; agent package tree | Memory is an arc property; Hamsterdan's conversation agent can keep the whole PR. |
| 1h | Instance abort is `Conversation.abort()` on the instance conversation; it reaches sleeping tasks (spec 2140-2146, 2412-2414); no coordinator runs afterward; a completed, unprojected firing is `Lost`. | behaviors.md 1b6; S1 | Abort semantics are explicit. |
| 1i | Landscape: three ownership layers in one process; Petrus never calls a provider; Hamsterdan never touches storage, tasks, or the scheduler. | landscape.md 1b, 1c | Dependency rules in packages. |
| 1j | Pi Durable anatomy: parts, commit model, task lifecycle with the abort invocation, conversation lifecycle, host seams, no seam for ready-task order, no durable wait on documents or submissions, testing kit and 32 examples. | pi-durable-anatomy/anatomy.md | A learning aid and the source for the behaviors. |
| 1k | Package map: `net` (pure), `runtime` (host plus extension), `document`, `agent`, `hamsterdan` (app), `cli` (later); dependency table; directory trees one line per file; Pi conventions verified at `bdd9f03`; per-package boilerplate; testing strategy per package. | packages/packages.md | A scaffold an implementer can start from. |
| 1l | Hamsterdan v6: nine loops and a startup place kept; timer protocol, ingress store, custody-deferred variants, legacy migrate transitions, route store, wake index, export join removed; drains kept; `life.done` and the freeze step added; agent bindings per agent; size about 9,400 against 25,906. | hamsterdan/hamsterdan.md | Proves the primitives cover the first application. |
| 1m | Hamsterdan v5 inventory: ten loops with places, transitions, mailed facts, batons, the eight gates and their identities, timers, agent calls, and the list of what exists only because the runtime lacked durable timers, ingress, or a persistent conversation. | hamsterdan/evidence/v5-net-inventory.md | Reference for v6. |
| 1n | Measured sizes: Hamsterdan `src` 25,906 (host 12,934 of which testing 3,624; readiness 4,787; github_app 2,961; contracts 2,289; agents 1,164). | hamsterdan/evidence/wc.txt | |
| 1o | Review method: for each lane an evidence checker against sources and a cold reader on the rendered diagrams, then a verification reader; dispositions recorded in `reviews/round-1.md` per lane. | every lane's `reviews/` | Reusable for the next expansion. |
