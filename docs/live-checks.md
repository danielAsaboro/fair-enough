# What ran on a real Atlassian site

Checked on Dec 22 2026 on an Atlassian demo site, by running the app's own adapter code on Forge.

| Behaviour | Result |
|---|---|
| Install in Jira and in Confluence, production environment | Pass |
| Forge SQL ledger: create tables, write, update, read back every field, delete | Pass |
| The same decision recorded twice is stored once | Pass |
| Read a pending approval, its approvers and its SLAs as the app | Pass |
| A decision made through Jira's native approval with no reason becomes "Reason owed", and the approver is asked | Pass, within 12 seconds |
| Adding a stand-in to a request already waiting puts them in the live approval step | Pass |
| A second sweep doesn't add the stand-in or the comment again | Pass |
| Reminder as an internal note that mentions the approver | Pass |
| Load sample: 16 decisions and four real requests with an approval step | Pass, 9 seconds |
| Remove sample deletes the requests | Pass |
| Confluence page and version history, and the line under the title | Pass |
| Forge Realtime signs a channel token | Pass |

## Tested only on the local harness

These are covered by tests and the local harness, but have not been confirmed on a real site:
- the screens inside Jira, the portal and Confluence, and live updates arriving in them
- answering an approval as the signed-in person, including a portal-only customer
- the photo upload and the microphone inside Forge's frame
- the agent tools called through MCP
- the Bitbucket merge check on a real pull request

## Found by running it live

- Forge storage rejects `null`, so removing the sample failed after deleting its requests. Fixed, and the harness now rejects it too.
- Jira returns SLAs that haven't started, which showed as blank rows. They're left out now.
- Every existing Confluence page has old edits with no change note, so nobody could give one its first sign-off. The first sign-off now sets the baseline.
