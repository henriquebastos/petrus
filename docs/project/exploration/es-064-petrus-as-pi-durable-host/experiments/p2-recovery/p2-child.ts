// ES-064 probe p2 child process. Started by p2-recovery.ts; never run by hand.
//   node --conditions=source --experimental-strip-types es064-probes/p2-child.ts <dir> <sqlite|jsonl> <start|resume>
// Environment: ES064_KILL_AT=effect|projection|sleep selects where the `start` child writes its kill marker and stalls.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { createRegistry, defineExtension, Harness, type TaskId } from "../packages/durable/src/index.ts";
import { openNodeJsonlStorage } from "../packages/durable/src/storage/jsonl/node.ts";
import { openNodeSqliteStorage } from "../packages/durable/src/storage/sqlite/node.ts";
import { forkJoinNet, Marking, probe, Scheduler, type SchedulerResult, Transition } from "./toy-net.ts";

const context = BACKGROUND_CONTEXT;
const [dir, storageKind, mode] = process.argv.slice(2);
if (dir === undefined || storageKind === undefined || mode === undefined) throw new Error("usage: p2-child <dir> <sqlite|jsonl> <start|resume>");
probe.dir = dir;
const killAt = process.env.ES064_KILL_AT;
probe.killAt = mode === "start" && (killAt === "effect" || killAt === "projection" || killAt === "sleep") ? killAt : undefined;
probe.sleepMs = Number(process.env.ES064_SLEEP_MS ?? "2500");

const storage =
	storageKind === "jsonl"
		? await openNodeJsonlStorage(join(dir, "session-jsonl"), context, { fsync: true })
		: await openNodeSqliteStorage(join(dir, "session.sqlite"));
const registry = createRegistry();
registry.install(defineExtension({ name: "es064", tasks: [Scheduler, Transition] }));
const reports: string[] = [];
const harness = await Harness.open(
	storage,
	{
		models: createModels(),
		registry,
		onReport: (error, info) => {
			reports.push(`${info.type}: ${error instanceof Error ? error.message : String(error)}`);
		},
	},
	context,
);
const root = await harness.root(context);
const idPath = join(dir, "scheduler-id.txt");

if (mode === "start") {
	const net = forkJoinNet("effect", killAt === "sleep" ? "sleep" : "deterministic");
	const schedulerId = await root.commit(async (tx) => {
		const marking = await tx.doc(Marking, root.id);
		marking.places.start = 1;
		marking.log.push("initial marking start=1");
		return tx.createTask(Scheduler, { net }, { ownership: { kind: "conversation" } });
	}, context);
	writeFileSync(idPath, String(schedulerId));
	console.log(`child pid=${process.pid} started scheduler ${schedulerId}, killAt=${probe.killAt}`);
	harness.resume();
	// Stay alive: the parent SIGKILLs this process at the marker. The interval keeps the event loop alive even when the
	// Harness holds no timer of its own.
	setInterval(() => {}, 1000);
	await new Promise(() => {});
} else {
	const schedulerId = Number(readFileSync(idPath, "utf8")) as TaskId<SchedulerResult>;
	const openedAt = Date.now();
	// Read the records before any task code runs. `Harness.open()` already turned `running` tasks back to `pending`
	// and counted the restart (scheduler.ts `open()`).
	const beforeScheduler = await harness.getTask(schedulerId, context);
	const beforeTransitions = (await harness.inspect(context)).tasks.map((task) => task.record).filter((task) => task.kind === "es064.transition");
	const beforeMarking = await harness.snapshot(Marking, root.id, context);
	console.log(`child pid=${process.pid} resuming scheduler ${schedulerId}; scheduler state before resume: ${JSON.stringify(beforeScheduler?.state)} restarts=${beforeScheduler?.restarts}`);
	for (const task of beforeTransitions) console.log(`  transition ${task.id} before resume: ${JSON.stringify(task.state)} restarts=${task.restarts}`);
	const settled = await harness.waitForTask(schedulerId, context);
	const finishedAt = Date.now();
	const marking = await harness.snapshot(Marking, root.id, context);
	const afterTransitions = (await harness.inspect(context)).tasks.map((task) => task.record).filter((task) => task.kind === "es064.transition");
	const summary = {
		openedAt,
		finishedAt,
		before: {
			scheduler: { state: beforeScheduler?.state, restarts: beforeScheduler?.restarts ?? 0 },
			transitions: beforeTransitions.map((task) => ({ id: task.id, state: task.state, restarts: task.restarts ?? 0 })),
			markingLog: beforeMarking?.log ?? [],
			places: beforeMarking?.places ?? {},
		},
		after: {
			outcome: settled.state.outcome,
			places: marking?.places ?? {},
			inFlight: marking?.inFlight ?? {},
			firings: marking?.firings ?? 0,
			markingLog: marking?.log ?? [],
			liveTransitions: afterTransitions.length,
		},
		reports,
		events: probe.events,
	};
	await harness.close(context);
	writeFileSync(join(dir, "resume-summary.json"), JSON.stringify(summary, null, 2));
	console.log("resume child wrote resume-summary.json");
}
