/**
 * Update check + one-click / automatic update.
 *
 * - Checks the latest GitHub release of the repo in manifest.homepage_url on browser start,
 *   every 6 hours and whenever the popup asks.
 * - If an optional native helper is installed ("Install Auto-Update.command", macOS), it can
 *   download the release's chromium.zip over the extension folder; then the extension reloads.
 * - Without the helper the popup shows a banner with a download link, plus a notification.
 */

export const UPDATE_ALARM = 'almanus-update-check';
const KEY = 'almUpdate';
const AUTO = 'almAutoUpdate';

export type UpdateState = {
  latest?: string;
  notes?: string;
  page?: string;
  zipUrl?: string | null;
  checkedAt?: number;
  error?: string | null;
  notified?: string;
  justUpdated?: { from: string; to: string } | null;
};

export type UpdateStatus = UpdateState & {
  current: string;
  available: boolean;
  auto: boolean;
  helper: boolean;
  helperMode?: string;
  extId: string;
  repo?: string;
};

type NativeReply = {
  ok: boolean;
  error?: string;
  mode?: string;
  missing?: boolean;
};

/** Is version a newer than b? ("2.10.0" > "2.9.1") */
export function isNewer(a?: string, b?: string) {
  if (!a || !b) return false;
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

export function repoFromHomepage(url?: string) {
  const m = (url || '').match(/github\.com\/([^/]+)\/([^/#?]+)/);
  if (!m) return null;
  const [, owner, repo] = m;
  return {
    owner,
    repo,
    host: `com.${owner}.${repo}`.toLowerCase().replace(/[^a-z0-9_.]/g, '_'),
  };
}

/** The Chromium build among the release assets (never the Firefox one). */
export function pickZip(
  assets: { name: string; browser_download_url: string }[] = []
) {
  const zips = assets.filter(
    (a) => /\.zip$/i.test(a.name) && !/firefox/i.test(a.name)
  );
  return (
    (zips.find((a) => /chrom/i.test(a.name)) || zips[0])
      ?.browser_download_url ?? null
  );
}

const manifest = () =>
  chrome.runtime.getManifest() as chrome.runtime.Manifest & {
    homepage_url?: string;
  };

async function getState(): Promise<UpdateState> {
  return ((await chrome.storage.local.get(KEY))[KEY] as UpdateState) || {};
}
async function setState(patch: Partial<UpdateState>) {
  const s = { ...(await getState()), ...patch };
  await chrome.storage.local.set({ [KEY]: s });
  return s;
}
async function autoOn() {
  return (await chrome.storage.local.get(AUTO))[AUTO] !== false;
}

function native(msg: object): Promise<NativeReply> {
  const r = repoFromHomepage(manifest().homepage_url);
  if (!r || !chrome.runtime.sendNativeMessage) {
    return Promise.resolve({ ok: false, error: 'unsupported' });
  }
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendNativeMessage(r.host, msg, (res: NativeReply) => {
        if (chrome.runtime.lastError)
          resolve({
            ok: false,
            error: chrome.runtime.lastError.message,
            missing: true,
          });
        else resolve(res || { ok: false, error: 'No reply' });
      });
    } catch (e) {
      resolve({
        ok: false,
        error: String((e as Error).message || e),
        missing: true,
      });
    }
  });
}

export async function applyUpdate(): Promise<NativeReply> {
  const s = await getState();
  const { version } = manifest();
  if (!isNewer(s.latest, version))
    return { ok: false, error: 'Already up to date' };
  const r = await native({
    action: 'update',
    zipUrl: s.zipUrl,
    version: s.latest,
  });
  if (!r.ok) return r;
  await setState({ justUpdated: { from: version, to: s.latest! } });
  setTimeout(() => chrome.runtime.reload(), 300); // load the new files from disk
  return { ok: true };
}

async function onUpdateAvailable(s: UpdateState) {
  if (await autoOn()) {
    const ping = await native({ action: 'ping' });
    if (ping.ok && (await applyUpdate()).ok) return;
  }
  if (s.notified !== s.latest && chrome.notifications) {
    await setState({ notified: s.latest });
    const m = manifest();
    chrome.notifications.create('almanus-update', {
      type: 'basic',
      iconUrl: m.icons?.['128'] ?? '',
      title: `${m.name} ${s.latest} is available`,
      message: `You have ${m.version}. Click to update.`,
      priority: 1,
    });
  }
}

export async function checkForUpdate(): Promise<UpdateState> {
  const r = repoFromHomepage(manifest().homepage_url);
  if (!r) return setState({ error: 'No GitHub repo in manifest' });
  try {
    const res = await fetch(
      `https://api.github.com/repos/${r.owner}/${r.repo}/releases/latest`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      }
    );
    if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
    const rel = await res.json();
    const s = await setState({
      latest: String(rel.tag_name || '').replace(/^v/, ''),
      notes: rel.body || '',
      page: rel.html_url,
      zipUrl: pickZip(rel.assets),
      checkedAt: Date.now(),
      error: null,
    });
    if (isNewer(s.latest, manifest().version)) await onUpdateAvailable(s);
    return s;
  } catch (e) {
    return setState({
      checkedAt: Date.now(),
      error: String((e as Error).message || e),
    });
  }
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  const s = await getState();
  const m = manifest();
  const ping = await native({ action: 'ping' });
  return {
    ...s,
    current: m.version,
    available: isNewer(s.latest, m.version),
    auto: await autoOn(),
    helper: !!ping.ok,
    helperMode: ping.mode,
    extId: chrome.runtime.id,
    repo: m.homepage_url,
  };
}

/** Wires every listener. Call once from the service worker. Chrome only (no-op elsewhere). */
export function startUpdater() {
  if (typeof chrome === 'undefined' || !chrome.alarms || !chrome.storage)
    return;

  chrome.runtime.onInstalled.addListener(() => {
    chrome.alarms.create(UPDATE_ALARM, {
      delayInMinutes: 1,
      periodInMinutes: 360,
    });
  });
  chrome.runtime.onStartup.addListener(() => {
    checkForUpdate();
  });
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === UPDATE_ALARM) checkForUpdate();
  });

  chrome.notifications?.onClicked.addListener(async (id) => {
    if (id !== 'almanus-update') return;
    chrome.notifications.clear(id);
    if (!(await applyUpdate()).ok) {
      const s = await getState();
      chrome.tabs.create({ url: s.page || manifest().homepage_url });
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('upd:'))
      return false;
    (async () => {
      switch (msg.type) {
        case 'upd:check':
          await checkForUpdate();
          break;
        case 'upd:apply':
          return applyUpdate();
        case 'upd:setAuto':
          await chrome.storage.local.set({ [AUTO]: !!msg.value });
          break;
        case 'upd:dismiss':
          await setState({ justUpdated: null });
          break;
        default:
      }
      return getUpdateStatus();
    })().then(sendResponse, (e) =>
      sendResponse({ ok: false, error: String(e?.message || e) })
    );
    return true;
  });
}
