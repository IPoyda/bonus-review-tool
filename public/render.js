// @ts-check

/** @typedef {'manager' | 'people'} Role */
/**
 * @typedef {{ id: string, employeeId: string, cycleId: string, amount: number, justification: string,
 *   status: 'pending' | 'approved', version: number, updatedAt: string }} Allocation
 * @typedef {{ employeeId: string, name: string, title: string | null, teamId: string, teamName: string,
 *   baseSalary: number, rating: string | null, maxBonus: number, allocation: Allocation | null,
 *   previousBonus: { cycleId: string, amount: number } | null }} ReviewRow
 * @typedef {{ teamId: string, teamName: string, budget: number, approved: number, pending: number,
 *   remaining: number }} TeamBudget
 * @typedef {{ action: string, oldAmount: number | null, newAmount: number, oldStatus: string | null,
 *   newStatus: string, oldJustification: string | null, newJustification: string,
 *   actor: { id: string, displayName: string }, occurredAt: string }} HistoryEntry
 */

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** @param {number | null | undefined} amount */
export const formatMoney = (amount) => (amount === null || amount === undefined ? '—' : money.format(amount));

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, string>} [attributes]
 * @param {(Node | string | null)[]} [children]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function el(tag, attributes = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
  for (const child of children) {
    if (child !== null) {
      node.append(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return node;
}

/**
 * @param {string} action
 * @param {string} label
 * @param {Record<string, string>} data
 */
const actionButton = (action, label, data) => {
  const button = el('button', { type: 'button', 'data-action': action }, [label]);
  for (const [key, value] of Object.entries(data)) {
    button.dataset[key] = value;
  }
  return button;
};

/**
 * @param {ReviewRow} row
 * @param {{ role: Role, cycleOpen: boolean }} view
 */
export function renderRow(row, view) {
  const allocation = row.allocation;
  const canEdit = view.role === 'manager' && view.cycleOpen;
  const canApprove = view.role === 'people' && view.cycleOpen && allocation?.status === 'pending';

  /** @type {(Node | string)[]} */
  let amountCell;
  /** @type {Node | string} */
  let justificationCell;
  if (canEdit) {
    const amount = el('input', {
      name: 'amount',
      type: 'number',
      min: '0',
      step: '0.01',
      inputmode: 'decimal',
      'aria-label': `Bonus for ${row.name}`,
    });
    amount.value = allocation === null ? '' : String(allocation.amount);
    const justification = el('input', {
      name: 'justification',
      type: 'text',
      maxlength: '500',
      'aria-label': `Justification for ${row.name}`,
    });
    justification.value = allocation?.justification ?? '';
    amountCell = [amount, el('div', { class: 'hint' }, [`max ${formatMoney(row.maxBonus)}`])];
    justificationCell = justification;
  } else {
    amountCell = [allocation === null ? '—' : formatMoney(allocation.amount)];
    justificationCell = el('span', { class: 'justification' }, [allocation?.justification ?? '']);
  }

  const status = el('td', { 'data-col': 'status' }, [allocation?.status ?? '—']);
  if (allocation !== null) {
    status.className = `status-${allocation.status}`;
  }

  const ids = { employeeId: row.employeeId };
  const actions = el('td', { class: 'actions' }, [
    canEdit ? actionButton('save', 'Save', { ...ids, version: String(allocation?.version ?? '') }) : null,
    canApprove && allocation !== null
      ? actionButton('approve', 'Approve', {
          allocationId: allocation.id,
          version: String(allocation.version),
        })
      : null,
    allocation === null ? null : actionButton('history', 'History', { allocationId: allocation.id }),
  ]);

  const tr = el('tr', {}, [
    el('td', {}, [row.name]),
    el('td', {}, [row.teamName]),
    el('td', {}, [row.title ?? '']),
    el('td', { class: 'num' }, [formatMoney(row.baseSalary)]),
    el('td', {}, [row.rating ?? '']),
    el('td', { class: 'num', 'data-col': 'last-year' }, [formatMoney(row.previousBonus?.amount)]),
    el('td', { class: 'num' }, amountCell),
    el('td', {}, [justificationCell]),
    status,
    actions,
  ]);
  tr.dataset.employeeId = row.employeeId;
  return tr;
}

/** @param {TeamBudget} team */
export function renderBudget(team) {
  const used = team.approved + team.pending;
  const meter = el('meter', {
    min: '0',
    max: String(team.budget),
    value: String(used),
    'aria-label': `${team.teamName} budget used`,
  });
  return el('div', { class: 'budget' }, [
    el('strong', {}, [team.teamName]),
    `: ${formatMoney(used)} of ${formatMoney(team.budget)} (${formatMoney(team.approved)} approved, ${formatMoney(team.pending)} pending, ${formatMoney(team.remaining)} left)`,
    el('div', {}, [meter]),
  ]);
}

/** @param {HistoryEntry[]} entries */
export function renderHistory(entries) {
  if (entries.length === 0) {
    return el('p', {}, ['No changes recorded.']);
  }
  return el(
    'ol',
    { class: 'history' },
    entries.map((e) =>
      el('li', {}, [
        el('time', { datetime: e.occurredAt }, [
          new Date(e.occurredAt).toLocaleString('en-GB', { timeZone: 'UTC' }),
        ]),
        ` · ${e.actor.displayName} · ${e.action}: `,
        e.oldAmount === null || e.oldAmount === e.newAmount ? '' : `${formatMoney(e.oldAmount)} → `,
        formatMoney(e.newAmount),
        e.oldStatus === null || e.oldStatus === e.newStatus
          ? ` (${e.newStatus})`
          : ` (${e.oldStatus} → ${e.newStatus})`,
        el('div', { class: 'hint' }, [e.newJustification]),
      ]),
    ),
  );
}

/** @param {string} search */
export function sheetUrl(search) {
  const term = search.trim();
  return term === ''
    ? '/api/review-sheet'
    : `/api/review-sheet?${new URLSearchParams({ search: term }).toString()}`;
}

/**
 * @template {unknown[]} A
 * @param {(...args: A) => void} fn
 * @param {number} ms
 * @returns {(...args: A) => void}
 */
export function debounce(fn, ms) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      fn(...args);
    }, ms);
  };
}
