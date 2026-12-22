# Fair Enough for Jira Service Management

[![tests](https://github.com/danielAsaboro/fair-enough/actions/workflows/tests.yml/badge.svg)](https://github.com/danielAsaboro/fair-enough/actions/workflows/tests.yml)

**You asked for a projector. Jira says "Declined". Nobody says why.**

Fair Enough makes every approval decision carry a reason, and shows it to the person who asked.

![In real Jira: declined with a reason in Fair Enough's panel, and Jira's own status beside it already reads Resolved, Declined](docs/images/live-decided.jpg)

<p>
  <img src="docs/images/live-refused.jpg" width="49%" alt="Declining without a reason is refused: the ruled lines turn red and ask for the reason first">
  <img src="docs/images/live-owed.jpg" width="49%" alt="Someone used Jira's own Decline button, so the same slip says Reason owed and asks them for it">
</p>

**[Install it on your site](https://developer.atlassian.com/console/install/e765fc4a-78ea-4a2f-b485-18fabbbcbd2c?signature=AYABeMKPbk0ZHz4QVyfhzE77YKYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBLGVfiKe%2BFPl5pYgD2An%2BnQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDAdp%2BNc0tlDPRHKV3QIBEIA76PBCNdaUFfTfahwcaifK4%2BY7ZtNBcjQvYxZfKvPHvRZuH%2FW799mv6lH5exzrjER37yDuOnZIa6adPHoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTLf5IPpngHz64%2BCDsVVBiAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMe%2BArTHs4nXp7pW4AAgEQgDu94RUbD9MD%2FWm3rht%2Fq969eDa24rhp2MsatQ7%2F5Bh5zZ44pSWE%2F7JxmbTVaCfjcys4K1%2Fo3%2BZlIZWySgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAfxySNZQB7e0ouTspIQWZJ8AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy%2FaesQO6qAMyMx39ACARCAOyTRKCKJ5g858NwSd%2BuK60rxcYq0u%2BdQwqAfiXgDGe4FT8foFZkYhq3tyWFplEYULsrosc7yiieVG2XjAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFesEtZLPTFzWZlf2AA1nKP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJxTW7JaWv%2FunBqYUleAFkKnUxZw6M95U7min74syq677nynjUHlHHZr1aR2ADh4RF4aANNZmljG6CNbDudeqYO2rM%3D&product=jira&product=confluence)**

**Judging this?** [JUDGES.md](JUDGES.md) is a ten-minute path with what you should see at each step. [docs/live-checks.md](docs/live-checks.md) says what has run on a real Atlassian site and what hasn't.

## The problem

An approver in Jira Service Management can decline a request without a word. ["Ability to display screens on Approve/Deny"](https://jira.atlassian.com/browse/JSDCLOUD-6989) has 758 votes and has been open since 2018. In November 2025 Atlassian answered: "we will not be addressing this feature in the near term."

## What it does

| | Jira on its own | With Fair Enough |
|---|---|---|
| Decline a request | One click, no reason | Needs a reason, then answers Jira's own approval as you |
| The requester sees | "Declined" | Who decided, when and why, who has the request and how long is left |
| Someone uses Jira's own button | Nothing recorded | **Reason owed**: it's caught, and they're asked for it |
| The approver is on holiday | The request waits | Their stand-in joins the live approval as soon as they're named, and slow decisions get a reminder |
| "Why do we decline things?" | Read every ticket | One trail with a count and a CSV |

![The customer portal: the reason comes first in the panel, and is in the request's activity too](docs/images/live-portal.jpg)

It keeps Jira's native approvals. Nothing is replaced, so your workflows, SLAs and emails carry on as they are.

![The decision trail inside a Jira project: reasons recorded, reasons owed, and every decision by day](docs/images/live-trail.jpg)

Approvers can also ask the requester a question first, attach a photo, or speak the reason: the speech model runs in the browser, so the audio never leaves the device.

**The same rule in two more places**

![A Confluence page with "Signed off by" under its title, opened to show the reason](docs/images/live-confluence.jpg)

- **Confluence:** sign a page off with a reason. Any later edit without a change note is owed one before the page can be signed off again.
- **Bitbucket** ([`bitbucket/`](bitbucket), a second app, because Forge doesn't mix Bitbucket and Jira permissions; tested on the local harness so far): a merge check fails while any reviewer's verdict has no reason.

![A Rovo agent quoting the reason a request was approved, and listing declines that still owe one](docs/images/live-agent.jpg)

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
