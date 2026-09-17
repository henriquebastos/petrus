# S0 — The machine

ES-063 session 0. Read the Petrus kernel on the smallest net that has the
shape of the Hamsterdan CI loop: `(heads, state) >> admit_head >> state` with
black tokens. Nothing is added to the language (`L0`). The
[report](report.md) records what is semantics, policy, durable, and derived,
plus three observations that shape every later session.

This directory is disposable Exploration evidence, not a public API. Nothing
here may leak outside `docs/project/exploration/es-063-.../experiments/`.

## Layout

| File | Role |
| --- | --- |
| `net.py` | The S0 net, with and without the one-line `admit_head` handler |
| `harness.py` | Run A (deterministic Engine, in-memory History, simulated clock) and Run B (world: JSONL History on disk, close, `Engine.load`) |
| `test_s0.py` | Eight claims that fail if the machine changes |
| `run_experiment.py` | Runs both ways and writes `artifacts/` |
| `artifacts/` | DOT source and both History files |
| `report.md` | The session report |

## Commands

From the Petrus repository root:

```bash
EXP=docs/project/exploration/es-063-minimal-computation-calculus-over-petri-nets/experiments/s0-the-machine
UV_FROZEN=1 uv run pytest -q "$EXP"
UV_FROZEN=1 uv run python "$EXP/run_experiment.py" --output /tmp/petrus-es-063-s0
dot -Tpng "$EXP/artifacts/net.dot" -o /tmp/s0-net.png
```
