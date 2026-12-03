# Pull request

## Task

- Task ID:
- Task issue:
- Title: `[<task id>] <task name>` (one task per PR)

## Changes

-

## Verification

- [ ] Issue acceptance criteria are met and the issue's tests pass in GitHub Actions.
- [ ] `yarn lint` passes with zero errors and warnings; any new suppression has a written reason.
- [ ] `yarn typecheck` passes.
- [ ] Commits are signed off.
- [ ] SPDX headers are present on new source, shell, and YAML files.
- [ ] New or changed contracts follow CONVENTIONS §3.10.
- [ ] Public APIs are documented and user-visible documentation is updated.
- [ ] No `console.*`, `any`, or dependency outside the allowlist was added.
- [ ] Telemetry follows CONVENTIONS §5.
- [ ] Canary scenarios cover any new sink, boundary, or log path.
- [ ] No unrelated lint rules or tests were weakened or removed.
- [ ] If this PR changes agent behavior, I regenerated the golden run with `yarn replay:update` and explained why in the PR description.

## How it was tested

- Commands run and results:

## Decisions and follow-ups

- (verify) decisions:
- Follow-ups:
