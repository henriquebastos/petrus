// ES-065 probe p4: does Pi Durable at bdd9f03 support the stage-driven coordinator (dossier D1, 3a1)?
// Assertions A1 to A7. MemoryStorage, fake clock, no model, no Petrus code.
// Run from the scratch monorepo root:
//   node --conditions=source --experimental-strip-types es065-probes/p4-stage-driven-coordinator.ts
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import {
	type CommitPublication,
	createRegistry,
	defineExtension,
	type EntryId,
	Harness,
	MemoryStorage,
	type SetTimer,
	type TaskId,
} from "../packages/durable/src/index.ts";
import {
	assert,
	type Batch,
	Coordinator,
	Firing,
	type FiringResult,
	Instance,
	Marking,
	note,
	type OccurrenceData,
	probe,
	stage,
	type StageResult,
	Staging,
	type StepResult,
} from "./p4-net.ts";

const context = BACKGROUND_CONTEXT;
const registry = createRegistry();
registry.install(defineExtension({ name: "p4", tasks: [Coordinator, Firing] }));

type FakeTimer = { delayMs: number; callback: () => void; disarmed: boolean };

/** Fake clock: `now` is a variable; foreground timers are recorded and never fire; background timers are declined. */
function fakeClock(start: number) {
	const state = { clock: start, armed: [] as FakeTimer[] };
	const setTimer: SetTimer = (callback, delayMs, options) => {
		if (options.background) return undefined;
		const timer: FakeTimer = { delayMs, callback, disarmed: false };
		state.armed.push(timer);
		return () => {
			timer.disarmed = true;
		};
	};
	return { state, now: () => state.clock, setTimer };
}

type World = Awaited<ReturnType<typeof openWorld>>;

async function openWorld(name: string) {
	probe.events = [];
	probe.stepGate = undefined;
	probe.callbackGate = undefined;
	probe.poison = "throw";
	const clock = fakeClock(1_000_000);
	const storage = new MemoryStorage();
	const reports: string[] = [];
	const harness = await Harness.open(
		storage,
		{
			models: createModels(),
			registry,
			now: clock.now,
			setTimer: clock.setTimer,
			onReport: (error, info) => reports.push(`${info.type}: ${error instanceof Error ? error.message : String(error)}`),
		},
		context,
	);
	const publications: CommitPublication[] = [];
	harness.subscribeCommits((publication) => publications.push(publication));
	const root = await harness.root(context);
	harness.resume();
	console.log(`\n--- world ${name}: root conversation ${root.id}`);
	return { name, harness, storage, root, clock, reports, publications };
}

/** Host stage: dossier 5b6 "a host commit may create a conversation-owned task". */
async function hostStage(world: World, key: string, batch: Batch): Promise<StageResult> {
	const result = await world.root.commit((tx) => stage(tx, world.root.id, key, batch), context);
	note(`host stage key=${key} receipt=${result.receipt} saw=${result.saw} created=${result.created}`);
	return result;
}

async function coordinatorRecords(world: World) {
	const page = await world.storage.scanTasks({ kind: "p4.coordinator" }, 1000, undefined, context);
	return page.items;
}

async function quiescent(world: World): Promise<void> {
	await world.harness.waitForIdle(context);
}

function taskChanges(publication: CommitPublication, kind: string) {
	return publication.changes.flatMap((change) => (change.type === "task" && change.value.kind === kind ? [change.value] : []));
}

function docChanges(publication: CommitPublication, kind: string) {
	return publication.changes.flatMap((change) => (change.type === "document" && change.record.kind === kind ? [change] : []));
}

function entryChanges(publication: CommitPublication) {
	return publication.changes.flatMap((change) => (change.type === "entry" ? [change.value] : []));
}

/** The seq of the commit that stored the terminal record of `id`. */
function terminalSeq(world: World, id: number): number | undefined {
	return world.publications.find((publication) =>
		publication.changes.some((change) => change.type === "task" && change.value.id === id && change.value.state.status === "terminal"),
	)?.seq;
}

/** Every status a task record went through, in seq order. */
function statusHistory(world: World, id: number): string[] {
	const out: string[] = [];
	for (const publication of world.publications) {
		for (const change of publication.changes) {
			if (change.type === "task" && change.value.id === id) out.push(`${publication.seq}:${change.value.state.status}`);
		}
	}
	return out;
}

/** Dossier 6a1: "at most one non-terminal coordinator exists per instance at any seq". Checked over every commit. */
function checkOneLiveCoordinatorPerSeq(world: World): { maxLive: number; at: number } {
	const live = new Map<number, string>();
	let maxLive = 0;
	let at = 0;
	for (const publication of world.publications) {
		for (const record of taskChanges(publication, "p4.coordinator")) {
			if (record.state.status === "terminal") live.delete(record.id);
			else live.set(record.id, record.state.status);
		}
		if (live.size > maxLive) {
			maxLive = live.size;
			at = publication.seq;
		}
	}
	return { maxLive, at };
}

async function undelivered(world: World): Promise<string[]> {
	const staging = await world.harness.snapshot(Staging, world.root.id, context);
	return (staging?.batches ?? []).filter((entry) => !entry.delivered).map((entry) => entry.key);
}

async function liveCoordinators(world: World): Promise<string[]> {
	return (await coordinatorRecords(world)).filter((record) => record.state.status !== "terminal").map((record) => `${record.id}:${record.state.status}`);
}

function deferred() {
	let resolve!: () => void;
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

async function until(check: () => boolean | Promise<boolean>, what: string): Promise<void> {
	const deadline = Date.now() + 5000;
	while (!(await check())) {
		if (Date.now() > deadline) throw new Error(`timeout waiting for ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 2));
	}
}

const grades: string[] = [];
function grade(id: string, text: string): void {
	grades.push(`${id} PASS ${text}`);
	console.log(`  ${id} PASS: ${text}`);
}

// ═══ World 1: A1, A2, A3, A7 on one instance ═══════════════════════════════════════════════════════════════════════
{
	const world = await openWorld("w1");
	const { harness, root, publications } = world;

	// --- A1 host stage with no coordinator
	console.log("\n=== A1: host stage with no coordinator");
	const a1 = await hostStage(world, "k1", { p: 1 });
	assert(a1.receipt === "staged" && a1.saw === "absent" && a1.created !== null, `stage receipt=${a1.receipt} saw=${a1.saw} created=${a1.created}`);
	const c1 = a1.created as TaskId<StepResult>;
	const c1Settled = await harness.waitForTask(c1, context);
	await quiescent(world);
	const c1Record = await harness.getTask(c1, context);
	const coordinatorsAfterA1 = await coordinatorRecords(world);
	const instanceAfterA1 = await harness.snapshot(Instance, root.id, context);
	const markingAfterA1 = await harness.snapshot(Marking, root.id, context);
	assert(coordinatorsAfterA1.length === 1, `exactly one p4.coordinator task exists (observed ${coordinatorsAfterA1.length})`);
	assert(c1Record?.owner === undefined && c1Record?.conversationId === root.id && c1Record.background === false, `coordinator ${c1} is owned by the conversation (owner=${c1Record?.owner}, conversationId=${c1Record?.conversationId})`);
	assert(instanceAfterA1?.coordinator === c1, `instance.coordinator records ${c1} (observed ${instanceAfterA1?.coordinator})`);
	assert(c1Settled.state.outcome.status === "completed", `coordinator outcome ${JSON.stringify(c1Settled.state.outcome)}`);
	assert(markingAfterA1?.places.p === 1, `marking p=1 after the step (observed ${JSON.stringify(markingAfterA1?.places)})`);
	assert((await undelivered(world)).length === 0, "no undelivered batch");
	const c1TerminalSeq = terminalSeq(world, c1);
	const c1TerminalPublication = publications.find((publication) => publication.seq === c1TerminalSeq)!;
	const c1MarkingChange = docChanges(c1TerminalPublication, "p4.marking");
	const c1StagingChange = docChanges(c1TerminalPublication, "p4.staging");
	const c1Entries = entryChanges(c1TerminalPublication);
	console.log(`  terminal commit seq=${c1TerminalSeq}: marking changes=${c1MarkingChange.length} staging changes=${c1StagingChange.length} entries=${c1Entries.map((entry) => entry.kind).join(",")} task statuses=${statusHistory(world, c1).join(" ")}`);
	assert(c1MarkingChange.length === 1 && (c1MarkingChange[0]!.value as { places: Batch }).places.p === 1, "the marking change is in the coordinator's terminal commit (same seq)");
	assert(c1StagingChange.length === 1 && c1Entries.length === 1 && c1Entries[0]!.kind === "p4.occurrence", "the staging change and the p4.occurrence entry are in the same commit");
	assert(!statusHistory(world, c1).some((status) => status.endsWith(":completing")), `the coordinator was never held in completing (${statusHistory(world, c1).join(" ")})`);
	grade("A1", `one conversation-owned coordinator ${c1}; step commit seq=${c1TerminalSeq} holds terminal + marking + staging + entry`);

	// --- A2 two host stages racing
	console.log("\n=== A2: Promise.all of two host stages");
	const countBefore = (await coordinatorRecords(world)).length;
	const [a2a, a2b] = await Promise.all([hostStage(world, "k2", { p: 2 }), hostStage(world, "k3", { q: 3 })]);
	await quiescent(world);
	const coordinatorsAfterA2 = await coordinatorRecords(world);
	const createdInA2 = coordinatorsAfterA2.length - countBefore;
	const markingAfterA2 = await harness.snapshot(Marking, root.id, context);
	console.log(`  stage k2: receipt=${a2a.receipt} saw=${a2a.saw} created=${a2a.created}; stage k3: receipt=${a2b.receipt} saw=${a2b.saw} created=${a2b.created}`);
	console.log(`  coordinators created by A2: ${createdInA2}; marking=${JSON.stringify(markingAfterA2?.places)}`);
	assert(createdInA2 === 1, `exactly one coordinator created by the two racing stages (observed ${createdInA2})`);
	assert([a2a, a2b].filter((result) => result.created !== null).length === 1, "exactly one of the two stages created it; the other saw a live record");
	assert((await undelivered(world)).length === 0, "both batches delivered");
	assert(markingAfterA2?.places.p === 3 && markingAfterA2?.places.q === 3, `final marking is the sum: p=3 q=3 (observed ${JSON.stringify(markingAfterA2?.places)})`);
	assert((await liveCoordinators(world)).length === 0, "no non-terminal coordinator at quiescence");
	grade("A2", `1 coordinator for 2 racing stages (saw ${a2a.saw}/${a2b.saw}); marking p=3 q=3`);

	// --- A3 stage racing a running step
	console.log("\n=== A3: host stage while the coordinator's step is running (before its callback)");
	const gate = deferred();
	probe.stepGate = gate.promise;
	const a3Trigger = await hostStage(world, "k4", { p: 10 });
	const c3 = a3Trigger.created as TaskId<StepResult>;
	assert(c3 !== null, `stage k4 created coordinator ${c3} (saw ${a3Trigger.saw})`);
	await until(() => probe.events.includes(`step waiting at gate task=${c3}`), "coordinator at the gate");
	const c3WhileGated = await harness.getTask(c3, context);
	const a3Racing = await hostStage(world, "k5", { q: 10 });
	console.log(`  coordinator ${c3} record status while gated: ${c3WhileGated?.state.status}; racing stage k5 saw=${a3Racing.saw} created=${a3Racing.created}`);
	probe.stepGate = undefined;
	gate.resolve();
	const c3Settled = await harness.waitForTask(c3, context);
	await quiescent(world);
	const markingAfterA3 = await harness.snapshot(Marking, root.id, context);
	const c3Result = c3Settled.state.outcome.status === "completed" ? c3Settled.state.outcome.result : undefined;
	const deliveredByC3 = c3Result?.batches ?? [];
	const path = deliveredByC3.includes("k5") ? "delivered by the gated step's callback" : "delivered by a coordinator created by the stage";
	console.log(`  coordinator ${c3} delivered [${deliveredByC3.join(",")}]; path: ${path}; marking=${JSON.stringify(markingAfterA3?.places)}`);
	assert(c3WhileGated?.state.status === "running", `the coordinator record was running while gated (observed ${c3WhileGated?.state.status})`);
	assert(a3Racing.receipt === "staged" && a3Racing.saw === "running" && a3Racing.created === null, `the racing stage saw running and created nothing (saw=${a3Racing.saw} created=${a3Racing.created})`);
	assert((await undelivered(world)).length === 0, "no undelivered batch at quiescence");
	assert((await liveCoordinators(world)).length === 0, "no non-terminal coordinator at quiescence");
	assert(markingAfterA3?.places.p === 13 && markingAfterA3?.places.q === 13, `marking p=13 q=13 (observed ${JSON.stringify(markingAfterA3?.places)})`);
	grade("A3", `${path}; racing stage saw=${a3Racing.saw} created=${a3Racing.created}`);

	// --- A3b the other path of 6a1: a stage that lands while the callback holds the line
	console.log("\n=== A3b: host stage issued while the coordinator's callback holds the Session line");
	const callbackGate = deferred();
	probe.callbackGate = callbackGate.promise;
	const a3bTrigger = await hostStage(world, "k6", { p: 100 });
	const c4 = a3bTrigger.created as TaskId<StepResult>;
	await until(() => probe.events.includes(`step in callback at gate task=${c4}`), "coordinator inside its callback");
	let racingSettled = false;
	const racing = hostStage(world, "k7", { q: 100 }).then((result) => {
		racingSettled = true;
		return result;
	});
	await new Promise((resolve) => setTimeout(resolve, 20));
	const racingBlocked = !racingSettled;
	probe.callbackGate = undefined;
	callbackGate.resolve();
	const a3bRacing = await racing;
	const c4Settled = await harness.waitForTask(c4, context);
	await quiescent(world);
	const c4Batches = c4Settled.state.outcome.status === "completed" ? c4Settled.state.outcome.result.batches : [];
	console.log(`  stage k7 was blocked while the callback held the line: ${racingBlocked}; after release it saw=${a3bRacing.saw} created=${a3bRacing.created}; coordinator ${c4} delivered [${c4Batches.join(",")}]`);
	assert(racingBlocked, "the host stage did not settle while the step callback held the Session line");
	assert(a3bRacing.saw === "terminal" && a3bRacing.created !== null, `the stage queued behind the step commit saw terminal and created coordinator ${a3bRacing.created}`);
	assert(c4Batches.join() === "k6", `the gated step delivered only what it read before the stage (observed [${c4Batches.join(",")}])`);
	const c5Settled = await harness.waitForTask(a3bRacing.created as TaskId<StepResult>, context);
	assert(c5Settled.state.outcome.status === "completed" && c5Settled.state.outcome.result.batches.join() === "k7", `the next coordinator delivered k7 (${JSON.stringify(c5Settled.state.outcome)})`);
	assert((await undelivered(world)).length === 0 && (await liveCoordinators(world)).length === 0, "no undelivered batch and no non-terminal coordinator at quiescence");
	grade("A3b", `stage queued behind the step commit saw=terminal, created ${a3bRacing.created}; ${c4} delivered [k6], ${a3bRacing.created} delivered [k7]`);

	// --- A7 annotations as entries
	console.log("\n=== A7: p4.occurrence entries in seq order, snapshotAsOf at each");
	const entries = (await root.entries({ order: "ascending" }, 100, undefined, context)).items;
	const occurrences = entries.filter((entry) => entry.kind === "p4.occurrence");
	console.log(`  entries via Conversation.entries(): ${entries.map((entry) => `${entry.id}:${entry.kind}`).join(" ")}`);
	// Interleaving: the seq of each entry's commit, and whether that commit changed the marking.
	const timeline: string[] = [];
	for (const publication of publications) {
		const kinds = [
			...entryChanges(publication).map((entry) => `entry#${entry.id}(${entry.kind})`),
			...docChanges(publication, "p4.marking").map(() => "marking"),
			...docChanges(publication, "p4.staging").map(() => "staging"),
			...docChanges(publication, "p4.instance").map(() => "instance"),
			...taskChanges(publication, "p4.coordinator").map((record) => `coordinator#${record.id}:${record.state.status}`),
		];
		if (kinds.length > 0) timeline.push(`seq=${publication.seq} ${kinds.join(" ")}`);
	}
	for (const line of timeline) console.log(`    ${line}`);
	const staging = await harness.snapshot(Staging, root.id, context);
	const batchByKey = new Map((staging?.batches ?? []).map((entry) => [entry.key, entry.batch]));
	const expected: Batch = {};
	let lastEntryId = 0;
	let lastSeq = 0;
	for (const entry of occurrences) {
		const data = entry.data as OccurrenceData;
		for (const key of data.batches) {
			for (const [place, count] of Object.entries(batchByKey.get(key) ?? {})) expected[place] = (expected[place] ?? 0) + count;
		}
		const asOf = await harness.snapshotAsOf(Marking, root.id, entry.id as EntryId, context);
		const seq = publications.find((publication) => entryChanges(publication).some((candidate) => candidate.id === entry.id))?.seq ?? 0;
		const markingInSameCommit = docChanges(publications.find((publication) => publication.seq === seq)!, "p4.marking").length === 1;
		console.log(`  occurrence entry ${entry.id} seq=${seq} step=${data.step} batches=[${data.batches.join(",")}] snapshotAsOf=${JSON.stringify(asOf?.places)} expected=${JSON.stringify(expected)} byTaskId=${entry.byTaskId}`);
		assert(entry.id > lastEntryId && seq > lastSeq, "entry ids and commit seqs increase together");
		assert(markingInSameCommit, `the marking changed in the same commit (seq=${seq}) as the entry`);
		assert(JSON.stringify(asOf?.places) === JSON.stringify(expected) && asOf?.steps === data.step, `snapshotAsOf(entry ${entry.id}) is the marking as of step ${data.step}`);
		assert(entry.byTaskId === data.coordinator, `entry.byTaskId=${entry.byTaskId} is the coordinator that wrote it`);
		lastEntryId = entry.id;
		lastSeq = seq;
	}
	assert(occurrences.length === 5, `five occurrence entries, one per step (observed ${occurrences.length})`);
	grade("A7", `${occurrences.length} p4.occurrence entries read via Conversation.entries(); each snapshotAsOf matches the step's marking`);

	const liveness = checkOneLiveCoordinatorPerSeq(world);
	assert(liveness.maxLive <= 1, `world 1: at most one non-terminal coordinator at any seq (max ${liveness.maxLive})`);
	assert(world.reports.length === 0, `no onReport in world 1 (${JSON.stringify(world.reports)})`);
	await harness.close(context);
}

// ═══ World 2: A4 faulted coordinator ═══════════════════════════════════════════════════════════════════════════════
{
	const world = await openWorld("w2");
	const { harness, root } = world;
	console.log("\n=== A4: poison batch faults the coordinator; later stages create fresh coordinators");
	probe.poison = "throw";
	const poisoned = await hostStage(world, "poison-1", { p: 100 });
	const c1 = poisoned.created as TaskId<StepResult>;
	const c1Settled = await harness.waitForTask(c1, context);
	await quiescent(world);
	const c1Record = await harness.getTask(c1, context);
	const stepStartsForC1 = probe.events.filter((event) => event === `step start task=${c1} restarts=0`).length;
	console.log(`  coordinator ${c1} state=${JSON.stringify(c1Record?.state)} restarts=${c1Record?.restarts ?? 0} step invocations=${stepStartsForC1} reports=${JSON.stringify(world.reports)}`);
	assert(c1Settled.state.status === "terminal" && c1Settled.state.outcome.status === "faulted", `coordinator ${c1} is terminal faulted (observed ${c1Settled.state.outcome.status})`);
	assert(stepStartsForC1 === 1 && (c1Record?.restarts ?? 0) === 0, "the faulted step was not rerun");
	assert(world.reports.some((report) => report.startsWith("task_faulted: poison batch poison-1")), "onReport received task_faulted");
	assert((await undelivered(world)).join() === "poison-1", "the poison batch stays undelivered");
	assert((await liveCoordinators(world)).length === 0, "no non-terminal coordinator");

	const duplicate = await hostStage(world, "poison-1", { p: 100 });
	assert(duplicate.receipt === "duplicate" && duplicate.saw === "terminal" && duplicate.created !== null, `duplicate stage: receipt=${duplicate.receipt} saw=${duplicate.saw} created=${duplicate.created}`);
	const c2 = duplicate.created as TaskId<StepResult>;
	const c2Settled = await harness.waitForTask(c2, context);
	await quiescent(world);
	assert(c2Settled.state.outcome.status === "faulted", `coordinator ${c2} created by the duplicate faulted on the same poison (observed ${c2Settled.state.outcome.status})`);

	const fresh = await hostStage(world, "fresh-1", { q: 7 });
	assert(fresh.receipt === "staged" && fresh.saw === "terminal" && fresh.created !== null, `new-key stage: receipt=${fresh.receipt} saw=${fresh.saw} created=${fresh.created}`);
	const c3 = fresh.created as TaskId<StepResult>;
	const c3Settled = await harness.waitForTask(c3, context);
	await quiescent(world);
	assert(c3Settled.state.outcome.status === "faulted", `coordinator ${c3} faulted too: the poison is still first in staging (observed ${c3Settled.state.outcome.status})`);
	assert((await undelivered(world)).join() === "poison-1,fresh-1", `both batches undelivered (observed ${(await undelivered(world)).join()})`);

	// Variant: the step skips poison (the fixed code), then a redelivered key wakes the instance (dossier 9i).
	probe.poison = "skip";
	const wake = await hostStage(world, "poison-1", { p: 100 });
	assert(wake.receipt === "duplicate" && wake.saw === "terminal" && wake.created !== null, `redelivery after the fix: receipt=${wake.receipt} saw=${wake.saw} created=${wake.created}`);
	const c4 = wake.created as TaskId<StepResult>;
	const c4Settled = await harness.waitForTask(c4, context);
	await quiescent(world);
	const marking = await harness.snapshot(Marking, root.id, context);
	const coordinators = await coordinatorRecords(world);
	console.log(`  coordinators: ${coordinators.map((record) => `${record.id}:${record.state.status}/${record.state.status === "terminal" ? record.state.outcome.status : "-"}`).join(" ")}; marking=${JSON.stringify(marking?.places)}`);
	assert(c4Settled.state.outcome.status === "completed" && c4Settled.state.outcome.result.batches.join() === "fresh-1", `coordinator ${c4} delivered fresh-1 and skipped the poison (${JSON.stringify(c4Settled.state.outcome)})`);
	assert((await undelivered(world)).length === 0, "no undelivered batch after the fix");
	assert(marking?.places.q === 7 && marking.places.p === undefined, `marking q=7, p absent (observed ${JSON.stringify(marking?.places)})`);
	assert(coordinators.length === 4, `four coordinators in total (observed ${coordinators.length})`);
	const liveness = checkOneLiveCoordinatorPerSeq(world);
	assert(liveness.maxLive <= 1, `world 2: at most one non-terminal coordinator at any seq (max ${liveness.maxLive})`);
	grade("A4", `c${c1} faulted once, not rerun; duplicate and new key each created a fresh coordinator (${c2}, ${c3}); after the fix ${c4} delivered`);
	await harness.close(context);
}

// ═══ World 3: A5 firing terminal commit ═════════════════════════════════════════════════════════════════════════════
{
	const world = await openWorld("w3");
	const { harness, root, publications } = world;
	console.log("\n=== A5: a firing's run commit: terminal + stage + new coordinator in one seq");
	const seed = await hostStage(world, "seed", { p: 1 });
	await harness.waitForTask(seed.created as TaskId<StepResult>, context);
	await quiescent(world);
	const coordinatorsBefore = await coordinatorRecords(world);
	assert(coordinatorsBefore.length === 1 && coordinatorsBefore[0]!.state.status === "terminal", "the recorded coordinator is terminal before the firing");
	const firingId = await root.commit(
		(tx) => tx.createTask(Firing, { transition: "t1", key: "t1#1", outcome: { q: 5 } }, { ownership: { kind: "conversation" } }),
		context,
	);
	const firing = await harness.waitForTask(firingId, context);
	await quiescent(world);
	const result = firing.state.outcome.status === "completed" ? (firing.state.outcome.result as FiringResult) : undefined;
	const seq = terminalSeq(world, firingId);
	const publication = publications.find((candidate) => candidate.seq === seq)!;
	const newCoordinators = taskChanges(publication, "p4.coordinator");
	const stagingChange = docChanges(publication, "p4.staging");
	const instanceChange = docChanges(publication, "p4.instance");
	const firingRecord = await harness.getTask(firingId, context);
	console.log(`  firing ${firingId} outcome=${JSON.stringify(firing.state.outcome)} statuses=${statusHistory(world, firingId).join(" ")}`);
	console.log(`  commit seq=${seq}: new coordinators=${newCoordinators.map((record) => `${record.id}:${record.state.status}`).join(",")} staging changes=${stagingChange.length} instance changes=${instanceChange.length}`);
	assert(firing.state.outcome.status === "completed" && result?.receipt === "staged" && result.created !== null, `the firing staged its outcome and created coordinator ${result?.created}`);
	assert(newCoordinators.length === 1 && newCoordinators[0]!.state.status === "pending" && newCoordinators[0]!.owner === undefined, "one pending conversation-owned coordinator is in the firing's terminal commit");
	assert(stagingChange.length === 1 && (stagingChange[0]!.value as { batches: { key: string }[] }).batches.some((entry) => entry.key === "t1#1"), "the staged batch is in the same commit");
	assert(instanceChange.length === 1, "the instance document (coordinator id) changed in the same commit");
	assert(!statusHistory(world, firingId).some((status) => status.endsWith(":completing")), `the firing was never held in completing (${statusHistory(world, firingId).join(" ")})`);
	assert(firingRecord?.state.status === "terminal" && firingRecord.owner === undefined, "the firing record is terminal and conversation-owned");
	const second = await harness.waitForTask(result!.created as TaskId<StepResult>, context);
	const marking = await harness.snapshot(Marking, root.id, context);
	assert(second.state.outcome.status === "completed" && marking?.places.q === 5, `the new coordinator projected the outcome: marking ${JSON.stringify(marking?.places)}`);
	const liveness = checkOneLiveCoordinatorPerSeq(world);
	assert(liveness.maxLive <= 1, `world 3: at most one non-terminal coordinator at any seq (max ${liveness.maxLive})`);
	grade("A5", `firing ${firingId} terminal + staging + instance + coordinator ${result?.created} pending at seq=${seq}; never completing`);
	await harness.close(context);
}

// ═══ World 4: A6 abort, freeze first ═════════════════════════════════════════════════════════════════════════════════
{
	const world = await openWorld("w4");
	const { harness, root, clock, publications } = world;
	console.log("\n=== A6: freeze, then Conversation.abort() with a sleeping timer firing");
	const seed = await hostStage(world, "seed", { p: 1 });
	await harness.waitForTask(seed.created as TaskId<StepResult>, context);
	await quiescent(world);
	const timerId = await root.commit(
		(tx) => tx.createTask(Firing, { transition: "timer", key: "timer#1", outcome: { due: 1 }, timerMs: 3_600_000 }, { ownership: { kind: "conversation" } }),
		context,
	);
	await until(async () => (await harness.getTask(timerId, context))?.state.status === "sleeping", "timer firing sleeping");
	const sleeping = await harness.getTask(timerId, context);
	const clockAtFreeze = clock.state.clock;
	console.log(`  timer firing ${timerId} state=${JSON.stringify(sleeping?.state)} clock=${clockAtFreeze} armed timers=${clock.state.armed.map((timer) => timer.delayMs).join(",")}`);
	await root.commit(async (tx) => {
		(await tx.doc(Instance, root.id)).frozen = true;
	}, context);
	note("host committed frozen=true");
	const publicationsBeforeAbort = publications.length;
	const abortStarted = Date.now();
	await root.abort(context);
	console.log(`  root.abort() resolved after ${Date.now() - abortStarted} ms`);
	const timerAfter = await harness.getTask(timerId, context);
	const publicationsBeforeLate = publications.length;
	const late = await hostStage(world, "late", { p: 1 });
	const publicationsAfterLate = publications.length;
	const inspection = await harness.inspect(context);
	const staging = await harness.snapshot(Staging, root.id, context);
	console.log(`  timer firing after abort: ${JSON.stringify(timerAfter?.state)}; clock=${clock.state.clock}; timers fired=0 by construction; live tasks=${inspection.tasks.length}; commits during abort=${publicationsBeforeLate - publicationsBeforeAbort}`);
	console.log(`  late stage: receipt=${late.receipt} saw=${late.saw} created=${late.created}; publications for it=${publicationsAfterLate - publicationsBeforeLate}; staging keys=${(staging?.batches ?? []).map((entry) => entry.key).join(",")}`);
	assert(timerAfter?.state.status === "terminal" && timerAfter.state.outcome.status === "aborted", `the sleeping firing is terminal aborted (observed ${JSON.stringify(timerAfter?.state)})`);
	assert(clock.state.clock === clockAtFreeze && clock.state.clock === 1_000_000, "the fake clock did not advance");
	assert(probe.events.some((event) => event.startsWith(`firing abort stage timer task=${timerId} receipt=frozen created=null`)), "the firing's abort invocation staged and got receipt frozen, creating nothing");
	assert(late.receipt === "frozen" && late.saw === "none" && late.created === null, "a host stage after the freeze returns frozen and creates nothing");
	assert(publicationsAfterLate === publicationsBeforeLate, `the frozen stage published no commit (observed ${publicationsAfterLate - publicationsBeforeLate})`);
	assert((staging?.batches ?? []).every((entry) => entry.key === "seed"), "staging holds only the seed batch: neither the abort stage nor the late stage wrote");
	assert((await liveCoordinators(world)).length === 0 && inspection.tasks.length === 0, "no non-terminal coordinator and no live task after the abort");
	assert((await coordinatorRecords(world)).length === 1, "no coordinator was created after the freeze");
	const liveness = checkOneLiveCoordinatorPerSeq(world);
	assert(liveness.maxLive <= 1, `world 4: at most one non-terminal coordinator at any seq (max ${liveness.maxLive})`);
	grade("A6", `timer firing ${timerId} sleeping -> terminal aborted at clock ${clock.state.clock}; late stage frozen, 0 commits; 0 live tasks`);
	await harness.close(context);
}

console.log("\n=== summary");
for (const line of grades) console.log(`  ${line}`);
console.log("p4 PASS");
