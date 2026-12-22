# For judges: ten minutes, start to finish

You need a site with Jira Service Management where you are an admin. An Atlassian demo site is ideal: its **IT Support** project already has an approval step. Confluence is optional (step 6).

| # | Do this | You should see |
|---|---|---|
| 1 | Open the [install link](https://developer.atlassian.com/console/install/e765fc4a-78ea-4a2f-b485-18fabbbcbd2c?signature=AYABeMKPbk0ZHz4QVyfhzE77YKYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBLGVfiKe%2BFPl5pYgD2An%2BnQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDAdp%2BNc0tlDPRHKV3QIBEIA76PBCNdaUFfTfahwcaifK4%2BY7ZtNBcjQvYxZfKvPHvRZuH%2FW799mv6lH5exzrjER37yDuOnZIa6adPHoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHTLf5IPpngHz64%2BCDsVVBiAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMe%2BArTHs4nXp7pW4AAgEQgDu94RUbD9MD%2FWm3rht%2Fq969eDa24rhp2MsatQ7%2F5Bh5zZ44pSWE%2F7JxmbTVaCfjcys4K1%2Fo3%2BZlIZWySgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAfxySNZQB7e0ouTspIQWZJ8AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy%2FaesQO6qAMyMx39ACARCAOyTRKCKJ5g858NwSd%2BuK60rxcYq0u%2BdQwqAfiXgDGe4FT8foFZkYhq3tyWFplEYULsrosc7yiieVG2XjAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFesEtZLPTFzWZlf2AA1nKP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJxTW7JaWv%2FunBqYUleAFkKnUxZw6M95U7min74syq677nynjUHlHHZr1aR2ADh4RF4aANNZmljG6CNbDudeqYO2rM%3D&product=jira&product=confluence), pick your site, tick Confluence if you have it, and install. | "Installation successful". |
| 2 | Open **IT Support**, then **Decision trail** in the project navigation. | An empty trail and a **Load sample** button. |
| 3 | Select **Load sample**. It takes about 10 seconds. | **14/16** reasons recorded, **2 owed**, and four requests to try. |
| 4 | Open the first of those requests and select the **Fair Enough** button under its title; the panel opens below. In the panel, select **Decline** without typing. | It refuses: "Write the reason first". Type a reason, decline again, and the slip is stamped. Jira's status changes to Resolved, Declined, and the reason is a public comment. |
| 5 | Open the second request, open the panel, then use **Jira's own Decline button** at the top right. | Within about ten seconds the panel changes by itself: **Reason owed**, asking you for it. The trail counts one more owed. |
| 6 | In Confluence, open any page and select **Not signed off** under the title. Sign it off with a reason, then edit the page without a change note. | The line under the title changes to "Changed since sign-off", and that edit is owed a reason before anyone can sign off again. |
| 7 | Back in the trail, select **Remove sample**. | The sample decisions and requests are gone. |

**To see the requester's side:** on the request you declined in step 4, select **View request in portal**. The reason is in the activity and in the Fair Enough panel.

## If something looks different

| You see | Why |
|---|---|
| Load sample adds 16 decisions but no requests | This project has no request type that waits for approval and needs only a summary. On a demo site, use IT Support. |
| "This request is not waiting on you" | You aren't on its approver list, or it's already decided. |
| No linked work or Assets on the panel | They're off until a project admin turns them on at the bottom of the trail, because the portal would show them to customers. |
| "Microphone blocked" on Speak | The browser or site policy blocks the microphone. Typing works the same. |

## Agent tools

In [Rovo Studio](https://studio.atlassian.com), create an agent, open its **Tools**, choose **Fair Enough** and tick the five tools. Rovo may add its own approval tools when it builds the agent; untick those. Then ask:
- "Why was ITS-123 declined?"
- "What is waiting on my approval?"
- "Which requests were declined in ITS this month, and why?"

For an outside MCP client, a site admin first turns the tools on under the app in Atlassian Administration (Apps > Sites > your site > Connected apps).

Each tool answers only for requests, projects and pages you can already open.

## Bitbucket (optional)

A separate app: [install link](https://developer.atlassian.com/console/install/5888569e-10a8-4bd2-9bdc-0c5d9c5ef0f6?signature=AYABeA4ePC9%2FbrULJg32TUGx7PUAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAAOo2yn1VpMrtzpu7QxqCAcP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ5UNngUCtLYhaSSgtv16JnrCRPE61GPhpJgZUMWlO3OBu30z3cTbgAhMbm6oEaQDcShhJFfGKKOV79EeyhpvJfzto%3D&product=bitbucket). It has only been tested on the local harness, not on a real pull request.
