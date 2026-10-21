// ES-065 probe p4 support: the "stage-driven coordinator" design (dossier D1, 3a1; 6a1, 6b2, 6d1) as a toy on
// @earendil-works/pi-durable at bdd9f03.
//
// TOY SEMANTICS, NOT PETRUS SEMANTICS. A batch is a map place -> count. A step adds every undelivered batch to the
// marking; there are no transitions, no bindings, no folds. The three documents, the stage commit, the coordinator step,
// and the firing's terminal-plus-stage commit follow the dossier text; nothing else does.
import { defineDoc, defineTask, type ConversationId, type TaskId, type Tx } from "../packages/durable/src/index.ts";

export type Batch = Record<string, number>;
export type MarkingDoc = { places: Record<string, number>; steps: number };
export type StagedBatch = { key: string; batch: Batch; delivered: boolean };
export type StagingDoc = { batches: StagedBatch[] };
export type InstanceDoc = { frozen: boolean; coordinator: number | null };

/** Dossier 1b8b: marking (rewindable, D3), staging, instance. */
export const Marking = defineDoc<MarkingDoc>({
	kind: "p4.marking",
	version: 1,
	scope: "conversation",
	history: "rewindable",
	fork: "asOf",
	initial: () => ({ places: {}, steps: 0 }),
	checkpointWhen: () => false,
});
export const Staging = defineDoc<StagingDoc>({
	kind: "p4.staging",
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	initial: () => ({ batches: [] }),
	checkpointWhen: () => false,
});
export const Instance = defineDoc<InstanceDoc>({
	kind: "p4.instance",
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	initial: () => ({ frozen: false, coordinator: null }),
	checkpointWhen: () => false,
});

/** Process-wide knobs the probe sets; none are persisted. */
export const probe = {
	/** When set, the coordinator's `step` awaits this promise before it opens its commit callback (A3). */
	stepGate: undefined as Promise<void> | undefined,
	/** When set, the coordinator's `step` awaits this promise inside its commit callback, after its reads, while it holds the Session line (A3b). */
	callbackGate: undefined as Promise<void> | undefined,
	/** What `step` does with a batch whose key starts with "poison" (A4): throw inside the callback, or skip it. */
	poison: "throw" as "throw" | "skip",
	/** Observations the probe asserts on; only meaningful in the same process. */
	events: [] as string[],
};

export function note(event: string): void {
	probe.events.push(event);
	console.log(`  [${new Date().toISOString()}] ${event}`);
}

export type Receipt = "staged" | "duplicate" | "frozen";
export type StageResult = {
	receipt: Receipt;
	/** Status the liveness test saw on the recorded coordinator: "none" (not tested), "absent", or the task status. */
	saw: string;
	/** Coordinator task created by this stage, if any. */
	created: TaskId<StepResult> | null;
};

/**
 * Dossier 6b2. One commit (host `root.commit` or a firing's `runtime.commit`): frozen -> `frozen`, nothing written;
 * else dedupe by key; in both branches, if any batch is undelivered, read the recorded coordinator through `tx.task`
 * (`src/types.ts:915`) and create one if it is absent or terminal.
 */
export async function stage(tx: Tx, conversationId: ConversationId, key: string, batch: Batch): Promise<StageResult> {
	const instance = await tx.doc(Instance, conversationId);
	if (instance.frozen) return { receipt: "frozen", saw: "none", created: null };
	const staging = await tx.doc(Staging, conversationId);
	let receipt: Receipt;
	if (staging.batches.some((entry) => entry.key === key)) {
		receipt = "duplicate";
	} else {
		staging.batches.push({ key, batch, delivered: false });
		receipt = "staged";
	}
	let saw = "none";
	let created: TaskId<StepResult> | null = null;
	if (staging.batches.some((entry) => !entry.delivered)) {
		const recorded = instance.coordinator === null ? undefined : await tx.task(instance.coordinator as TaskId);
		saw = recorded === undefined ? "absent" : recorded.state.status;
		if (recorded === undefined || recorded.state.status === "terminal") {
			created = await tx.createTask(Coordinator, null, { ownership: { kind: "conversation" } });
			instance.coordinator = created;
		}
	}
	return { receipt, saw, created };
}

export type StepResult = { step: number; batches: string[]; frozen: boolean };
export type OccurrenceData = { step: number; batches: string[]; coordinator: number };

/** Dossier 6a1, toy form: one commit reads the three documents, applies every undelivered batch, appends one
 * `p4.occurrence` entry, and returns the terminal outcome in the same callback. */
export const Coordinator = defineTask<null, { phase: "step" }, StepResult>({
	name: "p4.coordinator",
	version: 1,
	initial: () => ({ phase: "step" }),
	phases: {
		step: async (task, runtime, context) => {
			note(`step start task=${task.id} restarts=${task.restarts ?? 0}`);
			if (probe.stepGate !== undefined) {
				note(`step waiting at gate task=${task.id}`);
				await probe.stepGate;
				note(`step gate released task=${task.id}`);
			}
			await runtime.commit(async (tx) => {
				const instance = await tx.doc(Instance, runtime.conversationId);
				if (instance.frozen) {
					note(`step found frozen task=${task.id}`);
					return { status: "terminal", outcome: { status: "completed", result: { step: 0, batches: [], frozen: true } } };
				}
				const staging = await tx.doc(Staging, runtime.conversationId);
				const marking = await tx.doc(Marking, runtime.conversationId);
				if (probe.callbackGate !== undefined) {
					note(`step in callback at gate task=${task.id}`);
					await probe.callbackGate;
					note(`step callback gate released task=${task.id}`);
				}
				const applied: string[] = [];
				for (const entry of staging.batches) {
					if (entry.delivered) continue;
					if (entry.key.startsWith("poison")) {
						if (probe.poison === "throw") throw new Error(`poison batch ${entry.key}`);
						note(`step skipped ${entry.key} task=${task.id}`);
						entry.delivered = true;
						continue;
					}
					for (const [place, count] of Object.entries(entry.batch)) {
						marking.places[place] = (marking.places[place] ?? 0) + count;
					}
					entry.delivered = true;
					applied.push(entry.key);
				}
				marking.steps += 1;
				const step = marking.steps;
				const data: OccurrenceData = { step, batches: applied, coordinator: task.id };
				await tx.appendEntry(runtime.conversationId, { kind: "p4.occurrence", data });
				note(`step commit task=${task.id} step=${step} batches=[${applied.join(",")}]`);
				return { status: "terminal", outcome: { status: "completed", result: { step, batches: applied, frozen: false } } };
			}, context);
		},
	},
	abort: async (task, runtime, context) => {
		note(`coordinator abort handler task=${task.id}`);
		await runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context);
	},
});

export type FiringInput = { transition: string; key: string; outcome: Batch; timerMs?: number };
export type FiringState = { phase: "run" } | { phase: "due" };
export type FiringResult = { receipt: Receipt; created: number | null };

/** Dossier 6a2 and 3a8: `run` commits terminal plus `stage(outcome)` in one callback; a timer arc sleeps and does the
 * same at `due`. The abort invocation does the same with an aborted outcome (6d1a). */
export const Firing = defineTask<FiringInput, FiringState, FiringResult>({
	name: "p4.firing",
	version: 1,
	initial: () => ({ phase: "run" }),
	phases: {
		run: async (task, runtime, context) => {
			const { transition, key, timerMs } = task.input;
			note(`firing run ${transition} task=${task.id} restarts=${task.restarts ?? 0}`);
			if (timerMs !== undefined) {
				await runtime.sleepUntil(runtime.now() + timerMs, { phase: "due" }, context);
				note(`firing sleeping ${transition} task=${task.id} until=${runtime.now() + timerMs}`);
				return;
			}
			await runtime.commit(async (tx) => {
				const staged = await stage(tx, runtime.conversationId, key, task.input.outcome);
				note(`firing terminal+stage ${transition} task=${task.id} receipt=${staged.receipt} saw=${staged.saw} created=${staged.created}`);
				return { status: "terminal", outcome: { status: "completed", result: { receipt: staged.receipt, created: staged.created } } };
			}, context);
		},
		due: async (task, runtime, context) => {
			const { transition, key } = task.input;
			note(`firing due ${transition} task=${task.id} now=${runtime.now()}`);
			await runtime.commit(async (tx) => {
				const staged = await stage(tx, runtime.conversationId, key, task.input.outcome);
				return { status: "terminal", outcome: { status: "completed", result: { receipt: staged.receipt, created: staged.created } } };
			}, context);
		},
	},
	abort: async (task, runtime, context) => {
		note(`firing abort handler ${task.input.transition} task=${task.id}`);
		await runtime.commit(async (tx) => {
			const staged = await stage(tx, runtime.conversationId, `${task.input.key}:aborted`, {});
			note(`firing abort stage ${task.input.transition} task=${task.id} receipt=${staged.receipt} created=${staged.created}`);
			return { status: "terminal", outcome: { status: "aborted" } };
		}, context);
	},
});

export function assert(condition: unknown, message: string): void {
	if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
	console.log(`  ok: ${message}`);
}
