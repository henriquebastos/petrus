// ES-064 probe support: a toy token scheduler on top of @earendil-works/pi-durable.
//
// TOY SEMANTICS, NOT PETRUS SEMANTICS. Places hold a non-negative integer token count. Every arc has weight 1. A
// transition is enabled when every input place holds at least one token. A firing consumes one token from each input
// place in the commit that creates the firing task, and produces one token on each output place in a later projection
// commit, after the firing task is terminal. Conflicts resolve in definition order. There are no colors, no token
// identity, no FIFO queues, no guards, no read or inhibitor arcs, no timers in the net, and no History record of
// consumed/produced tokens beyond the marking document's `log` array.
//
// The marking is a committed Pi Durable document. The scheduler and the firings are Pi Durable tasks.
import { appendFileSync, writeFileSync } from "node:fs";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, defineTask, type TaskId } from "../packages/durable/src/index.ts";

export type TransitionHandler = "deterministic" | "effect" | "sleep";
export type TransitionSpec = { readonly inputs: readonly string[]; readonly outputs: readonly string[]; readonly handler: TransitionHandler };
export type NetSpec = { readonly transitions: Record<string, TransitionSpec> };

export type Firing = { readonly transition: string; readonly firing: number };
export type MarkingDoc = {
	places: Record<string, number>;
	inFlight: Record<string, Firing>;
	firings: number;
	log: string[];
};

export const Marking = defineDoc<MarkingDoc>({
	kind: "es064.marking",
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	initial: () => ({ places: {}, inFlight: {}, firings: 0, log: [] }),
	checkpointWhen: () => false,
});

/** Process-wide knobs the probes set; none of them are persisted. */
export const probe = {
	/** Directory for the external effect log and kill markers. */
	dir: "",
	/** The phase that writes a kill marker and then stalls: a probe parent SIGKILLs the process at that marker. */
	killAt: undefined as "effect" | "projection" | "sleep" | undefined,
	/** Milliseconds an `effect` handler waits for its "external call" before committing. Ignores the abort signal. */
	effectLatencyMs: 0,
	/** Milliseconds a `sleep` handler sleeps durably. */
	sleepMs: 200,
	/** Observations the probes assert on; only meaningful in the same process. */
	events: [] as string[],
};

export function note(event: string): void {
	probe.events.push(event);
	console.log(`  [${new Date().toISOString()}] ${event}`);
}

function marker(name: string): void {
	writeFileSync(`${probe.dir}/marker-${name}`, String(Date.now()));
}

/** Blocks the event loop forever only in wall-clock terms: the probe parent is expected to SIGKILL this process. */
async function stallForKill(name: string): Promise<void> {
	marker(name);
	note(`stalling at ${name}; waiting for SIGKILL`);
	await new Promise(() => {});
}

export const effectsLogPath = (): string => `${probe.dir}/effects.log`;

export type TransitionInput = { transition: string; firing: number; outputs: string[]; handler: TransitionHandler };
export type TransitionState = { phase: "run" } | { phase: "deliver" };
export type TransitionResult = { produced: Record<string, number> };

function produced(outputs: readonly string[]): Record<string, number> {
	const result: Record<string, number> = {};
	for (const place of outputs) result[place] = (result[place] ?? 0) + 1;
	return result;
}

export const Transition = defineTask<TransitionInput, TransitionState, TransitionResult>({
	name: "es064.transition",
	version: 1,
	initial: () => ({ phase: "run" }),
	phases: {
		run: async (task, runtime, context) => {
			const { transition, firing, outputs, handler } = task.input;
			const label = `${transition}#${firing}`;
			note(`run ${label} (${handler}) task=${task.id} restarts=${task.restarts ?? 0}`);
			if (handler === "deterministic") {
				await runtime.commit(
					() => ({ status: "terminal", outcome: { status: "completed", result: { produced: produced(outputs) } } }),
					context,
				);
				return;
			}
			if (handler === "sleep") {
				await runtime.sleepUntil(runtime.now() + probe.sleepMs, { phase: "deliver" }, context);
				note(`sleep committed for ${label}`);
				if (probe.killAt === "sleep") await stallForKill("sleep");
				return;
			}
			// The external effect: a line appended to a file outside the storage. Not idempotent on purpose.
			appendFileSync(effectsLogPath(), `${label} task=${task.id} at=${Date.now()}\n`);
			note(`external effect done for ${label}`);
			if (probe.killAt === "effect") await stallForKill("effect");
			if (probe.effectLatencyMs > 0) {
				// A stale completion: the external call answers late and ignores `runtime.signal`.
				await new Promise((resolve) => setTimeout(resolve, probe.effectLatencyMs));
				note(`external call answered for ${label}; signal.aborted=${runtime.signal.aborted}`);
			}
			const completion = () =>
				({ status: "terminal", outcome: { status: "completed", result: { produced: produced(outputs) } } }) as const;
			try {
				await runtime.commit(completion, context);
				note(`completion committed for ${label}`);
			} catch (error) {
				note(`stale completion rejected for ${label} (phase context): ${error instanceof Error ? error.message : String(error)}`);
				// Adversarial stale completion: the same commit with a context that never cancels, to reach the durable gate.
				try {
					await runtime.commit(completion, BACKGROUND_CONTEXT);
					note(`stale completion COMMITTED for ${label} with BACKGROUND_CONTEXT`);
				} catch (again) {
					note(`stale completion rejected for ${label} (background context): ${again instanceof Error ? again.message : String(again)}`);
				}
				throw error;
			}
		},
		deliver: async (task, runtime, context) => {
			const { transition, firing, outputs } = task.input;
			note(`deliver ${transition}#${firing} after durable sleep; now=${runtime.now()}`);
			await runtime.commit(
				() => ({ status: "terminal", outcome: { status: "completed", result: { produced: produced(outputs) } } }),
				context,
			);
		},
	},
	abort: async (task, runtime, context) => {
		note(`abort handler for ${task.input.transition}#${task.input.firing}`);
		await runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context);
	},
});

export type SchedulerInput = { net: NetSpec };
export type SchedulerState = { phase: "step" } | { phase: "project"; firings: TaskId<TransitionResult>[] };
export type SchedulerResult = { places: Record<string, number>; firings: number };

export const Scheduler = defineTask<SchedulerInput, SchedulerState, SchedulerResult>({
	name: "es064.scheduler",
	version: 1,
	initial: () => ({ phase: "step" }),
	phases: {
		// Enablement is computed against the committed marking inside the commit; consumption and firing-task creation
		// are stored in that one commit.
		step: async (task, runtime, context) => {
			note(`scheduler step task=${task.id} restarts=${task.restarts ?? 0}`);
			await runtime.commit(async (tx) => {
				const marking = await tx.doc(Marking, runtime.conversationId);
				const created: TaskId<TransitionResult>[] = [];
				for (const [name, spec] of Object.entries(task.input.net.transitions)) {
					const enabled = spec.inputs.every((place) => (marking.places[place] ?? 0) >= 1);
					if (!enabled) continue;
					for (const place of spec.inputs) marking.places[place] = (marking.places[place] ?? 0) - 1;
					marking.firings += 1;
					const firing = marking.firings;
					const id = await tx.createTask(
						Transition,
						{ transition: name, firing, outputs: [...spec.outputs], handler: spec.handler },
						{ ownership: { kind: "task", taskId: task.id } },
					);
					marking.inFlight[id] = { transition: name, firing };
					marking.log.push(`fire ${name}#${firing} consume=[${spec.inputs.join(",")}] task=${id}`);
					created.push(id);
				}
				if (created.length === 0) {
					if (Object.keys(marking.inFlight).length > 0) {
						// Cannot happen in this toy: `project` always drains inFlight before `step`.
						throw new Error("step with firings still in flight");
					}
					marking.log.push("quiescent");
					return {
						status: "terminal",
						outcome: { status: "completed", result: { places: { ...marking.places }, firings: marking.firings } },
					};
				}
				return { status: "waiting", checkpoint: { phase: "project", firings: created }, on: created, policy: "allSettled" };
			}, context);
		},
		// Projection: the committed outcomes of the firing tasks move tokens to the output places in a separate commit.
		project: async (task, runtime, context) => {
			note(`scheduler project task=${task.id} restarts=${task.restarts ?? 0} firings=${task.state.checkpoint.firings.join(",")}`);
			// The projection kill point is the projection of the two forked firings, not of `fork` or `join`.
			if (probe.killAt === "projection" && task.state.checkpoint.firings.length === 2) await stallForKill("projection");
			await runtime.commit(async (tx) => {
				const marking = await tx.doc(Marking, runtime.conversationId);
				for (const id of task.state.checkpoint.firings) {
					const record = await tx.task(id);
					if (record === undefined || record.state.status !== "terminal") throw new Error(`firing ${id} is not terminal`);
					const firing = marking.inFlight[id];
					const label = firing === undefined ? id : `${firing.transition}#${firing.firing}`;
					const outcome = record.state.outcome;
					if (outcome.status === "completed") {
						const result = outcome.result as TransitionResult;
						for (const [place, count] of Object.entries(result.produced)) {
							marking.places[place] = (marking.places[place] ?? 0) + count;
						}
						marking.log.push(`project ${label} produce=${JSON.stringify(result.produced)}`);
					} else {
						// Toy policy: consumed tokens are not restored; the firing is recorded as lost.
						marking.log.push(`lost ${label} outcome=${outcome.status}`);
					}
					delete marking.inFlight[id];
				}
				return { status: "running", checkpoint: { phase: "step" } };
			}, context);
		},
	},
	abort: async (task, runtime, context) => {
		note(`scheduler abort handler task=${task.id}`);
		await runtime.commit(async (tx) => {
			const marking = await tx.doc(Marking, runtime.conversationId);
			marking.log.push(`scheduler aborted; inFlight=${JSON.stringify(marking.inFlight)}`);
			return { status: "terminal", outcome: { status: "aborted" } };
		}, context);
	},
});

/** Fork and join: start -> fork -> {a, b}; work_a: a -> a_done (effect); work_b: b -> b_done (deterministic); join -> done. */
export const forkJoinNet = (workA: TransitionHandler = "effect", workB: TransitionHandler = "deterministic"): NetSpec => ({
	transitions: {
		fork: { inputs: ["start"], outputs: ["a", "b"], handler: "deterministic" },
		work_a: { inputs: ["a"], outputs: ["a_done"], handler: workA },
		work_b: { inputs: ["b"], outputs: ["b_done"], handler: workB },
		join: { inputs: ["a_done", "b_done"], outputs: ["done"], handler: "deterministic" },
	},
});

export function assert(condition: unknown, message: string): void {
	if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
	console.log(`  ok: ${message}`);
}
