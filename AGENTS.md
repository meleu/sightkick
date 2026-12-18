## Exploring before a ticket

Before implementing a ticket, send an Explore subagent to map the code it touches. Ask for `file:line` ranges and the contracts that matter, not file contents. Then read only the ranges you will edit or call.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on the `meleu/sightkick` fork, never on upstream. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage roles, each label named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
