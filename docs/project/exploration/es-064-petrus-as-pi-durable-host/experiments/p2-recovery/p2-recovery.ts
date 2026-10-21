// ES-064 probe p2: real child-process SIGKILL at three points, then resume from SQLite or JSONL storage.
// Run from the scratch monorepo root:
//   node --conditions=source --experimental-strip-types es064-probes/p2-recovery.ts [sqlite|jsonl]
//
// Kill points (ES064_KILL_AT in the child):
//   effect     after the external effect of work_a, before its terminal commit      -> effect expected twice
//   projection after work_a and work_b committed terminal, before the scheduler's projection commit -> effect once
//   sleep      after work_b committed a durable sleep, before it is due            -> sleep resumes after restart
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assert } from "./toy-net.ts";

const storageKind = process.argv[2] ?? "sqlite";
const child = join(import.meta.dirname, "p2-child.ts");
const SLEEP_MS = 2500;

type Summary = {
	openedAt: number;
	finishedAt: number;
	before: {
		scheduler: { state: { status: string; checkpoint?: { phase: string } }; restarts: number };
		transitions: { id: number; state: { status: string; until?: number; outcome?: { status: string } }; restarts: number }[];
		markingLog: string[];
		places: Record<string, number>;
	};
	after: {
		outcome: { status: string; result?: { places: Record<string, number>; firings: number } };
		places: Record<string, number>;
		inFlight: Record<string, unknown>;
		firings: number;
		markingLog: string[];
		liveTransitions: number;
	};
	reports: string[];
	events: string[];
};

function run(args: string[], env: Record<string, string>): { process: ReturnType<typeof spawn>; exit: Promise<{ code: number | null; signal: string | null }> } {
	const proc = spawn(process.execPath, ["--conditions=source", "--experimental-strip-types", child, ...args], {
		env: { ...process.env, ...env },
		stdio: ["ignore", "pipe", "pipe"],
	});
	proc.stdout?.on("data", (chunk) => process.stdout.write(`    | ${String(chunk).trimEnd().replace(/\n/g, "\n    | ")}\n`));
	proc.stderr?.on("data", (chunk) => process.stdout.write(`    ! ${String(chunk).trimEnd().replace(/\n/g, "\n    ! ")}\n`));
	const exit = new Promise<{ code: number | null; signal: string | null }>((resolve) => proc.on("exit", (code, signal) => resolve({ code, signal })));
	return { process: proc, exit };
}

async function waitForFile(path: string, timeoutMs: number): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (!existsSync(path)) {
		if (Date.now() > deadline) throw new Error(`timed out waiting for ${path}`);
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
}

async function scenario(killAt: "effect" | "projection" | "sleep"): Promise<Summary> {
	const dir = mkdtempSync(join(tmpdir(), `es064-p2-${killAt}-`));
	console.log(`\n=== scenario kill-at=${killAt} storage=${storageKind} dir=${dir}`);
	const first = run([dir, storageKind, "start"], { ES064_KILL_AT: killAt, ES064_SLEEP_MS: String(SLEEP_MS) });
	await waitForFile(join(dir, `marker-${killAt}`), 15_000);
	const markerAt = Number(readFileSync(join(dir, `marker-${killAt}`), "utf8"));
	const killed = first.process.kill("SIGKILL");
	const exit = await first.exit;
	const killedAt = Date.now();
	console.log(`  parent sent SIGKILL (${killed}) ${killedAt - markerAt} ms after the marker; child exit=${JSON.stringify(exit)}`);
	assert(exit.signal === "SIGKILL", "the first child died by SIGKILL");
	const effectsPath = join(dir, "effects.log");
	const effectsBefore = existsSync(effectsPath) ? readFileSync(effectsPath, "utf8").trim().split("\n").filter(Boolean) : [];
	console.log(`  external effects before resume: ${effectsBefore.length}`);

	const second = run([dir, storageKind, "resume"], {});
	const secondExit = await second.exit;
	assert(secondExit.code === 0, `the resume child exited 0 (observed ${JSON.stringify(secondExit)})`);
	const summary = JSON.parse(readFileSync(join(dir, "resume-summary.json"), "utf8")) as Summary;
	const effectsAfter = readFileSync(effectsPath, "utf8").trim().split("\n").filter(Boolean);
	console.log(`  external effects after resume: ${effectsAfter.length}`);
	for (const line of effectsAfter) console.log(`    ${line}`);
	console.log(`  reports: ${JSON.stringify(summary.reports)}`);
	console.log("  marking log after resume:");
	for (const line of summary.after.markingLog) console.log(`    ${line}`);

	// Common assertions: the net completes after resume, from storage alone.
	assert(summary.after.outcome.status === "completed", "scheduler completed after resume");
	assert(summary.after.places.done === 1 && Object.entries(summary.after.places).every(([p, n]) => p === "done" || n === 0), "final marking is done=1");
	assert(summary.after.firings === 4, "four firings in total; the restart created no extra firing");
	assert(Object.keys(summary.after.inFlight).length === 0, "nothing left in flight");
	assert(summary.after.liveTransitions === 0, "no live transition task after resume");

	if (killAt === "effect") {
		assert(effectsBefore.length === 1, "the effect ran once before the kill");
		assert(effectsAfter.length === 2, `the effect ran AGAIN after resume: at-least-once, duplicated external effect counted = ${effectsAfter.length - 1}`);
		const workA = summary.before.transitions.find((t) => t.state.status === "pending");
		assert(workA !== undefined && workA.restarts === 1, `work_a was running at the kill; after reopen it is pending with restarts=1 (observed ${JSON.stringify(workA)})`);
		assert(summary.before.scheduler.state.status === "waiting", "the scheduler was waiting on its firings at the kill and stays waiting");
		assert(summary.after.markingLog.filter((l) => l.startsWith("fire work_a")).length === 1, "the marking log holds one work_a firing: consumption was not repeated");
	}
	if (killAt === "projection") {
		assert(effectsAfter.length === 1, "the effect ran exactly once: the committed terminal outcome was not re-executed after the kill before projection");
		assert(summary.before.scheduler.state.status === "pending" && summary.before.scheduler.state.checkpoint?.phase === "project", `the scheduler was in 'project' at the kill; reopened as pending at the same checkpoint (observed ${JSON.stringify(summary.before.scheduler.state)})`);
		assert(summary.before.scheduler.restarts === 1, "the scheduler restart was counted once");
		assert(summary.before.transitions.every((t) => t.state.status === "terminal"), "both forked firings were terminal in storage before projection ran");
		assert(!summary.before.markingLog.some((l) => l.startsWith("project work_a")), "the marking did not yet hold the work_a projection at the kill");
		assert(summary.after.markingLog.some((l) => l.startsWith("project work_a")), "projection happened after resume, from the stored outcome");
	}
	if (killAt === "sleep") {
		const sleeping = summary.before.transitions.find((t) => t.state.status === "sleeping");
		assert(sleeping !== undefined, "a transition task was stored as `sleeping` when the process was killed");
		const until = sleeping?.state.until ?? 0;
		assert(until > markerAt && until <= markerAt + SLEEP_MS + 50, `stored until (${until}) is about marker + ${SLEEP_MS} ms`);
		assert(summary.finishedAt >= until, `the net finished (${summary.finishedAt}) only after the stored until (${until}); delta=${summary.finishedAt - until} ms`);
		assert(summary.openedAt < until, `the resume child opened (${summary.openedAt}) before until, so the resume process itself timed the wake (lead=${until - summary.openedAt} ms)`);
		assert(summary.events.some((e) => e.startsWith("deliver work_b")), "the sleep resumed at the `deliver` checkpoint, not at the top of `run`");
		assert(!summary.events.some((e) => e.startsWith("run work_b")), "the `run` phase of work_b did not run again after the restart");
		assert(effectsAfter.length === 1, "work_a's effect ran exactly once in this scenario");
	}
	rmSync(dir, { recursive: true, force: true });
	return summary;
}

await scenario("effect");
await scenario("projection");
await scenario("sleep");
console.log(`\np2 PASS (${storageKind})`);
