# S0 report — The machine

Date: 2026-09-17. Petrus commit `3511c5b` plus this experiment. Language
increment: `L0` (none). Net size: 2 places, 1 transition, 3 arcs.

## 1 The slice

`(heads, state) >> admit_head >> state`, black tokens, initial marking
`heads: 1, state: 1`. The transition's handler returns one black token to
`state`. Expected and observed: one firing, `heads` empty, `state` holds one
token, status `terminated`.

## 2 The cycle, annotated

Nine History records, identical in the deterministic run and the world run
except for the instance name (`artifacts/*.history.jsonl`).

| # | Record | Produced by | Class |
| --- | --- | --- | --- |
| 1 | `InstanceCreated(instance, name="s0", instant=0)` | `Engine.create` | durable; names the run, not the net |
| 2–3 | `TokensInitialized(place, tokens)` for `heads`, `state` | `Engine.create(marking=…)` | durable; initial marking |
| 4 | `CandidateSelected(transition="admit_head", occurrence=1)` | selection policy (`select_conservative` = first binding) | durable record of a **policy** choice; mints the occurrence id |
| 5 | `FiringBegun(occurrence=1)` | `Instance.begin` | durable |
| 6–7 | `TokensConsumed(place, tokens, occurrence=1)` for `heads`, `state` | `begin_firing` (semantics) | durable; one per input place |
| 8 | `TokensProduced(place="state", tokens, occurrence=1)` | handler result routed by `complete_firing` | durable |
| 9 | `FiringCompleted(occurrence=1)` | `Instance` | durable |

What is **not** in History and is recomputed from it: the marking
(`replay_marking` folds records 2–3, 6–8), the enabled bindings (`candidates`
over the marking), the next occurrence id, and the "nothing enabled, so
terminated" status. Test `test_world_run_matches_replay_and_reload` throws the
live marking away, reloads from the JSONL file alone, and gets the same
marking and the same records.

## 3 Four-way classification

| Step | Semantics | Policy | Durable | Derived |
| --- | --- | --- | --- | --- |
| Which bindings are enabled | `candidates()`: arc admission, weights, inhibit, guards, timers | — | — | yes, from marking |
| Which binding fires next | — | scheduler (`select_conservative`), selection pipeline, driving policy | `CandidateSelected` records the choice | policy state rebuilt from records |
| Consume inputs | `begin_firing` | — | `TokensConsumed` | — |
| What the transition produces | **the handler**, not the topology (observation 1) | — | `TokensProduced` | — |
| Route produced tokens to places | output-arc admission (`Arc.admits`); unadmitted tokens are dropped silently | — | — | — |
| Time | `SimulatedClock` is the kernel default; a wall clock is an adapter outside the kernel | — | every record carries `instant` | — |
| Marking | — | — | — | fold of History |
| Termination | "no enabled binding and nothing in flight" | — | — | yes |

## 4 Observations

### 4a The topology does not say what a transition produces

With black tokens and no handler, the default `passthrough` forwards every
consumed token through every admitting output arc. Both the head and the
baton land in `state`: marking `state: 2`. The net drawing reads "admit_head
produces into state"; it does not say how many tokens or which ones. That is
the handler's decision as soon as a transition has more than one input.
Hamsterdan's `_admit_head` exists for this reason. Test:
`test_observation_1_passthrough_duplicates_the_baton`.

Navigator ruling (2026-09-17): this is Petrus's design, not a defect. The
handler is the transition function; its result is propagated through the
output arcs by admission (`complete_firing`), and output-arc weight plays no
part in production. Classical place/transition nets put the count on the
output arc weight and CPN puts the choice in the arc expression; Petrus puts
both in the handler. Consequence for the compiler only: a source function
`(Head, State) -> State` lowers to arcs **and** a generated handler. The
output shape of the source becomes the generated handler.

### 4b The hosted simulation profile cannot run S0

`petrus.simulation.simulate` (`implementation-free-v1`) refuses a transition
with two selecting input arcs and refuses any bound handler. It is a bounded
portable projection for definition-only nets, not the deterministic oracle.
The deterministic side of this story is the Engine driven directly with a
supplied instance id, `SimulatedClock(at=0)`, and in-memory History (this
harness), and from S4 the DST World kit (`engine-coordinator-v1`). Test:
`test_observation_2_hosted_simulation_profile_cannot_express_s0`.

### 4c Waiting is marking, not a field

With two heads and one baton, the second head waits in `heads` while the first
is admitted; then it is admitted too (two firings, occurrences 1 and 2). No
record or token says "pending". Test:
`test_heads_left_waiting_are_visible_as_marking_not_as_a_status_field`.

### 4d Instants are 0 in both runs

The Engine's default `Clock` is `SimulatedClock`; a deployment injects a
wall-clock adapter. S0 has no timers and no effects, so the two runs agree at
`instant = 0` and the two-sides rule holds. From S7 (time) the world run
injects a real clock.

## 5 Verification

- `UV_FROZEN=1 uv run pytest -q <this directory>` — 8 passed.
- `UV_FROZEN=1 uv run ruff check <this directory>` — clean.
- `run_experiment.py --output artifacts` — `places=2 transitions=1 arcs=3`,
  `world firings=1 status=terminated records=9`; the two History files differ
  only in the instance name.
- Not verified: crash injection and Dispatch outcomes (no activity in S0).

## 6 What we would have liked to write

Nothing yet. If forced, S0 is:

```text
admit_head : (Head, State) -> State
```

which already hides observation 4a: the signature says one `State` comes out;
the topology alone did not.

## 7 Reminds us of

A Petri net with a transition function is a Colored Petri Net in miniature,
even with black tokens: the arc inscription on the output is what says
"one token", and CPN puts it on the arc, not in a handler. Petrus puts it in
the handler because the kernel routes by color only. That difference is the
seed of S2.

## 8 Ledger and counterexamples

- Ledger: `transition handler` recorded as the lowering target for a source
  function's output shape (class `compiler`).
- Counterexamples: #1, passthrough with two inputs duplicates the baton.
