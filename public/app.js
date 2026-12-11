// @ts-check
import { debounce, el, renderBudget, renderHistory, renderRow, sheetUrl } from './render.js';

/** @template {HTMLElement} T @param {string} id @returns {T} */
const $ = (id) => /** @type {T} */ (document.getElementById(id));

const ui = {
  user: /** @type {HTMLSelectElement} */ ($('user')),
  whoami: $('whoami'),
  logout: /** @type {HTMLButtonElement} */ ($('logout')),
  main: $('main'),
  signedOut: $('signed-out'),
  cycle: $('cycle'),
  search: /** @type {HTMLInputElement} */ ($('search')),
  exportButton: /** @type {HTMLButtonElement} */ ($('export')),
  message: $('message'),
  error: $('error'),
  budgets: $('budgets'),
  rows: $('rows'),
  history: $('history'),
  historyBody: $('history-body'),
  historyClose: /** @type {HTMLButtonElement} */ ($('history-close')),
};

/** @type {{ role: 'manager' | 'people' | null, cycleOpen: boolean }} */
const state = { role: null, cycleOpen: false };
/** @type {AbortController | undefined} */
let inflight;

class ApiError extends Error {
  /** @param {number} status @param {string} code @param {string} message */
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * @param {string} url
 * @param {{ method?: string, body?: unknown, signal?: AbortSignal }} [options]
 */
async function api(url, options = {}) {
  /** @type {RequestInit} */
  const init = { method: options.method ?? 'GET', headers: {}, credentials: 'same-origin' };
  if (options.signal !== undefined) {
    init.signal = options.signal;
  }
  if (options.body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(options.body);
  }
  const res = await fetch(url, init);
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    const error = payload?.error ?? {};
    throw new ApiError(res.status, String(error.code ?? 'ERROR'), String(error.message ?? res.statusText));
  }
  return res;
}

/** @param {unknown} error */
function showError(error) {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return;
  }
  ui.error.textContent =
    error instanceof ApiError ? `${error.message} (${error.code})` : 'Something went wrong.';
}

/** @param {string} text */
function showMessage(text) {
  ui.message.textContent = text;
  ui.error.textContent = '';
}

async function loadUsers() {
  const res = await api('/api/auth/dev-users');
  /** @type {{ id: string, displayName: string, role: string }[]} */
  const users = await res.json();
  ui.user.replaceChildren(
    el('option', { value: '' }, ['— choose —']),
    ...users.map((u) =>
      el('option', { value: u.id }, [
        `${u.displayName} (${u.role === 'people' ? 'People team' : 'manager'})`,
      ]),
    ),
  );
}

async function loadMe() {
  try {
    const me = await (await api('/api/me')).json();
    state.role = me.role;
    ui.user.value = me.id;
    ui.whoami.textContent = me.email;
    ui.logout.hidden = false;
    ui.exportButton.hidden = me.role !== 'people';
    ui.main.hidden = false;
    ui.signedOut.hidden = true;
    await loadSheet();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      state.role = null;
      ui.main.hidden = true;
      ui.signedOut.hidden = false;
      ui.logout.hidden = true;
      ui.whoami.textContent = '';
      return;
    }
    showError(error);
  }
}

async function loadSheet() {
  inflight?.abort();
  inflight = new AbortController();
  try {
    const sheet = await (await api(sheetUrl(ui.search.value), { signal: inflight.signal })).json();
    state.cycleOpen = sheet.cycle.status === 'open';
    ui.cycle.textContent = `${sheet.cycle.id}${state.cycleOpen ? '' : ' (closed)'}`;
    ui.budgets.replaceChildren(...sheet.teams.map(renderBudget));
    const view = { role: /** @type {'manager' | 'people'} */ (state.role), cycleOpen: state.cycleOpen };
    ui.rows.replaceChildren(...sheet.rows.map((/** @type {any} */ row) => renderRow(row, view)));
  } catch (error) {
    showError(error);
  }
}

/** @param {HTMLButtonElement} button */
async function save(button) {
  const tr = /** @type {HTMLTableRowElement} */ (button.closest('tr'));
  const amount = /** @type {HTMLInputElement} */ (tr.querySelector('input[name="amount"]')).value.trim();
  const justification = /** @type {HTMLInputElement} */ (tr.querySelector('input[name="justification"]'))
    .value;
  const version = button.dataset.version;
  /** @type {Record<string, unknown>} */
  const body = { amount, justification };
  if (version !== undefined && version !== '') {
    body.expectedVersion = Number(version);
  }
  await api(`/api/employees/${encodeURIComponent(String(button.dataset.employeeId))}/allocation`, {
    method: 'PUT',
    body,
  });
  showMessage('Saved.');
}

/** @param {HTMLButtonElement} button */
async function approve(button) {
  await api(`/api/allocations/${encodeURIComponent(String(button.dataset.allocationId))}/approve`, {
    method: 'POST',
    body: { expectedVersion: Number(button.dataset.version) },
  });
  showMessage('Approved.');
}

/** @param {HTMLButtonElement} button */
async function showHistory(button) {
  const entries = await (
    await api(`/api/allocations/${encodeURIComponent(String(button.dataset.allocationId))}/history`)
  ).json();
  ui.historyBody.replaceChildren(renderHistory(entries));
  ui.history.hidden = false;
}

async function exportPayroll() {
  const res = await api('/api/payroll/exports', { method: 'POST', body: {} });
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'bonus-payroll.csv';
  const url = URL.createObjectURL(await res.blob());
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showMessage(`Downloaded ${filename}.`);
}

ui.rows.addEventListener('click', (event) => {
  const button = /** @type {HTMLElement} */ (event.target).closest('button[data-action]');
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }
  const actions = { save, approve, history: showHistory };
  const run = actions[/** @type {keyof typeof actions} */ (button.dataset.action)];
  button.disabled = true;
  run(button)
    .then(() => (button.dataset.action === 'history' ? undefined : loadSheet()))
    .catch(async (error) => {
      showError(error);
      if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
        ui.error.textContent =
          'This bonus changed while you were looking at it. The latest version is now shown.';
        await loadSheet();
      }
    })
    .finally(() => {
      button.disabled = false;
    });
});

ui.user.addEventListener('change', () => {
  const userId = ui.user.value;
  if (userId === '') {
    return;
  }
  api('/api/auth/dev-login', { method: 'POST', body: { userId } })
    .then(() => {
      ui.search.value = '';
      ui.history.hidden = true;
      showMessage('');
      return loadMe();
    })
    .catch(showError);
});

ui.logout.addEventListener('click', () => {
  api('/api/auth/logout', { method: 'POST' })
    .then(() => {
      ui.user.value = '';
      return loadMe();
    })
    .catch(showError);
});

ui.search.addEventListener(
  'input',
  debounce(() => void loadSheet(), 300),
);
ui.exportButton.addEventListener('click', () => {
  exportPayroll().catch(showError);
});
ui.historyClose.addEventListener('click', () => {
  ui.history.hidden = true;
});

loadUsers().then(loadMe).catch(showError);
