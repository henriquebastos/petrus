// ES-064 probe p3: abort and a stale completion that arrives after the abort, against the public API.
// Run from the scratch monorepo root:
//   node --conditions=source --experimental-strip-types es064-probes/p3-cancellation.ts
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { createRegistry, defineExtension, Harness, type TaskId } from "../packages/durable/src/index.ts";
import { openNodeSqliteStorage } from "../packages/durable/src/storage/sqlite/node.ts";
import { assert, effectsLogPath, forkJoinNet, Marking, probe, Scheduler, type SchedulerResult, Transition, type TransitionResult } from "./toy-net.ts";

const context = BACKGROUND_CONTEXT;
const registry = createRegistry();
registry.install(defineExtension({ name: "es064", tasks: [Scheduler, Transition] }));
const EXTERNAL_CALL_MS = 800;

type Opened = { harness: Harness; schedulerId: TaskId<SchedulerResult>; rootId: string; dir: string };

async function openNet(name: string): Promise<Opened> {
	const dir = mkdtempSync(join(tmpdir(), `es064-p3-${name}-`));
	probe.dir = dir;
	probe.events = [];
	probe.effectLatencyMs = EXTERNAL_CALL_MS;
	const reports: string[] = [];
	const harness = await Harness.open(
		await openNodeSqliteStorage(join(dir, "session.sqlite")),
		{ models: createModels(), registry, onReport: (error, info) => reports.push(`${info.type}: ${error instanceof Error ? error.message : String(error)}`) },
		context,
	);
	const root = await harness.root(context);
	const schedulerId = await root.commit(async (tx) => {
		const marking = await tx.doc(Marking, root.id);
		marking.places.start = 1;
		return tx.createTask(Scheduler, { net: forkJoinNet("effect", "deterministic") }, { ownership: { kind: "conversation" } });
	}, context);
	harness.resume();
	probe.events.push(`reports:${JSON.stringify(reports)}`);
	return { harness, schedulerId, rootId: root.id, dir };
}

/** The work_a firing task once its run invocation has started its external call. */
async function workAInFlight(harness: Harness): Promise<TaskId<TransitionResult>> {
	const deadline = Date.now() + 5000;
	for (;;) {
		const inspection = await harness.inspect(context);
		const workA = inspection.tasks.find((task) => task.record.kind === "es064.transition" && (task.record.input as { transition: string }).transition === "work_a");
		if (workA !== undefined && workA.state.kind === "running" && probe.events.some((e) => e.startsWith("external effect done for work_a"))) {
			return workA.record.id as TaskId<TransitionResult>;
		}
		if (Date.now() > deadline) throw new Error("work_a never reached its external call");
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
}

function effectCount(): number {
	return existsSync(effectsLogPath()) ? readFileSync(effectsLogPath(), "utf8").trim().split("\n").filter(Boolean).length : 0;
}

function eventIndex(prefix: string): number {
	return probe.events.findIndex((event) => event.startsWith(prefix));
}

// --- Scenario A: abort the firing task itself while its external call is in flight; the completion arrives late.
{
	console.log("\n=== A: abortTask(work_a) during its external call; stale completion afterwards");
	const { harness, schedulerId, rootId, dir } = await openNet("a");
	const workAId = await workAInFlight(harness);
	const abortedAt = Date.now();
	const mark = await harness.abortTask(workAId, context);
	const abortReturnedAfter = Date.now() - abortedAt;
	console.log(`  abortTask -> ${mark} after ${abortReturnedAfter} ms`);
	const workA = await harness.waitForTask(workAId, context);
	const scheduler = await harness.waitForTask(schedulerId, context);
	const marking = await harness.snapshot(Marking, rootId, context);
	console.log("  work_a outcome:", JSON.stringify(workA.state.outcome));
	console.log("  scheduler outcome:", JSON.stringify(scheduler.state.outcome));
	console.log("  marking log:");
	for (const line of marking?.log ?? []) console.log(`    ${line}`);
	console.log("  events:");
	for (const line of probe.events) console.log(`    ${line}`);

	assert(mark === "marked", "abortTask returned `marked` for a running task");
	assert(abortReturnedAfter >= EXTERNAL_CALL_MS - 50, `abortTask joined the active run invocation: it returned only after the ${EXTERNAL_CALL_MS} ms external call (observed ${abortReturnedAfter} ms)`);
	assert(eventIndex("external call answered for work_a#2; signal.aborted=true") >= 0, "the phase saw runtime.signal.aborted=true when its external call answered");
	assert(eventIndex("stale completion rejected for work_a#2 (phase context): This operation was aborted") >= 0, "layer 1: the late runtime.commit() with the phase context was rejected by the cancelled invocation context");
	assert(eventIndex(`stale completion rejected for work_a#2 (background context): Task ${workAId} has a durable abort mark`) >= 0, "layer 2: the same commit with a never-cancelled context was rejected by the durable abort mark on the Session line");
	assert(eventIndex("stale completion COMMITTED") < 0, "no stale completion was committed");
	assert(eventIndex("abort handler for work_a#2") > eventIndex("stale completion rejected for work_a#2 (background context)"), "the abort handler ran in a fresh invocation after the run invocation ended");
	assert(workA.state.outcome.status === "aborted", `work_a outcome is aborted, not completed or faulted (observed ${workA.state.outcome.status})`);
	assert(marking?.log.some((l) => l.startsWith("lost work_a#2 outcome=aborted")), "projection recorded the firing as lost; the stale result produced no token");
	assert((marking?.places.a_done ?? 0) === 0 && marking?.places.a === 0, "no token in a_done and the consumed token in a was not restored (toy policy)");
	assert(marking?.places.b_done === 1 && (marking?.places.done ?? 0) === 0, "work_b's token waits in b_done; join never fires");
	assert(scheduler.state.outcome.status === "completed", "the scheduler itself ended quiescent (toy policy: it is not aborted by a lost firing)");
	assert(effectCount() === 1, "the external effect happened once and the abort did not undo it");
	await harness.close(context);
	rmSync(dir, { recursive: true, force: true });
}

// --- Scenario B: abort the owner (scheduler) while work_a is in flight: bottom-up cascade.
{
	console.log("\n=== B: abortTask(scheduler) during work_a's external call: cascade");
	const { harness, schedulerId, rootId, dir } = await openNet("b");
	const workAId = await workAInFlight(harness);
	const mark = await harness.abortTask(schedulerId, context);
	console.log(`  abortTask(scheduler) -> ${mark}`);
	const scheduler = await harness.waitForTask(schedulerId, context);
	const workA = await harness.getTask(workAId, context);
	const marking = await harness.snapshot(Marking, rootId, context);
	console.log("  scheduler outcome:", JSON.stringify(scheduler.state.outcome));
	console.log("  work_a record state:", JSON.stringify(workA?.state));
	console.log("  marking log:");
	for (const line of marking?.log ?? []) console.log(`    ${line}`);
	console.log("  events:");
	for (const line of probe.events) console.log(`    ${line}`);

	assert(mark === "marked", "abortTask returned `marked` for the waiting scheduler");
	assert(workA?.state.status === "terminal" && workA.state.outcome.status === "aborted", "the owned firing task was aborted by the cascade");
	assert(eventIndex("stale completion rejected for work_a#2 (background context)") >= 0, "work_a's late completion was rejected at the durable gate");
	assert(eventIndex("stale completion COMMITTED") < 0, "no stale completion was committed");
	assert(eventIndex("abort handler for work_a#2") < eventIndex("scheduler abort handler"), "abort ran bottom-up: the firing's abort handler before the scheduler's");
	assert(scheduler.state.outcome.status === "aborted", "the scheduler ended aborted");
	assert(!marking?.log.some((l) => l.startsWith("project work_") || l.startsWith("lost work_")), "no projection ran after the abort mark: the phase did not run again");
	assert(marking?.log.some((l) => l.startsWith("scheduler aborted; inFlight=") && l.includes("work_a")), "the marking still lists work_a in flight: the toy records unprojected work at abort");
	// The deterministic work_b firing completed before the abort; its committed outcome was never projected.
	const unprojected: string[] = [];
	for (const id of Object.keys(marking?.inFlight ?? {})) {
		const record = await harness.getTask(Number(id) as TaskId<TransitionResult>, context);
		unprojected.push(`${id}:${(marking?.inFlight ?? {})[id]?.transition}:${record?.state.status}/${record?.state.status === "terminal" ? record.state.outcome.status : "-"}`);
	}
	console.log(`  in-flight firings at abort: ${unprojected.join(" ")}`);
	assert(unprojected.some((u) => u.includes(":work_b:terminal/completed")), "work_b's completed outcome exists in storage but was never projected onto the marking: the owner abort skipped the projection phase");
	assert(effectCount() === 1, "the external effect happened once and was not undone");
	await harness.close(context);
	rmSync(dir, { recursive: true, force: true });
}

// --- Scenario C: conversation-level abort reaches the conversation-owned scheduler and its firings.
{
	console.log("\n=== C: root.abort() during work_a's external call");
	const { harness, schedulerId, rootId, dir } = await openNet("c");
	await workAInFlight(harness);
	const root = (await harness.conversation(rootId, context))!;
	const startedAt = Date.now();
	await root.abort(context);
	console.log(`  root.abort resolved after ${Date.now() - startedAt} ms`);
	const scheduler = await harness.getTask(schedulerId, context);
	const inspection = await harness.inspect(context);
	console.log("  scheduler record state:", JSON.stringify(scheduler?.state));
	assert(scheduler?.state.status === "terminal" && scheduler.state.outcome.status === "aborted", "root.abort() resolved only once the conversation-owned scheduler was terminal aborted");
	assert(inspection.tasks.length === 0, "no live task after root.abort()");
	assert(eventIndex("abort handler for work_a#2") < eventIndex("scheduler abort handler"), "cascade order held for the conversation abort too");
	assert(effectCount() === 1, "the external effect happened once and was not undone");
	await harness.close(context);
	rmSync(dir, { recursive: true, force: true });
}

// --- Scenario D: abort after terminal is a no-op receipt.
{
	console.log("\n=== D: abortTask() on a terminal task");
	probe.effectLatencyMs = 0;
	const { harness, schedulerId, dir } = await openNet("d");
	const settled = await harness.waitForTask(schedulerId, context);
	const mark = await harness.abortTask(schedulerId, context);
	const again = await harness.getTask(schedulerId, context);
	console.log(`  abortTask(terminal scheduler) -> ${mark}`);
	assert(settled.state.outcome.status === "completed", "the net completed with no abort");
	assert(mark === "terminal", "abortTask on a terminal task returns `terminal`");
	assert(again?.state.status === "terminal" && again.state.outcome.status === "completed", "the terminal outcome did not change");
	await harness.close(context);
	rmSync(dir, { recursive: true, force: true });
}

console.log("\np3 PASS");
