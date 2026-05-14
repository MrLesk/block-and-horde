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
- Workers must read and follow the Backlog execution workflow. Correct behavior is: inspect, produce a plan, wait for supervisor approval, then implement after the approved plan is recorded in Backlog.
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
- For Backlog work, tell workers to read the Backlog execution workflow and follow it. Do not invent a separate "plan-only worker" mode; the workflow itself requires a plan before edits.
- After receiving the worker plan, the supervisor approves or corrects it, records the approved plan in Backlog, then sends a clear implementation approval message.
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
- Restarted with workers instructed to follow Backlog execution: return plan first, wait for approval, then implement.
- Hypatia (`019e1e10-0c9b-7062-80ed-a217585c264e`) returned a TASK-85.1 plan; supervisor approved it with the correction that `nipplejs` can remain only as TASK-86 scope, recorded it in Backlog, and authorized implementation.
- Hooke (`019e1e10-a8bb-7ef1-8160-28f7710d3c73`) returned a TASK-86 plan; supervisor approved it with corrections for touchscreen-only local `/game` joining, no renderer-label implementation, and no `docs/stack.md` edits while TASK-85.1 owns that file.
- Hooke failed after implementation approval with no useful final work summary. Record the failure in Backlog, keep the approved TASK-86 plan as the boundary, and replace the worker instead of taking over coding locally.
- Godel (`019e1e26-cd72-7971-9125-79b96265b76e`) corrected much of TASK-86 and reported targeted tests/lint/typecheck/diff passing, but missed status during browser smoke/Backlog closeout. Stop and replace when a worker misses status after a direct poll; preserve the worktree for the replacement.
- Aquinas (`019e1e2b-5c1d-7c80-a528-260e68d8d207`) produced a good TASK-85.2 plan but missed status after implementation authorization. For imagegen-heavy tasks, require an immediate imagegen-availability check before long-running generation.
- Ohm (`019e1e38-9389-73d2-bbb2-946d005d4e1b`) successfully finished TASK-86 verification/Backlog closeout after inheriting partial work. A focused finisher worker works well when the implementation is mostly present but needs smoke evidence and task finalization. Require persistent repo evidence, not `/tmp`-only screenshots.
- Hume (`019e1e38-c504-7e63-b8db-6a04cffc0489`) successfully completed TASK-85.2 after explicitly confirming imagegen availability. Supervisor review caught an undeclared `sharp` dependency in the export script; assigning that narrow closeout correction back to the worker worked.
- Laplace (`019e1e51-af34-7fc3-ab5e-1377960ce4a0`) produced a good TASK-85.3 plan but failed during implementation after removing Three.js dependencies before replacing active renderer code. For dependency swaps, require the worker to either complete the code swap in the same response window or explicitly leave package dependencies intact until runtime imports are removed.
- Archimedes (`019e1e5e-32a1-76e2-bc50-023da41fcd3b`) moved TASK-85.3 from partial dependency churn to the main Pixi renderer transition, then missed status before validation/evidence. Focused replacement worked, but renderer tasks need explicit "finish validation and evidence before silence" pressure.
- Poincare (`019e1e67-7b22-7a50-ba1d-71e192735624`) successfully finished TASK-85.3 validation, evidence, and Backlog closeout after inheriting partial renderer work. Local Chrome/CDP fallback was effective when the in-app browser backend was unavailable. However, it still missed the final direct status poll, so supervisor review must check Backlog/evidence before assuming a silent worker failed completely.
- McClintock (`019e1e52-01a5-7ec2-8fb2-cb3619ab510b`) completed most TASK-87 implementation and screenshot capture, but missed repeated closeout/status requests before validation and Backlog finalization. For UI closeout, require validation to start before screenshots are treated as completion.
- Mendel (`019e1e81-8f32-7722-bc7d-66c33f82d352`) correctly followed the Backlog planning gate for TASK-87 closeout but stalled after approval without running validation. If a finisher only needs validation/finalization, set an immediate first command expectation and replace after one silent timeout.
- Feynman (`019e1e85-62fc-7a93-80ff-3b493a5468b1`) successfully finished TASK-87 final validation and Backlog closeout after being given an exact first command. Explicit first-command expectations improved closeout reliability.
- Ptolemy (`019e1e89-005a-74d2-935b-f7b05912e41a`) successfully completed TASK-85.4 after a plan-first approval, including Backlog updates, renderer stress tests, dense synthetic evidence, and full validation. For dense renderer work, synthetic evidence is acceptable when it directly proves the required mixed local/remote/zombie scene and is tied to automated budget tests.
- Darwin (`019e2005-0c7d-73a3-97b0-1e8a9ec3959c`) returned a usable TASK-88 plan after being explicitly told to read Backlog workflow and stop before edits. It was slow but respected the plan-only gate. The attempted full-history fork with both `agent_type` and `fork_context` failed; spawn normal worker agents without full-history forks unless identical context is truly required.
- TASK-88 supervisor visual review caught an export defect after worker validation passed: chroma-key residue made several directional frames tiny in the contact sheet. For imagegen asset tasks, require automated content-bounds/opaque-area checks plus reviewed contact-sheet evidence; manifest coverage and file existence are not enough.
- TASK-90 confirmed that supervisor-only memory should stay supervisor-only: Wegener (`019e26e0-829a-7561-9713-d5bd500adc68`) received only Backlog/task instructions, produced a useful plan, and waited for approval. For asset-direction bugs, make workers distinguish code mapping from generated art quality before editing; bad imagegen source boards can make correct render code look broken.
