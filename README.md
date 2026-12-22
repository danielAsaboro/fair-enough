# Fair Enough for Jira Service Management

[![tests](https://github.com/danielAsaboro/fair-enough/actions/workflows/tests.yml/badge.svg)](https://github.com/danielAsaboro/fair-enough/actions/workflows/tests.yml)

**You asked for a projector. Jira says "Declined". Nobody says why.**

Fair Enough makes every approval decision carry a reason, and shows it to the person who asked.

<p>
  <img src="docs/images/refused.png" width="260" alt="Declining without a reason is refused: the ruled lines turn red and ask for the reason first">
  <img src="docs/images/requester.png" width="260" alt="The requester's page: declined by Ada Obi, with the reason she wrote and a red Declined stamp">
  <img src="docs/images/owed.png" width="260" alt="A decision made with Jira's own button has no reason, so the approver is asked for it on the same slip">
</p>

<sub>Screens captured from the local harness in this repo.</sub>

**Judging this?** [JUDGES.md](JUDGES.md) is a ten-minute path with what you should see at each step. [docs/live-checks.md](docs/live-checks.md) says what has run on a real Atlassian site and what hasn't.

## The problem

An approver in Jira Service Management can decline a request without a word. ["Ability to display screens on Approve/Deny"](https://jira.atlassian.com/browse/JSDCLOUD-6989) has 758 votes and has been open since 2018. In November 2025 Atlassian answered: "we will not be addressing this feature in the near term."

## What it does

| | Jira on its own | With Fair Enough |
|---|---|---|
| Decline a request | One click, no reason | Needs a reason, then answers Jira's own approval as you |
| The requester sees | "Declined" | Who decided, when and why, who has the request and how long is left |
| Someone uses Jira's own button | Nothing recorded | **Reason owed**: it's caught, and they're asked for it |
| The approver is on holiday | The request waits | Their stand-in joins the live approval, and slow decisions get a reminder |
| "Why do we decline things?" | Read every ticket | One trail with a count and a CSV |

It keeps Jira's native approvals. Nothing is replaced, so your workflows, SLAs and emails carry on as they are.

![The decision trail: 14 of 16 reasons recorded, two owed, with each decision, its reason and its approver by day](docs/images/trail.png)

Approvers can also ask the requester a question first, attach a photo, or speak the reason: the speech model runs in the browser, so the audio never leaves the device.

**The same rule in two more places**

<p>
  <img src="docs/images/confluence.png" width="300" alt="A Confluence sign-off sheet: signed off with a reason, and one later edit still owes its reason">
  <img src="docs/images/bitbucket.png" width="300" alt="A Bitbucket pull request: an approval with no reason fails the merge check until the reviewer explains it">
</p>

- **Confluence:** sign a page off with a reason. Any later edit without a change note is owed one before the page can be signed off again.
- **Bitbucket** ([`bitbucket/`](bitbucket), a second app, because Forge doesn't mix Bitbucket and Jira permissions): a merge check fails while any reviewer's verdict has no reason.

**For agents:** five read-only tools ([SKILL.md](skills/fair-enough/SKILL.md)) over Atlassian's MCP server. Why was this decided, what's waiting on me, what was declined and why, decisions about an asset, and a page's sign-off. Each answers only for what the caller can already open.

## How it works

```mermaid
flowchart LR
  A[Approver] -->|reason + decision| P[Panel in the portal or work item]
  P -->|1. write the reason| L[(Forge SQL ledger)]
  P -->|2. answer as the approver| J[Jira's native approval]
  N[Jira's own button] --> J
  J -->|work item updated| T[Trigger]
  T -->|no reason on file| L
  L --> R[Requester's page]
  L --> D[Decision trail and CSV]
  L --> M[MCP tools]
  S[Hourly check] -->|stand-ins and reminders| J
```

The reason is written before Jira is told, and taken back if Jira refuses. So a decision made in the panel is never missing its reason, and a reason never claims a decision that didn't happen.

## Privacy and permissions

No data leaves Atlassian ([privacy](PRIVACY.md)). There is no outside server and no external AI, and Forge reports both apps as eligible for Runs on Atlassian.

| Permission | Why |
|---|---|
| `read` / `write:servicedesk-request` | Read approvals and SLAs, answer an approval as you, post the reason |
| `read` / `write:jira-work` | Read the request, add a stand-in, raise and remove the sample |
| `read:jira-user` | Find a stand-in by name |
| `read:cmdb-*` | Show the Assets item a request is about |
| `read:page:confluence`, `read:confluence-user` | Page versions and who made them |
| `storage:app` | The ledger, settings and questions |

Requesters see the assignee and SLA by default. Linked work and Assets stay hidden until a project admin turns them on.

## Run it locally

```bash
npm install
npm --prefix static/ui install
npm run model:fetch
npm test
npm run dev
```

Open http://localhost:5630/ and switch person at the top right: Ada and Ben approve, Maya and Jon ask, Sam is the admin. Jira, Confluence and Bitbucket are stand-ins there; the app code is the real thing.

## Limits

- Decisions made with Jira's own button can only be caught afterwards. The requester may already have Jira's "declined" email by then.
- Forge apps don't show in the Jira mobile app.
- Assets need an Assets admin to give the app a role on the object schema.

Speech uses [Whisper tiny](https://huggingface.co/onnx-community/whisper-tiny) (OpenAI). Built with AI coding assistance. [MIT](LICENSE).
