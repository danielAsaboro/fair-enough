---
name: fair-enough
description: Answer questions about approval decisions in Jira Service Management with Fair Enough's read-only tools. Use when someone asks why a request was approved or declined, what is waiting on their approval, which requests were declined and why, what was decided about an asset, or whether a Confluence page is signed off.
---

# Fair Enough

| The person asks | Tool | Give it |
|---|---|---|
| "Why was ITS-123 declined?" | `fair-enough-why-decided` | `issueKey` |
| "What's waiting on me?" | `fair-enough-waiting-on-me` | nothing |
| "What did we decline this month, and why?" | `fair-enough-declines` | `projectKey`, and `from` / `to` as YYYY-MM-DD |
| "What have we decided about laptop HW-42?" | `fair-enough-asset-decisions` | `projectKey`, `assetKey` |
| "Is this policy page signed off?" | `fair-enough-page-signoff` | `pageId`, the number in the page's URL |

## Rules

- Quote the reason as it was written, with who gave it and when. Don't soften it or guess at one.
- `reasonOwed: true` means nobody has said why yet. Say that, and name who owes it.
- "You don't have access to this" is the answer. Don't try another tool to get round it.
- These tools only read. To approve or decline, send the person to the request, where they give the reason themselves.
- For "what do we usually decline?", group the reasons you were given and say how many are missing.
