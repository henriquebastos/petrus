"""S0 harness: run one built net two ways through the same Engine.

Run A, simulation: the same doors ``petrus.simulation.simulate`` uses —
``Engine.create`` over an in-memory History with ``SimulatedClock(at=0)`` and
a supplied instance id — but without the hosted ``implementation-free-v1``
profile, because that profile refuses any BuiltNet that binds a handler (S0
observation 2). ``run_hosted_simulation`` keeps the profile door for
definition-only nets and returns its portable Net document.

Run B, world: ``Engine.create`` over a ``JsonlHistoryStore`` on disk, pumped
until rest, then closed and ``Engine.load``-ed again from the file alone.

Later sessions extend this harness; they do not replace it. The full DST
``World`` kit (checkers, faults, artifacts) joins at S4 when effects and crash
windows appear.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from petrus.engine import DriveOutcome, Engine, SimulatedClock
from petrus.impetus.dsl import BuiltNet
from petrus.impetus.history import Record, replay_marking
from petrus.impetus.history.codec import encode_record
from petrus.impetus.history_store import InMemoryHistoryStore, JsonlHistoryStore
from petrus.impetus.petrinet import Marking
from petrus.impetus.petrinet.dot import to_dot
from petrus.motus.dispatch import InMemoryDispatch
from petrus.simulation import simulate

MAX_ACTIONS = 64


@dataclass(frozen=True)
class SimulationRun:
    records: tuple[Record, ...]
    marking: Marking
    firings: int
    status: str
    replayed_marking: Marking


@dataclass(frozen=True)
class WorldRun:
    records: tuple[Record, ...]
    marking: Marking
    firings: int
    status: str
    reloaded_records: tuple[Record, ...]
    reloaded_marking: Marking
    replayed_marking: Marking


def advance_until_rest(engine: Engine, *, max_actions=MAX_ACTIONS) -> tuple[DriveOutcome, int]:
    firings = 0
    actions = 0
    while actions < max_actions:
        outcome = engine.advance()
        firings += len(outcome.firings)
        if not outcome.ready:
            return outcome, firings
        actions += 1
    raise RuntimeError(f"still ready after {max_actions} actions")


def run_simulation(built: BuiltNet, marking: Marking, *, instance: str = "s0-simulation") -> SimulationRun:
    """Run A. Deterministic: supplied instance id, simulated clock at 0, in-memory History."""
    engine = Engine.create(
        built.net,
        instance,
        history=InMemoryHistoryStore(),
        dispatch=InMemoryDispatch(),
        marking=marking,
        handlers=built.handlers,
        guards=built.guards,
        clock=SimulatedClock(at=0),
        at=0,
    )
    try:
        _, firings = advance_until_rest(engine)
        return SimulationRun(
            records=engine.records,
            marking=engine.marking,
            firings=firings,
            status=engine.status.value,
            replayed_marking=replay_marking(engine.records),
        )
    finally:
        engine.close()


def run_hosted_simulation(built: BuiltNet, marking: Marking) -> dict:
    """The hosted ``implementation-free-v1`` door; definition-only nets only."""
    return json.loads(simulate(built, marking, max_actions=MAX_ACTIONS))


def hosted_records(document: dict) -> list[dict]:
    """The History records embedded in the hosted-simulation lineage, in order."""
    return [entry["metadata"]["history_record"] for entry in document["lineage"]["entries"]]


def run_world(built: BuiltNet, marking: Marking, history_path: Path, *, instance: str = "s0-world") -> WorldRun:
    """Run B. Durable JSONL History; reload from the file alone afterwards."""
    engine = Engine.create(
        built.net,
        instance,
        history=JsonlHistoryStore(history_path),
        dispatch=InMemoryDispatch(),
        marking=marking,
        handlers=built.handlers,
        guards=built.guards,
    )
    try:
        _, firings = advance_until_rest(engine)
        records = engine.records
        live_marking = engine.marking
        status = engine.status.value
    finally:
        engine.close()

    reloaded = Engine.load(
        built.net,
        instance,
        history=JsonlHistoryStore(history_path),
        dispatch=InMemoryDispatch(),
        handlers=built.handlers,
        guards=built.guards,
    )
    try:
        reloaded_records = reloaded.records
        reloaded_marking = reloaded.marking
    finally:
        reloaded.close()

    return WorldRun(
        records=records,
        marking=live_marking,
        firings=firings,
        status=status,
        reloaded_records=reloaded_records,
        reloaded_marking=reloaded_marking,
        replayed_marking=replay_marking(records),
    )


def encoded(records: tuple[Record, ...]) -> list[dict]:
    return [encode_record(r) for r in records]


def record_shapes(records: list[dict]) -> list[str]:
    """Record kinds with their movement payload, instants stripped.

    Used to compare the simulation and world runs: both must narrate the same
    movement; only instance names and instants may differ.
    """
    shapes = []
    for record in records:
        body = {k: v for k, v in record.items() if k not in {"instant", "instance", "schema"}}
        shapes.append(json.dumps(body, sort_keys=True))
    return shapes


def write_artifacts(built: BuiltNet, marking: Marking, simulation: SimulationRun, world: WorldRun, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    (out / "net.dot").write_text(to_dot(built.net, marking))
    (out / "simulation.history.jsonl").write_text(
        "".join(json.dumps(r, sort_keys=True) + "\n" for r in encoded(simulation.records))
    )
    (out / "world.history.jsonl").write_text(
        "".join(json.dumps(r, sort_keys=True) + "\n" for r in encoded(world.records))
    )
