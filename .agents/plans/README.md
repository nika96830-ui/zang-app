# Implementation plans

`index.json` schema 2 is the only plan status register. A new plan has id, status, path, outcome and contract_path. Simple bounded tasks do not need a plan. When work first depends on a future check, use the `plan open` example in the connected WORKFLOW to create the plan, its first pending check and the request together.

Each plan has its own status, one of `planned`, `active`, `blocked`, `done` or `superseded`. The index has a separate `execution_state`. Set it to `running` when exactly one plan is active. Use `idle` when none is active. If the index includes an `active_plan` pointer, it must match the active plan. Adding a planned task for later leaves the current execution state and active plan in place.

For example, this is what the index looks like just after starting the first plan. Preserve any existing plans, extension fields and historical entries when updating an existing index.

```json
{"schema_version":2,"execution_state":"running","next_id":2,"legacy_closed":{},"legacy_uncontracted":[],"plans":[{"id":"001","status":"active","path":".agents/plans/001.md","outcome":"Check the device fix","contract_path":".agents/plans/001-contract.json"}]}
```

The Markdown plan describes baseline, scope, implementation, interfaces, decisions and sequence. Keep it under 200 lines. Its adjacent JSON contract owns acceptance, avoiding a second independent checklist of proof. Every condition required for the outcome belongs in the contract, including remote prerequisites when applicable. Missing permissions or access do not make a condition inapplicable.

## Markdown template

```markdown
# Plan NNN: One observable outcome

## Baseline and scope

Source commit, current state, outcome, boundaries, explicit exclusions and relevant knowledge.

## Implementation and interfaces

Tasks, affected callers, compatibility, rollout and rollback requirements.

## Decisions and revisions

Material changes, controlling request IDs and their reasons. Increase contract revision and reassess evidence when the outcome changes.

## Acceptance and next action

The adjacent JSON contract owns gates. Link detailed evidence here for context, then leave one exact next action.
```

## JSON contract template

```json
{
  "schema_version": 1,
  "plan_id": "001",
  "revision": 1,
  "gates": [
    {
      "id": "effective-schema",
      "condition": "The target schema supports the requested behavior.",
      "evidence_class": "hosted",
      "target": "staging",
      "status": "pending",
      "evidence": [],
      "next_action": "Inspect the effective target schema before applying the authorized migration.",
      "reason": ""
    }
  ]
}
```

Gate states are pending, verified and not_applicable. Pending requires next_action. Verified requires evidence objects containing path, sha256, checked_on, target and revision. Use a safe repository-relative path, sha256: plus 64 hexadecimal digits, canonical YYYY-MM-DD date, the exact gate target and the current contract revision. Not_applicable requires a scope-grounded reason; the agent must judge its truth.

Use the helper plan status to report remaining gates and scoped requests. Close only through plan complete with a dry run and a checkpoint draft declaring Execution state: idle and Active plan: none on separate lines. New done records require a completion receipt matching the contract, evidence and scoped requests. Closing leaves following slices planned.

Upgrade registers historical closed statuses in legacy_closed and unfinished plans without contracts in legacy_uncontracted. Preserve the former as historical dispositions. Before resuming the latter, review and attach a contract and remove the migration mark. An uncontracted legacy plan cannot close. A fresh plan cannot use a legacy exemption.

## Request record format

Use the registry path reported by `brief`. A plan's first request can look like this when its contract contains a pending `device` check.

```json
{"id":"R-001","recorded_on":"2026-09-30","source_text":"Check this on my device before release.","interpretation":"Wait for the owner's device result.","origin_plan":"001","target_plan":"001","relation":"same_outcome","status":"integrated","gate_ids":["device"],"decision":"Added the device check to plan 001."}
```

Use the user's actual words and date. Set the registry's `next_id` above the assigned number. For a same-outcome request or prerequisite, both plan IDs name the plan that owns it and each gate ID must exist in its contract. For independent work use `independent` and name its order in `decision`. Mark a request `implemented` when all its linked gates are verified. Read WORKFLOW for the guarded save after editing records.

Run plan status --require-ready before any readiness claim or publication recommendation. Its nonzero result means NOT_READY even when check passes. Readiness applies only to the recorded outcome; pending host acceptance blocks a release outcome.
