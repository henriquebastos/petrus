"""S0 claims, each one a test that fails if the machine changes."""

from __future__ import annotations

from pathlib import Path

from petrus.impetus.petrinet import Marking, Token
from petrus.impetus.petrinet.enabledness import candidates

import pytest
from petrus.simulation import SimulationProfileError

from harness import encoded, record_shapes, run_hosted_simulation, run_simulation, run_world
from net import ADMIT_HEAD, HEADS, STATE, build_net, build_net_passthrough, initial_marking

KINDS = [
    "InstanceCreated",
    "TokensInitialized",
    "TokensInitialized",
    "CandidateSelected",
    "FiringBegun",
    "TokensConsumed",
    "TokensConsumed",
    "TokensProduced",
    "FiringCompleted",
]


def test_enabledness_is_a_pure_function_of_marking():
    built = build_net()
    bindings = candidates(built.net, initial_marking(), {}, {}, 0, {})
    assert [b.transition for b in bindings] == [ADMIT_HEAD]
    assert candidates(built.net, Marking({STATE: (Token.black(),)}), {}, {}, 0, {}) == []


def test_two_heads_give_two_bindings_for_one_transition():
    built = build_net()
    bindings = candidates(built.net, initial_marking(heads=2), {}, {}, 0, {})
    assert [b.transition for b in bindings] == [ADMIT_HEAD, ADMIT_HEAD]


def test_simulation_fires_once_and_keeps_the_baton():
    simulation = run_simulation(build_net(), initial_marking())
    assert [type(r).__name__ for r in simulation.records] == KINDS
    assert simulation.firings == 1
    assert simulation.marking == Marking({STATE: (Token.black(),)})
    assert simulation.replayed_marking == simulation.marking
    assert simulation.status == "terminated"


def test_world_run_matches_replay_and_reload(tmp_path: Path):
    world = run_world(build_net(), initial_marking(), tmp_path / "history.jsonl")
    assert world.firings == 1
    assert world.status == "terminated"
    assert world.marking == Marking({STATE: (Token.black(),)})
    assert world.replayed_marking == world.marking
    assert world.reloaded_marking == world.marking
    assert world.reloaded_records == world.records
    assert [type(r).__name__ for r in world.records] == KINDS


def test_simulation_and_world_narrate_the_same_movement(tmp_path: Path):
    built = build_net()
    marking = initial_marking()
    simulation = run_simulation(built, marking)
    world = run_world(built, marking, tmp_path / "history.jsonl")
    assert record_shapes(encoded(simulation.records)) == record_shapes(encoded(world.records))


def test_heads_left_waiting_are_visible_as_marking_not_as_a_status_field(tmp_path: Path):
    """Two heads, one baton: one is admitted, the other waits in `heads`.

    The waiting is topology (marking), not a field on the baton.
    """
    world = run_world(build_net(), initial_marking(heads=2), tmp_path / "history.jsonl")
    assert world.firings == 2
    assert world.marking == Marking({STATE: (Token.black(),)})
    consumed = [r for r in world.records if type(r).__name__ == "TokensConsumed" and r.place == HEADS]
    assert [r.occurrence for r in consumed] == [1, 2]


def test_observation_1_passthrough_duplicates_the_baton(tmp_path: Path):
    """With black tokens and no handler, both consumed tokens are routed to `state`.

    Topology says "admit_head produces into state"; it does not say how many
    or which. That choice is the handler's. Recorded in the S0 report.
    """
    world = run_world(build_net_passthrough(), initial_marking(), tmp_path / "history.jsonl")
    assert world.marking == Marking({STATE: (Token.black(), Token.black())})


def test_observation_2_hosted_simulation_profile_cannot_express_s0():
    """The portable ``implementation-free-v1`` door is a bounded projection.

    It refuses a transition with two selecting input arcs (the join) and it
    refuses any bound handler. So it cannot run even S0. The deterministic
    side of every session uses the Engine doors directly (this harness) and,
    from S4, the DST World kit (``engine-coordinator-v1``).
    """
    with pytest.raises(SimulationProfileError, match="at most one selecting input arc"):
        run_hosted_simulation(build_net_passthrough(), initial_marking())
    with pytest.raises(SimulationProfileError, match="forbids BuiltNet handler"):
        run_hosted_simulation(build_net(), initial_marking())
