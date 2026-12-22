// Demo data for the local harness: a "Purchases" service project with a month of decisions.
// Every row here is made up for the harness; none of it is evidence of the app running on Jira.

const USERS = {
  maya: { displayName: 'Maya Lin' },
  jon: { displayName: 'Jon Reyes' },
  ada: { displayName: 'Ada Obi' },
  ben: { displayName: 'Ben Carter' },
  sam: { displayName: 'Sam Ortiz', admin: true },
  kofi: { displayName: 'Kofi Mensah' },
};

// [summary, requester, approver, day in Nov 2026, decision, reason | null (owed), via]
const DECIDED = [
  ['Standing desk for home office', 'maya', 'ada', 2, 'approved', 'Within the home-office allowance for this year', 'panel'],
  ['Design tool seats for two contractors', 'jon', 'ben', 2, 'declined', 'Contractors are covered by the agency licence until March', 'panel'],
  ['Replacement laptop charger', 'maya', 'ada', 3, 'approved', 'Under the no-quote limit and the old one is faulty', 'panel'],
  ['Conference ticket, DevOpsDays', 'jon', 'ada', 4, 'declined', 'Training budget for Q4 is fully committed', 'panel'],
  ['Noise-cancelling headphones', 'maya', 'ben', 4, 'approved', 'Open-plan seat, matches the accessibility policy', 'panel'],
  ['Annual plan for the survey tool', 'jon', 'ada', 5, 'declined', 'We already pay for an equivalent tool in Marketing', 'panel'],
  ['Second monitor', 'maya', 'ada', 5, 'approved', 'Standard equipment for design roles', 'panel'],
  ['Team offsite venue deposit', 'jon', 'ben', 6, 'approved', 'Quote is the lowest of three and inside the events budget', 'panel'],
  ['Ergonomic chair', 'maya', 'ben', 9, 'approved', 'Occupational health recommendation attached', 'panel'],
  ['Cloud credits top-up', 'jon', 'ada', 9, 'declined', 'Usage report shows 40% of the current credits unused', 'panel'],
  ['Books for the onboarding shelf', 'maya', 'ada', 10, 'approved', 'Small spend, requested by three teams', 'panel'],
  ['Stock photo subscription', 'jon', 'ben', 10, 'declined', 'Brand team supplies photography from the shared library', 'native'],
  ['USB-C dock', 'maya', 'ada', 11, 'approved', 'Needed for the new laptop model, no dock in stock', 'panel'],
  ['Customer dinner, Denver visit', 'jon', 'ben', 11, 'declined', null, 'native'],
];

// [summary, requester, approvers, hours waiting, asset, SLA hours left, linked request]
const PENDING = [
  ['Portable projector for client demos', 'jon', ['ada'], 30, 'HW-42', 3, null],
  ['Team licence for the diagram tool', 'maya', ['ada', 'ben'], 6, 'SW-7', 18, null],
  ['Whiteboard for the project room', 'maya', ['ben'], 52, null, -4, null],
  ['Travel to the Chicago partner workshop', 'jon', ['ada'], 2, null, 40, null],
  ['Replace laptop battery', 'jon', ['ben'], 20, 'HW-18', 10, 'IT-1'],
];

const at = (day, hour) => new Date(Date.UTC(2026, 11, day, hour, 15)).toISOString();
const HOUR = 3600 * 1000;

const ASSETS = {
  'HW-42': { label: 'Ceiling projector, Room 3B', type: 'Projector', attributes: [{ name: 'Warranty', value: 'Ended 2024' }, { name: 'Bought', value: '2021-04-12' }, { name: 'Status', value: 'Lamp failing' }] },
  'SW-7': { label: 'Diagram tool, team plan', type: 'Software licence', attributes: [{ name: 'Seats', value: '12 of 12 used' }, { name: 'Renews', value: '2027-03-01' }] },
  'HW-18': { label: '14-inch laptop (2022)', type: 'Laptop', attributes: [{ name: 'Owner', value: 'Jon Reyes' }, { name: 'Battery health', value: '71%' }] },
};
const approver = (id, decision) => ({ accountId: id, displayName: USERS[id].displayName, decision });

export function seed(state) {
  state.users = structuredClone(USERS);
  state.issues = {};
  state.comments = [];
  state.decisions = {};
  state.settings = {};
  state.kv = {};
  state.assets = structuredClone(ASSETS);
  state.pages = {
    100: {
      title: 'Travel and expenses policy',
      versions: [
        { number: 1, authorId: 'sam', createdAt: at(1, 9), message: 'First version' },
        { number: 2, authorId: 'ada', createdAt: at(3, 11), message: 'Added the client dinner limit' },
        { number: 3, authorId: 'ben', createdAt: at(15, 16), message: '' },
        { number: 4, authorId: 'maya', createdAt: at(17, 10), message: 'Taxi receipts now required over 40 GBP' },
      ],
    },
  };
  state.kv['page:100'] = { signoffs: [{ version: 2, accountId: 'sam', displayName: 'Sam Ortiz', decision: 'approved', reason: 'Matches the finance handbook, section 4', at: at(4, 9) }], editReasons: {} };
  let n = 0;

  for (const [summary, reporter, who, day, decision, reason, via] of DECIDED) {
    const key = `PUR-${++n}`;
    const decidedAt = at(day, 9 + (n % 7));
    state.issues[key] = {
      key, summary, reporter, created: at(day - 1, 8 + (n % 5)),
      statusName: decision === 'approved' ? 'Approved' : 'Declined',
      transitions: { Declined: ['Back to approval'] },
      approvals: [{ id: 1, name: 'Budget owner approval', finalDecision: decision, completedDate: decidedAt, approvers: [approver(who, decision)] }],
    };
    state.decisions[`${key}:1:${who}`] = {
      id: `${key}:1:${who}`, issueKey: key, projectKey: 'PUR', approvalId: '1', approvalName: 'Budget owner approval',
      approverId: who, approverName: USERS[who].displayName, decision, reason, via, decidedAt,
      reasonAt: reason ? (via === 'native' ? at(day, 16) : decidedAt) : null,
    };
    const verb = decision === 'approved' ? 'Approved' : 'Declined';
    if (via === 'native') state.comments.push({ issueKey: key, author: 'Fair Enough', at: decidedAt, body: `A reason for this decision has been requested from ${USERS[who].displayName}.` });
    if (reason) state.comments.push({ issueKey: key, author: USERS[who].displayName, at: decidedAt, body: `${verb}. Reason: ${reason}` });
  }

  state.issues['IT-1'] = { key: 'IT-1', summary: 'Order replacement battery from vendor', reporter: 'kofi', statusName: 'In Progress', created: new Date(Date.now() - 20 * HOUR).toISOString(), approvals: [] };
  for (const [summary, reporter, who, waited, asset, slaLeft, link] of PENDING) {
    const key = `PUR-${++n}`;
    const created = new Date(Date.now() - waited * HOUR).toISOString();
    state.issues[key] = {
      key, summary, reporter, created, assignee: 'kofi', asset,
      sla: [{ name: 'Time to decision', dueAt: new Date(Date.now() + slaLeft * HOUR).toISOString() }],
      links: link ? [link] : [],
      statusName: 'Waiting for approval',
      transitions: { Declined: ['Back to approval'] },
      approvals: [{ id: 1, name: 'Budget owner approval', finalDecision: 'pending', completedDate: null, createdDate: created, approvers: who.map((w) => approver(w, 'pending')) }],
    };
  }
  return state;
}
