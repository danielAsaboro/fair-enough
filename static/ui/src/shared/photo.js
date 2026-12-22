// Attach a photo to the request as evidence for the decision, as the person deciding.
// JSM's own attachment flow: upload to the service desk, then attach to the request.
import { requestJira } from '@forge/bridge';

async function ok(res, what) {
  if (!res.ok) throw new Error(`${what} failed (${res.status})`);
  return res.json();
}

export async function attachPhoto(issueKey, file) {
  const req = await ok(await requestJira(`/rest/servicedeskapi/request/${issueKey}`), 'read request');
  const form = new FormData();
  const name = file.name && file.name !== 'image.jpg' ? file.name : `evidence-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.jpg`;
  form.append('file', file, name);
  const tmp = await ok(await requestJira(`/rest/servicedeskapi/servicedesk/${req.serviceDeskId}/attachTemporaryFile`, {
    method: 'POST',
    headers: { 'X-Atlassian-Token': 'no-check', 'X-ExperimentalApi': 'opt-in' },
    body: form,
  }), 'upload photo');
  await ok(await requestJira(`/rest/servicedeskapi/request/${issueKey}/attachment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ExperimentalApi': 'opt-in' },
    body: JSON.stringify({ temporaryAttachmentIds: (tmp.temporaryAttachments || []).map((t) => t.temporaryAttachmentId), public: true }),
  }), 'attach photo');
  return name;
}
