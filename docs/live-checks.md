# What ran on a real Atlassian site

Checked on Dec 22 2026 on an Atlassian demo site, first by running the app's own adapter code on Forge, then by using the installed production app in Jira, the customer portal and Confluence.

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
| Declining with no reason in the panel is refused | Pass |
| Declining with a reason answers Jira's own approval as the signed-in person, and posts the reason | Pass: Jira shows Resolved, Declined |
| Jira's own status beside the panel updates without a reload | Pass |
| The customer portal shows the reason first, in the panel and in the activity | Pass |
| An open panel changes to "Reason owed" by itself after Jira's own Decline button is used | Pass, within 10 seconds |
| Load sample and Remove sample from the Decision trail page | Pass |
| Sign off a Confluence page, and the line under its title says so | Pass |

## Tested only on the local harness

These are covered by tests and the local harness, but have not been confirmed on a real site:
- answering as a portal-only customer (someone with no Jira licence)
- asking the requester a question, and naming a stand-in, from the screen
- the photo upload and the microphone inside Forge's frame
- the agent tools called through MCP
- the Bitbucket merge check on a real pull request

## Found by running it live

- Forge storage rejects `null`, so removing the sample failed after deleting its requests. Fixed, and the harness now rejects it too.
- Jira returns SLAs that haven't started, which showed as blank rows. They're left out now.
- Every existing Confluence page has old edits with no change note, so nobody could give one its first sign-off. The first sign-off now sets the baseline.
- The portal gives the panel a column about 210 pixels wide. The layout now fits it, and puts the reason first.
- Jira's own approval box stayed on "waiting" after a decision in the panel until the page was reloaded. The panel now asks Jira to refresh.
