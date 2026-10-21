# p1-same-process-net

A toy token scheduler with fork and join on Pi Durable, in one process. The
marking is a committed document. Transitions are tasks created in the same
commit that consumes their input tokens. One handler is deterministic
(`fork`, `work_b`, `join`); one performs an external effect (`work_a`
appends a line to a file outside the storage).

Files:

- `p1-same-process-net.ts`: the probe. Copy of
  `<scratch>/es064-probes/p1-same-process-net.ts`.
- `../shared/toy-net.ts`: net, marking document, scheduler task, transition
  task. The probe imports it as `./toy-net.ts`.
- `logs/p1-run1.log`: full output of one passing run.
- `report.md`: findings.

Run (after the setup in [`../README.md`](../README.md) §3):

```sh
cd /tmp/es064-pi-durable-bdd9f03-20261020T212407
node --conditions=source --experimental-strip-types es064-probes/p1-same-process-net.ts
```

Exit code 0 and the last line `p1 PASS` mean every assertion held. The
script creates its SQLite file under a fresh `mkdtemp` directory and removes
it at the end.
