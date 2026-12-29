## Exploring before a ticket

Before implementing a ticket, send an Explore subagent to map the code it touches. Ask for `file:line` ranges and the contracts that matter, not file contents. Then read only the ranges you will edit or call.

## Checking a ticket

Run `yarn check` alone, after the last review fix: suites running side by side overload the machine and time out. It is the only run of the browser tests, since CI covers just lint, types and unit tests.

## Failures and loose ends

A test that also fails on the base commit is a bug with no owner. File it with the failing command and output, or link the existing issue, before finishing the ticket. Do the same for any known gap or deferred decision.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on the `meleu/sightkick` fork, never on upstream. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage roles, each label named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
