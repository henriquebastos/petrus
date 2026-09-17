"""Run S0 both ways and write the evidence bundle.

    UV_FROZEN=1 uv run python <this file> --output /tmp/petrus-es-063-s0
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness import run_simulation, run_world, write_artifacts  # noqa: E402
from net import build_net, initial_marking  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    built = build_net()
    marking = initial_marking()
    simulation = run_simulation(built, marking)
    world = run_world(built, marking, args.output / "world.jsonl")
    write_artifacts(built, marking, simulation, world, args.output)
    print(f"places={len(built.net.places)} transitions={len(built.net.transitions)} arcs={len(built.net.arcs)}")
    print(f"world firings={world.firings} status={world.status} records={len(world.records)}")
    print(f"artifacts in {args.output}")


if __name__ == "__main__":
    main()
