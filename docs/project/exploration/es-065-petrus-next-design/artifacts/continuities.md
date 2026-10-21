> Copied on 2026-10-21 from the conduit `Conduits/2026-10-21 Petrus Next/02-collapse/`; see dossier.md for the note on vault-relative links.

# 1 Continuities

Understanding from before this expansion that still holds, with why, and
what the dossier must retain.

| ID | Understanding | Why it still holds | Source | Dossier must retain |
|---|---|---|---|---|
| 1a | Hypothesis C: the marking is a rewindable Durable document and the only authority; no event History, no replay; golden traces retire; a new major version. | Every lane built on it; D1 to D4 refine it without contradiction. | ES-064 Hypothesis C; brief.md 1b2 | The authority statement and what is given up. |
| 1b | Pi Durable is a durable agent harness, not a workflow engine: atomic log with one `seq`, pluggable storage, injectable time, custom task kinds, ownership and abort, rewindable documents, per-conversation inbox, forks, compaction, `sleepUntil`; no exactly-once. | Anatomy lane re-verified each item against the spec. | ES-064 §8 to §10; anatomy.md | The seam list and the no-exactly-once caveat. |
| 1c | One process owns one storage, by rule, not enforced. | README "Storage"; spec 162. | brief.md 1c1 | As a constraint, with multi-owner fencing deferred. |
| 1d | Close-before-project, terminal freeze, delivery identity, lifecycle fences survive the move. | D1 gives close-before-project by construction (terminal plus staged outcome in one commit); freeze is a step; stage dedup is delivery identity. | behaviors.md 1b2, 1b3; S2 | Each as a rule with its mechanism. |
| 1e | Probe results p1 to p3: one commit holds a marking change and task creations; kill after effect duplicates the effect, consumption is not repeated; kill before projection reruns the projection from stored outcomes; sleep survives kill; late completion after abort is rejected; owner abort runs bottom-up and does not project a completed child. | Executed against `bdd9f03`; the evidence reviewer re-checked each assertion number. | ES-064 experiments; behaviors/reviews/round-1.md | As the evidence base, with the note that they ran under the p1 shape. |
| 1f | The app owns lookup-first, fence, do, classify for every external effect; the runtime hands out an operation id and commits intent and outcome. | Durable has no exactly-once; a replay-safe tool still needs its own idempotency (README "Nested calls"). | landscape.md 1b; hamsterdan.md 1a4 | The effect contract. |
| 1g | Hamsterdan's loop discipline: one concern per loop, one baton, mailed facts only, no guards, no read arcs; the eight gates and their identities. | v5 inventory section 0 and 3; v6 keeps them. | hamsterdan.md 1a | As what stays. |
| 1h | Hamsterdan is a side application that composes the runtime packages, never part of Petrus. | Landscape and packages lanes. | brief.md 1c2 | The app boundary. |
| 1i | Pi affinity: workspaces, exact pins, exports with `source`, flat tests, examples, `src/testing`, TypeBox, vitest, biome, AGENTS.md rules. | Verified at `bdd9f03` by the packages reviewer. | packages.md preamble | The convention list, with the corrections in revisions 1k to 1m. |
| 1j | Pi Durable is not modified; Petrus uses public seams. The one known gap (ready-task order) is avoided by the coordinator creating all firings of one step in one commit. | Anatomy 1b; spec 2097. | landscape.md 1b | The seam list and the gap. |
| 1k | Language change and scope reduction are separate decisions; this conduit designs the vision, not a migration. | Settled constraint. | brief.md 1c3 | In the purpose section. |
| 1l | No implementation is authorized by this dossier. | Conduit rule: completion records understanding, not approval. | obsidian-conduit 3c | In the status and next actions. |
