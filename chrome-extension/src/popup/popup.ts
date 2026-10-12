import { AuthState, SiteConfig, UserSettings } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/selectors';
import './popup.css';

const SERVER_URL = 'https://unityhub.thecode18.com';

// ── Helpers ───────────────────────────────────────────────────────────────────

const $ = (id: string) => document.getElementById(id)!;

function showView(name: 'login' | 'main' | 'loading') {
  ['login', 'main', 'loading'].forEach(v => {
    $(`view-${v}`).classList.toggle('hidden', v !== name);
  });
}

// ── Storage ───────────────────────────────────────────────────────────────────

async function getAuth(): Promise<AuthState | null> {
  const { auth } = await chrome.storage.local.get('auth') as { auth?: AuthState };
  return auth ?? null;
}

async function getSiteConfigs(): Promise<SiteConfig[]> {
  const { siteConfigs } = await chrome.storage.local.get('siteConfigs') as { siteConfigs?: SiteConfig[] };
  return siteConfigs ?? [];
}

async function saveSiteConfigs(configs: SiteConfig[]) {
  await chrome.storage.local.set({ siteConfigs: configs });
}

async function getUserSettings(): Promise<UserSettings> {
  const { userSettings } = await chrome.storage.local.get('userSettings') as { userSettings?: UserSettings };
  return userSettings ?? { ...DEFAULT_SETTINGS };
}

async function saveUserSettings(s: UserSettings) {
  await chrome.storage.local.set({ userSettings: s });
}

// ── Activity logging (popup-side events) ──────────────────────────────────────

async function popupLog(text: string, kind: 'info' | 'ok' | 'error' = 'info') {
  const entry = { text, kind, time: new Date().toLocaleTimeString() };
  const { logs } = await chrome.storage.local.get('logs') as { logs?: typeof entry[] };
  const updated = [entry, ...(logs ?? [])].slice(0, 50);
  await chrome.storage.local.set({ logs: updated });
  addLog(text, kind);
}

// ── API ───────────────────────────────────────────────────────────────────────

async function apiLogin(username: string, password: string): Promise<AuthState> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000); // 12s timeout
  try {
    const res = await fetch(`${SERVER_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
    return {
      token: data.tokens.accessToken,
      refreshToken: data.tokens.refreshToken,
      userId: data.user.id,
      username: data.user.username,
      name: data.user.name || data.user.username,
      role: data.user.role,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new Error('Server timeout — check connection');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchUrls(token: string): Promise<{ _id?: string; url: string; type?: string; stake?: number; copyEnabled?: boolean }[]> {
  const res = await fetch(`${SERVER_URL}/api/urls`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Failed to fetch URLs');
  const data = await res.json();
  return data.urls ?? data;
}

async function saveUrlPrefs(token: string, id: string, prefs: { stake?: number; copyEnabled?: boolean }) {
  fetch(`${SERVER_URL}/api/urls/${id}/prefs`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(prefs),
  }).catch(() => {});
}

// ── Render site list ──────────────────────────────────────────────────────────

// Domains that are always SkyPanel regardless of how they were saved in the backend
const SKY_PANEL_DOMAINS = ['skybet365.live', 'sky24x7.co', 'sky-exchange.com'];

function resolveSkyPanelType(url: string, backendType?: string): string {
  try {
    const hostname = new URL(url).hostname;
    const isSky = SKY_PANEL_DOMAINS.some(d => hostname === d || hostname.endsWith('.' + d));
    if (isSky) return 'skyPanel';
  } catch {}
  return backendType ?? 'allPanel';
}

async function renderSiteList() {
  const auth = await getAuth();
  if (!auth) return;

  let urls: { _id?: string; url: string; type?: string; stake?: number; copyEnabled?: boolean }[] = [];
  let configs: SiteConfig[] = [];
  let settings: UserSettings;
  const urlIdMap: Record<string, string> = {};
  try {
    [urls, configs, settings] = await Promise.all([
      fetchUrls(auth.token),
      getSiteConfigs(),
      getUserSettings(),
    ]);
  } catch (err: any) {
    await popupLog(`Failed to load sites: ${err?.message ?? err}`, 'error');
    settings = await getUserSettings();
    configs = await getSiteConfigs();
    // Render what we have locally even if the server is unreachable
    const list = $('site-list');
    if (!configs.length) { list.innerHTML = '<p class="empty">Server unreachable. Check backend.</p>'; return; }
    urls = configs.map(c => ({ url: c.url, type: c.urlType }));
  }

  // Match by hostname so http/https differences and trailing slashes don't
  // drop a previously-active site (which would silently reset active → false).
  function sameHost(a: string, b: string): boolean {
    try { return new URL(a).hostname === new URL(b).hostname; } catch { return a === b; }
  }

  const merged: SiteConfig[] = urls.map(({ _id, url, type, stake: bStake, copyEnabled: bCopy }) => {
    if (_id) urlIdMap[url] = _id;
    const existing = configs.find(c => c.url === url || sameHost(c.url, url));
    const urlType = resolveSkyPanelType(url, existing?.urlType ?? type);
    // Backend stake/copyEnabled take priority so they sync across browsers
    const stake = bStake !== undefined && bStake > 0 ? bStake : (existing?.stake ?? settings.defaultStake);
    const copyEnabled = bCopy !== undefined ? bCopy : (existing?.copyEnabled ?? false);
    return existing
      ? { ...existing, url, urlType, stake, copyEnabled }
      : { url, urlType, stake, copyEnabled, active: false };
  });

  await saveSiteConfigs(merged);

  // Re-inject watcher for all active sites so bet slips fill stake without needing a page reload
  merged.filter(s => s.active).forEach(s => {
    chrome.runtime.sendMessage({ type: 'INJECT_WATCHER', siteUrl: s.url, stake: s.stake }).catch(() => {});
  });

  // Sync current active state to backend on every popup open
  const activeUrls = merged.filter(s => s.active).map(s => s.url);
  const authForSync = await getAuth();
  if (authForSync) {
    fetch(`${SERVER_URL}/api/users/me/active-sites`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authForSync.token}` },
      body: JSON.stringify({ urls: activeUrls }),
    }).catch(() => {});
  }

  const list = $('site-list');
  list.innerHTML = '';

  if (!merged.length) {
    list.innerHTML = '<p class="empty">No sites found.</p>';
    return;
  }

  merged.forEach((site, index) => {
    const hostname = (() => { try { return new URL(site.url).hostname; } catch { return site.url; } })();

    const row = document.createElement('div');
    row.className = 'site-row';
    row.innerHTML = `
      <div class="site-info">
        <label class="toggle">
          <input type="checkbox" class="toggle-cb" data-index="${index}" ${site.active ? 'checked' : ''} />
          <span class="toggle-slider"></span>
        </label>
        <span class="site-hostname site-link" title="Open ${site.url}" data-url="${site.url}">${hostname}</span>
      </div>
      <div class="site-actions">
        <button class="copy-btn ${site.copyEnabled ? 'copy-on' : ''}" data-index="${index}" title="Mirror bets to this site">⧉</button>
        <button class="oneclick-btn ${site.oneClickEnabled ? 'oneclick-on' : ''}" data-index="${index}" title="Enable native 1-Click Betting on this site">1C</button>
        <button class="parent-btn ${site.parent ? 'parent-on' : ''}" data-index="${index}" title="Set as hover-arm parent site (prototype)">P</button>
        <div class="stake-box">
          <span class="stake-prefix">₹</span>
          <input type="number" class="stake-inp" data-index="${index}" value="${site.stake}" min="1" />
        </div>
      </div>
    `;
    list.appendChild(row);
  });

  list.querySelectorAll<HTMLInputElement>('.toggle-cb').forEach(cb => {
    cb.addEventListener('change', async () => {
      const idx = Number(cb.dataset.index);
      merged[idx].active = cb.checked;
      await saveSiteConfigs(merged);
      const host = (() => { try { return new URL(merged[idx].url).hostname; } catch { return merged[idx].url; } })();
      await popupLog(`Site ${host} ${cb.checked ? 'activated' : 'deactivated'} (stake: ${merged[idx].stake})`, cb.checked ? 'ok' : 'info');

      // Sync active site state to backend so manager can see it
      const auth = await getAuth();
      if (auth) {
        fetch(`${SERVER_URL}/api/users/me/active-site`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
          body: JSON.stringify({ url: merged[idx].url, active: cb.checked }),
        }).catch(() => {});
      }

      if (cb.checked) {
        chrome.runtime.sendMessage({
          type: 'INJECT_WATCHER',
          siteUrl: merged[idx].url,
          stake: merged[idx].stake,
        }).catch(() => {});
      }
    });
  });

  list.querySelectorAll<HTMLInputElement>('.stake-inp').forEach(inp => {
    inp.addEventListener('change', async () => {
      const idx = Number(inp.dataset.index);
      merged[idx].stake = Number(inp.value) || settings.defaultStake;
      await saveSiteConfigs(merged);
      const host = (() => { try { return new URL(merged[idx].url).hostname; } catch { return merged[idx].url; } })();
      await popupLog(`Stake updated: ${host} → ₹${merged[idx].stake}`, 'info');
      const auth = await getAuth();
      const id = urlIdMap[merged[idx].url];
      if (auth && id) saveUrlPrefs(auth.token, id, { stake: merged[idx].stake });
      if (merged[idx].active) {
        chrome.runtime.sendMessage({
          type: 'INJECT_WATCHER',
          siteUrl: merged[idx].url,
          stake: merged[idx].stake,
        }).catch(() => {});
      }
    });
  });

  list.querySelectorAll<HTMLButtonElement>('.copy-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.index);
      merged[idx].copyEnabled = !merged[idx].copyEnabled;
      btn.classList.toggle('copy-on', merged[idx].copyEnabled);
      await saveSiteConfigs(merged);
      const host = (() => { try { return new URL(merged[idx].url).hostname; } catch { return merged[idx].url; } })();
      await popupLog(`Copy-bet ${merged[idx].copyEnabled ? 'enabled' : 'disabled'}: ${host}`, 'info');
      const auth = await getAuth();
      const id = urlIdMap[merged[idx].url];
      if (auth && id) saveUrlPrefs(auth.token, id, { copyEnabled: merged[idx].copyEnabled });
    });
  });

  list.querySelectorAll<HTMLButtonElement>('.oneclick-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.index);
      merged[idx].oneClickEnabled = !merged[idx].oneClickEnabled;
      btn.classList.toggle('oneclick-on', merged[idx].oneClickEnabled);
      await saveSiteConfigs(merged);
      const host = (() => { try { return new URL(merged[idx].url).hostname; } catch { return merged[idx].url; } })();
      await popupLog(`1-Click Betting ${merged[idx].oneClickEnabled ? 'enabled' : 'disabled'}: ${host}`, 'info');
    });
  });

  // Only one parent site at a time — selecting a new one clears the previous.
  list.querySelectorAll<HTMLButtonElement>('.parent-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.index);
      const makingParent = !merged[idx].parent;
      merged.forEach((s, i) => { s.parent = i === idx && makingParent; });
      await saveSiteConfigs(merged);
      list.querySelectorAll<HTMLButtonElement>('.parent-btn').forEach((b, i) => {
        b.classList.toggle('parent-on', merged[i].parent === true);
      });
      const host = (() => { try { return new URL(merged[idx].url).hostname; } catch { return merged[idx].url; } })();
      await popupLog(makingParent ? `Parent site set: ${host}` : `Parent site cleared: ${host}`, 'info');
      chrome.runtime.sendMessage({ type: 'PARENT_SITE_CHANGED' }).catch(() => {});
    });
  });

  list.querySelectorAll<HTMLElement>('.site-link').forEach(el => {
    el.addEventListener('click', () => {
      chrome.tabs.create({ url: el.dataset.url! });
    });
  });

  // ── Search filter ─────────────────────────────────────────────────────────
  const searchInp = $('site-search') as HTMLInputElement;
  searchInp.value = '';
  searchInp.oninput = () => {
    const q = searchInp.value.toLowerCase().trim();
    list.querySelectorAll<HTMLElement>('.site-row').forEach((row, i) => {
      const hostname = (merged[i] ? new URL(merged[i].url).hostname : '').toLowerCase();
      row.style.display = !q || hostname.includes(q) ? '' : 'none';
    });
  };
}

// ── Status dot ────────────────────────────────────────────────────────────────

function updateStatus(connected: boolean) {
  $('dot-status').className = `dot ${connected ? 'dot-connected' : 'dot-disconnected'}`;
}

async function pollStatus() {
  chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (res) => {
    if (res) updateStatus(res.connected);
  });
}

// ── Bottom nav tabs ───────────────────────────────────────────────────────────

function showTab(name: 'sites' | 'settings' | 'addurl') {
  $('tab-sites').classList.toggle('hidden', name !== 'sites');
  $('tab-settings').classList.toggle('hidden', name !== 'settings');
  $('tab-addurl').classList.toggle('hidden', name !== 'addurl');
  $('nav-sites').classList.toggle('nav-active', name === 'sites');
  $('nav-settings').classList.toggle('nav-active', name === 'settings');
  $('nav-addurl').classList.toggle('nav-active', name === 'addurl');
}

$('nav-sites').addEventListener('click', () => showTab('sites'));
$('nav-settings').addEventListener('click', async () => {
  await loadSettingsForm();
  showTab('settings');
});
$('nav-addurl').addEventListener('click', () => showTab('addurl'));

// ── Add URL ───────────────────────────────────────────────────────────────────

$('btn-add-url').addEventListener('click', async () => {
  const urlInput = $('add-url-input') as HTMLInputElement;
  const typeSelect = $('add-url-type') as HTMLSelectElement;
  const statusEl = $('add-url-status');
  const btn = $('btn-add-url') as HTMLButtonElement;

  const url = urlInput.value.trim();
  if (!url) {
    statusEl.textContent = 'Please enter a URL.';
    statusEl.className = 'settings-saved error-text';
    statusEl.classList.remove('hidden');
    return;
  }

  const auth = await getAuth();
  if (!auth) return;

  btn.disabled = true;
  btn.textContent = 'Adding…';
  statusEl.classList.add('hidden');

  try {
    const res = await fetch(`${SERVER_URL}/api/urls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({ url, type: typeSelect.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);

    urlInput.value = '';
    statusEl.textContent = 'URL added successfully.';
    statusEl.className = 'settings-saved';
    statusEl.classList.remove('hidden');
    // Refresh site list
    await renderSiteList();
  } catch (err: any) {
    statusEl.textContent = err.message ?? 'Failed to add URL.';
    statusEl.className = 'settings-saved error-text';
    statusEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'ADD URL';
    setTimeout(() => statusEl.classList.add('hidden'), 3000);
  }
});

// ── Settings form ─────────────────────────────────────────────────────────────

async function loadSettingsForm() {
  const s = await getUserSettings();
  ($('set-default-stake') as HTMLInputElement).value = String(s.defaultStake);
  setDirectionUI(s.direction);
  ($('sk-allPanel') as HTMLSelectElement).value = s.selectorKeys.allPanel ?? 'gameball';
  ($('sk-lordsExchange') as HTMLSelectElement).value = s.selectorKeys.lordsExchange ?? 'gameBallLordsExch';
}

function setDirectionUI(dir: 'up' | 'down') {
  $('dir-up').classList.toggle('dir-active', dir === 'up');
  $('dir-down').classList.toggle('dir-active', dir === 'down');
}

$('dir-up').addEventListener('click', () => setDirectionUI('up'));
$('dir-down').addEventListener('click', () => setDirectionUI('down'));

$('btn-save-settings').addEventListener('click', async () => {
  const defaultStake = Number(($('set-default-stake') as HTMLInputElement).value) || DEFAULT_SETTINGS.defaultStake;
  const direction = $('dir-up').classList.contains('dir-active') ? 'up' : 'down';
  const selectorKeys = {
    allPanel: ($('sk-allPanel') as HTMLSelectElement).value,
    lordsExchange: ($('sk-lordsExchange') as HTMLSelectElement).value,
  };
  await saveUserSettings({ defaultStake, direction, selectorKeys });
  const saved = $('settings-saved');
  saved.classList.remove('hidden');
  setTimeout(() => saved.classList.add('hidden'), 2000);
});

// ── Login flow ────────────────────────────────────────────────────────────────

$('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = ($('inp-username') as HTMLInputElement).value.trim();
  const password = ($('inp-password') as HTMLInputElement).value.trim();
  const errEl = $('login-error');
  const btn = $('btn-login') as HTMLButtonElement;

  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Logging in…';

  try {
    const auth = await apiLogin(username, password);
    await chrome.storage.local.set({ auth, savedCredentials: { username, password } });
    chrome.runtime.sendMessage({ type: 'CONNECT', auth }).catch(() => {});
    await init();
    await popupLog(`Logged in as ${auth.name || auth.username}`, 'ok');
  } catch (err: any) {
    errEl.textContent = err.message ?? 'Login failed';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Login';
  }
});

// ── Logout ────────────────────────────────────────────────────────────────────

$('btn-logout').addEventListener('click', async () => {
  await popupLog('Logged out', 'info');
  await chrome.storage.local.remove(['auth', 'logs']);
  chrome.runtime.sendMessage({ type: 'LOGOUT' });
  await init();
});

// ── Reload all site tabs ──────────────────────────────────────────────────────

$('btn-reload-tabs').addEventListener('click', async () => {
  const configs = await getSiteConfigs();
  const hostnames = new Set(
    configs.map(c => { try { return new URL(c.url).hostname; } catch { return ''; } }).filter(Boolean)
  );
  const tabs = await chrome.tabs.query({});
  let count = 0;
  for (const tab of tabs) {
    if (!tab.id || !tab.url) continue;
    try {
      if (hostnames.has(new URL(tab.url).hostname)) {
        chrome.tabs.reload(tab.id);
        count++;
      }
    } catch {}
  }
  await popupLog(count ? `Reloading ${count} tab${count !== 1 ? 's' : ''}…` : 'No matching tabs open', 'info');
});

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  showView('loading');
  const auth = await getAuth();

  if (!auth) {
    const { savedCredentials } = await chrome.storage.local.get('savedCredentials') as { savedCredentials?: { username: string; password: string } };
    if (savedCredentials) {
      ($('inp-username') as HTMLInputElement).value = savedCredentials.username;
      ($('inp-password') as HTMLInputElement).value = savedCredentials.password;
    }
    showView('login');
    return;
  }

  $('lbl-username').textContent = auth.name || auth.username;
  showView('main');
  showTab('sites');
  await Promise.all([renderSiteList(), pollStatus(), loadPersistedLogs()]);
  setInterval(pollStatus, 3000);
}

// ── Logs ──────────────────────────────────────────────────────────────────────

const MAX_LOGS = 50;

function addLog(text: string, kind: 'info' | 'ok' | 'error' = 'info') {
  const list = $('log-list');
  const entry = document.createElement('div');
  entry.className = `log-entry log-${kind}`;
  entry.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
  list.prepend(entry);
  while (list.children.length > MAX_LOGS) list.lastChild?.remove();
}

$('btn-clear-logs').addEventListener('click', async () => {
  $('log-list').innerHTML = '';
  await chrome.storage.local.set({ logs: [] });
});

async function loadPersistedLogs() {
  const { logs } = await chrome.storage.local.get('logs') as { logs?: { text: string; kind: string; time: string }[] };
  if (!logs?.length) return;
  const list = $('log-list');
  list.innerHTML = '';
  logs.forEach(({ text, kind, time }) => {
    const entry = document.createElement('div');
    entry.className = `log-entry log-${kind}`;
    entry.textContent = `[${time}] ${text}`;
    list.appendChild(entry);
  });
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'STATUS') updateStatus(msg.connected);
  if (msg.type === 'LOG') addLog(msg.text, msg.kind ?? 'info');
});

init();
