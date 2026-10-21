// ES-064 probe p1: a same-process toy token scheduler with fork and join on Pi Durable.
// Run from the scratch monorepo root:
//   node --conditions=source --experimental-strip-types es064-probes/p1-same-process-net.ts
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { createRegistry, defineExtension, Harness, type CommitPublication } from "../packages/durable/src/index.ts";
import { openNodeSqliteStorage } from "../packages/durable/src/storage/sqlite/node.ts";
import { assert, effectsLogPath, forkJoinNet, Marking, probe, Scheduler, Transition } from "./toy-net.ts";

const context = BACKGROUND_CONTEXT;
const dir = mkdtempSync(join(tmpdir(), "es064-p1-"));
probe.dir = dir;
console.log(`p1 scratch: ${dir}`);

const registry = createRegistry();
registry.install(defineExtension({ name: "es064", tasks: [Scheduler, Transition] }));
const harness = await Harness.open(await openNodeSqliteStorage(join(dir, "session.sqlite")), { models: createModels(), registry }, context);

// Every commit publication, to show that one commit holds the marking change and the firing task creations.
const publications: CommitPublication[] = [];
harness.subscribeCommits((publication) => {
	publications.push(publication);
});

// Task-graph samples while the net runs, to show the two forked firings alive at the same time.
const concurrentSamples: string[][] = [];

const root = await harness.root(context);
const schedulerId = await root.commit(async (tx) => {
	const marking = await tx.doc(Marking, root.id);
	marking.places.start = 1;
	marking.log.push("initial marking start=1");
	return tx.createTask(Scheduler, { net: forkJoinNet("effect", "deterministic") }, { ownership: { kind: "conversation" } });
}, context);
console.log(`scheduler task: ${schedulerId}`);

const graph = await harness.taskGraph(context);
graph.subscribe((value) => {
	const live = Object.values(value.tasks).filter((node) => node.kind === "es064.transition").map((node) => `${node.id}:${node.state.status}`);
	if (live.length >= 2) concurrentSamples.push(live);
});

const settled = await harness.waitForTask(schedulerId, context);
graph.dispose();
const marking = await harness.snapshot(Marking, root.id, context);
console.log("final outcome:", JSON.stringify(settled.state.outcome));
console.log("final marking:", JSON.stringify(marking?.places));
console.log("marking log:");
for (const line of marking?.log ?? []) console.log(`  ${line}`);

// --- assertions
assert(settled.state.outcome.status === "completed", "scheduler completed");
assert(marking !== undefined && marking.places.done === 1, "one token in `done`");
assert(
	Object.entries(marking?.places ?? {}).every(([place, count]) => place === "done" || count === 0),
	"every other place is empty",
);
assert(marking?.firings === 4, "exactly four firings: fork, work_a, work_b, join");
assert(Object.keys(marking?.inFlight ?? {}).length === 0, "no firing left in flight");
const effects = readFileSync(effectsLogPath(), "utf8").trim().split("\n");
assert(effects.length === 1, `the effectful handler ran exactly once in the same process (observed ${effects.length})`);

// The commit that fired `fork` consumed `start` and created the fork firing task; the commit that fired work_a and
// work_b consumed `a` and `b` and created both firing tasks: same `seq`.
const forkCommits = publications.filter((publication) => {
	const tasks = publication.changes.filter((change) => change.type === "task" && change.value.kind === "es064.transition" && change.value.state.status === "pending");
	const docs = publication.changes.filter((change) => change.type === "document" && change.record.kind === "es064.marking");
	return tasks.length > 0 && docs.length > 0;
});
console.log("commits that both changed the marking and created firing tasks:");
const createdFirings = (publication: CommitPublication) =>
	publication.changes.filter((change) => change.type === "task" && change.value.kind === "es064.transition" && change.value.state.status === "pending");
for (const publication of forkCommits) {
	const scheduler = publication.changes.find((change) => change.type === "task" && change.value.kind === "es064.scheduler");
	const doc = publication.changes.find((change) => change.type === "document");
	const value = doc !== undefined && doc.type === "document" ? (doc.value as { places: Record<string, number> } | null) : null;
	const schedulerStatus = scheduler !== undefined && scheduler.type === "task" ? scheduler.value.state.status : "none";
	console.log(`  seq=${publication.seq} firingTasksCreated=${createdFirings(publication).length} scheduler=${schedulerStatus} places=${JSON.stringify(value?.places)}`);
}
assert(forkCommits.length === 3, `three firing commits (fork; work_a+work_b; join), observed ${forkCommits.length}`);
const twoFirings = forkCommits.find((publication) => createdFirings(publication).length === 2);
assert(twoFirings !== undefined, "one commit created the two forked firing tasks together with the marking change");
assert(concurrentSamples.length > 0, `task graph showed both forked firings live at once (${concurrentSamples.length} samples)`);
console.log("  concurrent sample:", JSON.stringify(concurrentSamples[0]));

// The marking is a committed document: a fresh Harness over the same file reads the same final marking with no code run.
await harness.close(context);
const reader = await Harness.open(await openNodeSqliteStorage(join(dir, "session.sqlite")), { models: createModels(), registry }, context);
const reread = await reader.snapshot(Marking, root.id, context);
const record = await reader.getTask(schedulerId, context);
assert(JSON.stringify(reread?.places) === JSON.stringify(marking?.places), "a reopened Harness reads the same committed marking");
assert(record?.state.status === "terminal", "the scheduler task record is terminal in storage");
await reader.close(context);
rmSync(dir, { recursive: true, force: true });
console.log("p1 PASS");
