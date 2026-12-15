/**
 * Update check + prompt.
 *
 * Chrome only auto-updates extensions from the Chrome Web Store, and an extension loaded with
 * "Load unpacked" cannot replace its own files. So, like most GitHub-distributed extensions:
 * - check the latest GitHub release (browser start, every 6 hours, when the popup opens),
 * - prompt the user (popup banner + one notification) to download it,
 * - and as soon as the new files are in the extension folder, reload into them automatically
 *   (an unpacked extension serves its files straight from disk, so we can see the new manifest).
 */

export const UPDATE_ALARM = 'almanus-update-check';
export const DISK_ALARM = 'almanus-disk-check';
const KEY = 'almUpdate';

export type UpdateState = {
  latest?: string;
  notes?: string;
  page?: string;
  zipUrl?: string | null;
  checkedAt?: number;
  error?: string | null;
  notified?: string;
  snoozed?: number;
  justUpdated?: { from: string; to: string } | null;
};

export type UpdateStatus = UpdateState & {
  current: string;
  available: boolean;
  snoozedNow: boolean;
  repo?: string;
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
  return { owner, repo };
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

/** Version of the manifest.json now on disk (differs from the running one after unzipping). */
export async function diskVersion(): Promise<string | null> {
  try {
    const r = await fetch(chrome.runtime.getURL('manifest.json'), {
      cache: 'no-store',
    });
    return (await r.json()).version ?? null;
  } catch {
    return null;
  }
}

/** New files in the folder? Reload into them. Returns true if a reload was started. */
export async function reloadIfFilesChanged() {
  const v = await diskVersion();
  const { version } = manifest();
  if (!v || v === version) return false;
  await setState({ justUpdated: { from: version, to: v } });
  setTimeout(() => chrome.runtime.reload(), 200);
  return true;
}

export async function checkForUpdate(): Promise<UpdateState> {
  if (await reloadIfFilesChanged()) return getState();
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
    const m = manifest();
    const available = isNewer(s.latest, m.version);
    // While an update is pending, look for the new files every minute.
    if (available) chrome.alarms.create(DISK_ALARM, { periodInMinutes: 1 });
    else chrome.alarms.clear(DISK_ALARM);
    if (
      available &&
      s.notified !== s.latest &&
      !((s.snoozed ?? 0) > Date.now()) &&
      chrome.notifications
    ) {
      await setState({ notified: s.latest });
      chrome.notifications.create('almanus-update', {
        type: 'basic',
        iconUrl: m.icons?.['128'] ?? '',
        title: `${m.name} ${s.latest} is available`,
        message: `You have ${m.version}. Click to update.`,
        priority: 1,
      });
    }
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
  return {
    ...s,
    current: m.version,
    available: isNewer(s.latest, m.version),
    snoozedNow: (s.snoozed ?? 0) > Date.now(),
    repo: m.homepage_url,
  };
}

/** Wires every listener. Call once from the service worker. Chrome only (no-op elsewhere). */
export function startUpdater() {
  if (typeof chrome === 'undefined' || !chrome.alarms || !chrome.storage)
    return;

  chrome.runtime.onInstalled.addListener((d) => {
    chrome.alarms.create(UPDATE_ALARM, {
      delayInMinutes: 1,
      periodInMinutes: 360,
    });
    const { version } = manifest();
    if (
      d.reason === 'update' &&
      d.previousVersion &&
      d.previousVersion !== version
    ) {
      setState({ justUpdated: { from: d.previousVersion, to: version } });
    }
  });
  chrome.runtime.onStartup.addListener(() => {
    checkForUpdate();
  });
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === UPDATE_ALARM) checkForUpdate();
    if (a.name === DISK_ALARM) reloadIfFilesChanged();
  });

  chrome.notifications?.onClicked.addListener((id) => {
    if (id !== 'almanus-update') return;
    chrome.notifications.clear(id);
    const popup = manifest().action?.default_popup;
    if (popup) chrome.tabs.create({ url: chrome.runtime.getURL(popup) });
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('upd:'))
      return false;
    (async () => {
      switch (msg.type) {
        case 'upd:check':
          await checkForUpdate();
          break;
        case 'upd:diskCheck':
          await reloadIfFilesChanged();
          break;
        case 'upd:reloadNow':
          setTimeout(() => chrome.runtime.reload(), 100);
          break;
        case 'upd:snooze':
          await setState({ snoozed: Date.now() + 24 * 3600 * 1000 });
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
