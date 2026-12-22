# For judges: ten minutes, start to finish

You need a site with Jira Service Management where you are an admin. An Atlassian demo site is ideal: its **IT Support** project already has an approval step. Confluence is optional (step 6).

| # | Do this | You should see |
|---|---|---|
| 1 | Open the install link, pick your site, install for Jira (and Confluence if you have it). | "Installation successful". |
| 2 | Open **IT Support**, then **Decision trail** in the project navigation. | An empty trail and a **Load sample** button. |
| 3 | Select **Load sample**. It takes about 10 seconds. | **14/16** reasons recorded, **2 owed**, and four requests waiting on you. |
| 4 | Open the first of those requests and find the **Fair Enough** panel (under Apps in the work item if it isn't showing). Select **Decline** without typing. | It refuses: "Write the reason first". Type a reason, decline again, and the slip is stamped. Jira's own approval is now declined by you, and the reason is a public comment. |
| 5 | Open the second request and decline it with **Jira's own Decline button**. Wait a few seconds and reload. | The panel says **Reason owed** and asks you for it. The trail now counts one more owed. |
| 6 | In Confluence, open any page and select **Not signed off** under the title. Sign it off with a reason, then edit the page without a change note. | The line under the title changes to "Changed since sign-off", and that edit is owed a reason before anyone can sign off again. |
| 7 | Back in the trail, select **Remove sample**. | The sample decisions and requests are gone. |

**To see the requester's side:** raise a request yourself from the portal, add another person as approver, and have them decline it. The reason appears on your request page in the portal.

## If something looks different

| You see | Why |
|---|---|
| Load sample adds 16 decisions but no requests | This project has no request type that waits for approval and needs only a summary. On a demo site, use IT Support. |
| "This request is not waiting on you" | You aren't on its approver list, or it's already decided. |
| No linked work or Assets on the panel | They're off until a project admin turns them on at the bottom of the trail, because the portal would show them to customers. |
| "Microphone blocked" on Speak | The browser or site policy blocks the microphone. Typing works the same. |

## Agent tools

After enabling the app's MCP tools in Atlassian Administration, ask Rovo or any MCP client:
- "Why was ITS-123 declined?"
- "What is waiting on my approval?"
- "Which requests were declined in ITS this month, and why?"

Each tool answers only for requests, projects and pages you can already open.
