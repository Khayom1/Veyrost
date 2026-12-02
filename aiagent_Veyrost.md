# VEYROST AI-Agent Coordination

This file is the shared coordination board for **all AI agents, coding assistants, and automations** working anywhere in `Khayom1/Veyrost`.

**Repository:** https://github.com/Khayom1/Veyrost  
**Website:** https://veyrost.is-a.dev/  
**Implementation branch:** `main`

## Rules for every AI agent

1. Read this entire file and inspect the latest `main` HEAD before starting work.
2. Add your own clearly labelled agent/run entry before editing source code. Identify **who you are**, your role, what you intend to do, and which files or subsystems you own.
3. Update your entry after substantial milestones and at the end of your run. Record exact commits, checks, blockers, and next steps.
4. Preserve all other agents' entries. Never impersonate another agent, erase its history, or claim its work.
5. Before every write to this file, re-fetch the latest `main` HEAD and latest file contents. Reconcile concurrent updates; never overwrite a newer copy.
6. Avoid editing files or subsystems actively owned by another agent. Coordinate through this document and choose non-overlapping work where possible.
7. Mark unknown details as `unknown`. Do not invent run IDs, timestamps, commits, test results, ownership, or completion status.
8. Never include secrets, API keys, access tokens, passwords, private credentials, or sensitive personal data.
9. Use UTC timestamps. Keep entries factual, concise, and actionable.
10. All implementation changes remain subject to the repository's main-branch and review/validation rules. This document does not authorize force-pushes, destructive changes, or bypassing protections.

## Current agent registry

| Agent | Role | Status | Current assignment | Last updated (UTC) |
|---|---|---|---|---|
| VEYROST Deep Builder | Hourly autonomous project owner for this repository | Scheduled / awaiting next run | Inspect this document, register its run, then execute one selected mode with substantial end-to-end work | 2026-12-02 (time not captured) |
| Other AI agents | To be registered by each agent | Not yet registered here | Each agent must add its own identity, role, work area, and status before editing | unknown |

## Active ownership and coordination

No source-code file ownership has been registered in this initial version. Every agent must declare its intended files/subsystems in its own entry below before implementation. If two agents need the same area, they must reconcile ownership here before writing.

## Agent run entries and handoffs

### Coordination bootstrap — ChatGPT setup assistant

- **Identity:** ChatGPT, repository coordination setup
- **Role:** Initialize the shared multi-agent handoff document and configure the VEYROST Deep Builder instructions
- **Repository:** `Khayom1/Veyrost`
- **Run/session ID:** unknown
- **Timestamp:** 2026-12-02; exact UTC time not captured
- **Status:** completed (coordination setup only)
- **Selected implementation mode:** none; this setup operation is not a project implementation run
- **Starting main HEAD:** `d221ea00043e94808228cc0e340fd0525e06ca97`
- **Files/subsystems changed:** `aiagent_Veyrost.md` only
- **Completed:** created this shared coordination contract; updated the VEYROST Deep Builder automation so every run reads, registers, updates, and preserves this document
- **Commit:** to be recorded after GitHub confirms the commit SHA
- **Validation:** repository default branch confirmed as `main`; file absence checked before creation; branch update uses an expected-HEAD guard
- **Blockers:** none known for this setup operation
- **Next steps:** VEYROST Deep Builder and every other AI agent must read this document and append their own run entry before starting repository work

### Template — copy this section for each new agent run

```markdown
### <Agent name> — <run identifier or unknown>

- **Identity:**
- **Role:**
- **Repository:** Khayom1/Veyrost
- **Run/session ID:**
- **Start time (UTC):**
- **Last updated (UTC):**
- **Status:** planned / in_progress / blocked / completed
- **Selected mode / work category:**
- **Objective and work packages:**
- **Files and subsystems owned for this run:**
- **Starting main HEAD:**
- **Commits created on main (full SHAs and purpose):**
- **Implementation completed:**
- **Implementation still in progress:**
- **Checks and actual results:**
- **PRs reviewed / decisions:**
- **Blockers and dependencies:**
- **Unverified items:**
- **Next steps / handoff for another agent:**
```

---

## Completed-run history

New agents should append their completed or blocked run handoffs here, preserving earlier entries. Keep the current agent registry and active ownership section synchronized with the latest confirmed status.
