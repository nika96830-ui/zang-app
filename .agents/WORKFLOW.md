# Working across Codex sessions

Current user and repository instructions govern the work. Use the helper from the selected Project OS skill. Resolve its references from the same skill directory each session.

## Resume

Read applicable AGENTS. For a deferred task use the short route in AGENTS. For a general overview, run the selected helper with `python3 -B` and `brief --target <repository> --json` before reading full plan or request registries. Follow `read_next` for details you still need. For an edit to the requests registry, open the exact file in `record_paths.requests`. Read the active Program contract even between plans.

If you expect to save work, add `--save-base` to that first brief. Its first field, `base_ref`, is the value to pass as `$base` in the examples below, including the `@`. The helper manages this temporary reference and removes it after a successful save. A status question only needs an ordinary brief.

When asked to create a file, first check its name with `test -f`. Search for examples across existing files with `rg -n 'text' -g '*.md'`. An absent destination belongs in the later create step. Resolve a Markdown link relative to the file containing it. A link to `guide.md` inside `docs/start.md` goes to `docs/guide.md`.

When someone asks where work stopped, answer from the current records. Tell them what is done, what changed or was dropped when relevant, what is still open and who can act next. Check original decisions when a reversal matters. A status question needs no write. On returning to an older chat, check for decisions another chat recorded before continuing.

If the selected helper lacks brief, use its supported check and checkpoint checks and read the configured owners. If execution is unavailable or forbidden, use readable files provisionally and report what remains unverified. Read-only requests preserve all files. A stale checkpoint requires reconciliation. If structure is invalid, resolve the reported error before writing.

## A bounded task

Make the requested change and run its decisive check. A finished independent edit needs a handoff only if a later task depends on its result. It needs no new plan, request entry or audit directory. A concrete reproduced defect still needs one finding and supporting evidence. Reuse its existing finding ID when appropriate. Use the selected skill's maintenance reference when recording a finding or diagnosing an error.

For an ordinary small edit, this page contains the complete save procedure. Resolve the helper beside the selected SKILL.md in `scripts/project_os.py`. The skill body and maintenance reference are optional lookups when a command, finding or migration needs explanation. Use the brief's original `base` and the actual result to save once:

~~~shell
python3 -B "$helper" checkpoint --target "$repo" --input - --expect-base "$base" --json <<'JSON'
{"outcome":"Corrected the setup link.","verified":"Checked its destination.","remaining":"None for the link.","next_action":"Await the next request."}
JSON
~~~

A successful save returns CURRENT after verifying the new receipt. Continue from the active plan's pending action after side work. If another writer has changed the base, read the changed records and reconcile both outcomes before saving.

## Decisions that must survive

If the project is idle and the user names a condition that must be met before finishing, open the plan during that turn. A request with no plan still leaves the next chat guessing what it belongs to. Pass the user's original wording and the first outstanding check to the selected helper. Here is what Codex would save for a phone check.

~~~shell
python3 -B "$helper" plan open --target "$repo" --expect-base "$base" --input - <<'JSON'
{"source_text":"Fix the display. I will try it on my phone before we ship.","outcome":"Ship the display fix after the phone check.","condition":"The owner has checked the display on their phone.","target":"owner's phone","next_action":"Wait for the owner to try the display."}
JSON
~~~

The command saves the request, active plan and current handoff together. Add `--dry-run` for a preview. Replace the example with the actual decision. Keep additional acceptance checks for the same outcome in its contract.

Before changing behavior, use one lookup such as `brief --target "$repo" --topic "read plugin version Python" --save-base`. Include the component or path and what the code will do. Follow replacements to the latest wording and scope. Use the owner's reason when recorded. Say when the reason is unknown. A similar past bug gives you a check to try. A reported symptom still needs reproduction. When recording a finding, describe the component and operation in its observation and put the repeatable check in required_check. A mechanical edit can go straight to its local check.

Keep consequential choices in the owner's words. Use subject for the component and decision for the agreed behavior. Add reason when the owner gave one. Give independently reversible choices separate records so changing one preserves the others. Use replaces or withdraws with the affected ID. A useful option that was only discussed can be saved with `"discussion":true`. A decision still needed for the work can be saved with `"question":true`. Replace it with the answer when the owner decides.

When history settles the choice, apply it. When it only suggests an option or the search finds nothing, check the current request and the relevant code first. If two plausible choices still produce different requested results, ask one question that names the alternatives and their effect. Continue any independent work. Skip the question when either choice leaves this edit unchanged.

~~~shell
python3 -B "$helper" request record --target "$repo" --expect-base "$base" --input - <<'JSON'
{"subject":"avatar cache","source_text":"Keep avatars in memory only until we can clear them on logout.","decision":"Keep avatars in memory because logout must remove them."}
JSON
~~~

For obligations of an active plan, use the same command with source_text and a checks list. Each item uses one action. For add, supply condition, target and next_action. For revise, supply those fields and the existing check ID. For withdraw, supply check. For verify, supply check and a repository-relative evidence file that demonstrates this check on its target. A device or owner check needs the actual device or owner result. The helper applies the list together, links requests, retains past decisions and refreshes the handoff. A change of scope reopens previously verified conditions for reassessment and retains the earlier proof in request history. A successful save already includes a current checkpoint.

~~~json
{"source_text":"Skip the tablet this time. The phone still matters.","checks":[{"action":"withdraw","check":"tablet"}]}
~~~

When the user postpones a bounded task, save a reminder with `request record --target "$repo" --expect-base "$base" --input -` and JSON such as `{"later":"Update the installation guide","source_text":"Use the Directory. Docs only. Let's do it later."}`. Keep the user's exact words, including limits on the edit. The next brief shows all outstanding reminders. When asked to act, use the matching reminder and verify the permitted changes. Save the observed result with the same command and `{"finished":"D-001","result":"Updated the guide and verified the first link."}`. Both operations save a current receipt. Leave unfinished work open. An existing plan, a prerequisite or a separate approval still follows its own contract. Use `plan open --later` when the future work itself needs a plan. A suggestion with no decision can stay in discussion.

After editing records by hand or recording a finding, run `python3 -B "$helper" brief --target "$repo" --after-edit "$base" --save-base`. Check that the changed paths contain exactly your edits, then use this reply's `base_ref` for the save. An unexpected path, different contents or a refused base needs reconciliation.

Open one active plan when work spans sessions, separate approval is pending or genuine acceptance conditions remain. A topic lookup includes scheduled tasks even when the filename misses the user's wording. Read a matching contract before asking for the rules again. When the user asks to do a previously scheduled task, use `python3 -B "$helper" plan start --target "$repo" --id <id> --expect-base "$base"` before editing. Use the pending checks and base returned by start. Repeat a failed check when the relevant inputs have changed. Close the plan when its checks pass. Work scheduled for later has `"status": "planned"` and leaves the execution state alone. Each blocker needs a user requirement or necessary dependency. Store proof only for checks actually performed on the named target. The plan contract owns gates and the requests registry owns incoming decisions. Templates and field definitions are in the repository plans README and the selected skill's maintenance reference.

Before reporting readiness run `plan status --require-ready` on the owning plan. Close it only through `plan complete` with the inspected base and a reviewed draft. Completion writes its idle receipt. Leave independent successors planned. Where the repository requires final-commit review, retain the code and security review evidence and every disposition for the precise commit.

## Report

Lead with the result. Name the actual check and the next action. Ask the owner only for a decision, permission or evidence the agent genuinely needs.
