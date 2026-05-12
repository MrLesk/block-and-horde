# Agent Spawn Notes

Simple working note for improving multi-agent execution in this repo.

## Configuration Used

- Main supervisor: Codex
- Subagent model: `gpt-5.5`
- Preferred subagent reasoning effort: `xhigh`
- Typical subagent type used: `worker`

## Instructions To Try Next

- Read all project docs first.
- Read and follow backlog workflows before task work.
- Read the other tasks under the current parent task for context, but stay focused on the assigned task only.
- Give each agent exactly one task.
- Keep write ownership explicit.
- Workers should not commit.
- Workers must use `context-hunter` before code edits and report the resulting L1/L2 context brief.
- Workers must treat mockup images as references only; written Backlog AC/DoD and `docs/design/pixi-2d-pivot/README.md` are the contract.
- Do not tell workers to read this file. This file is supervisor memory; pass only the specific operating rules needed for their task.
- Workers must return an implementation plan first. Supervisor must approve the plan and record it in Backlog before the worker edits code.
- By default, delegate task finalization to the worker that owns the task so the worker is responsible for closing it out.
- Keep task finalization for yourself only when the task depends on cross-task integration, shared validation, or expected supervisor follow-up before closeout.
- If you keep task finalization for yourself, workers should not mark the task `Done`.
- After review and integrated validation, you must ensure the task is marked `Done` before the work is considered complete.
- Require a short status format:
    - files changed
    - validation run
    - blockers
    - whether they need help
- Replace silent agents quickly instead of waiting.

## What Worked

- Single-task ownership reduced cross-task confusion.
- Explicit write-scope instructions helped avoid overlap.
- Backlog-driven planning worked when the task was spawned only once it was actually ready.
- Independent review after implementation caught real issues on completed tasks.
- Immediate per-task commits worked once enforced directly by the supervisor.
- Taking the blocking path locally prevented long stalls when agents were weak.

## What Did Not Work

- Some agents ignored the instruction to stay in discovery only and drifted.
- Some agents became non-responsive during planning.
- Some agents returned orchestration summaries instead of actual implementation progress.
- Some agents did not reliably answer status polls with the requested format.
- Spawning too early created supervision overhead before the task was truly ready.
- Waiting for weak agents was more expensive than replacing them or taking over locally.
- Passing this supervisor notes file directly to subagents blurred task context; keep it supervisor-only.
- Spawning implementation workers without enforcing the plan-first Backlog gate allowed pre-plan edits.

## Concrete Failure Modes Seen

- Planner agents stalled and had to be shut down.
- A worker responded with repo orchestration text instead of task code progress.
- Review agents sometimes hung and needed replacement.
- Polling alone was not enough to recover low-signal agents.

## Better Rules For Next Iteration

- Spawn only when the task is fully unblocked and ready to move through the normal backlog workflow.
- For Backlog work, first spawn must be plan-only: no edits, no package installs, no tests that mutate state.
- After receiving the worker plan, the supervisor approves/corrects it, records the approved plan in Backlog, then sends a separate implementation approval message.
- Use a stricter first reply requirement:
    - discovery brief for planners
    - changed files plus validation for implementers
- Replace an agent after one missed meaningful status check.
- Default to local execution for the critical path.
- Use agents mainly for clearly bounded sidecar implementation or review work.
- Keep one supervisor-owned checklist per active task:
    - plan approved
    - implementation landed
    - validation run
    - review complete
    - commit created

## 2026-05-12 PixiJS 2D Pivot Goal Notes

- Supervisor role: coordinate, review, integrate, update Backlog/notes, and avoid coding implementation tasks directly.
- First wave should only include unblocked tasks with low overlap:
    - TASK-85.1 docs canonicalization.
    - TASK-86 nipplejs touchscreen controls.
- Hold TASK-85.3 and TASK-85.4 until TASK-85.2 lands because renderer/scaling depend on generated asset direction/runtime assets.
- TASK-87 can start after TASK-85.2 because the task dependency says it consumes the accepted mockup direction.
- Each worker prompt should state that other agents are active and they must not revert or overwrite unrelated changes.
- Aborted first Worker A / Boole (`019e1e03-bf5f-7060-ae77-2d3a050b47e4`) and Worker B / Carver (`019e1e04-41bc-7243-b072-592e8fcbf434`) because the supervisor did not enforce the Backlog plan-approval gate before implementation.
- Stashed unapproved pre-plan implementation edits as `aborted-preplan-subagent-implementation-edits`; do not apply them blindly.
- Restart should use plan-only agents. The supervisor reviews the plan, writes the approved plan to the task, then explicitly authorizes implementation.
