# Privacy

Fair Enough runs entirely on Atlassian Forge. It has no server of its own and sends nothing outside Atlassian.

**What it stores,** in Forge storage belonging to your site:
- each approval decision: the request or page, the approver's Atlassian account ID and display name, the decision, the reason they wrote and the time
- questions approvers ask and the answers
- stand-in dates, with the account ID and name of the approver and their stand-in
- project settings

**What it doesn't store:** email addresses, request descriptions, attachments or audio. When someone speaks a reason, the speech is turned into text in their browser and only the text is saved. Photos are attached to the Jira request itself.

**Who can see it:** a reason is posted on the request, so anyone who can open the request can read it. The decision trail follows access to the project. Agent tools answer only for what the person asking can already open.

**Deleting it:** uninstalling the app starts Atlassian's deletion of its stored data. Reasons posted as Jira comments stay on the request until someone deletes them there.

Questions: open an issue at https://github.com/danielAsaboro/fair-enough/issues
