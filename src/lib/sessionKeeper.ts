/**
 * Superbuy session keeper.
 *
 * Why you get logged out:
 *  1. Login cookies are often "session cookies" (no expiry date). The browser throws
 *     them away when it closes / restarts / the computer shuts down.
 *  2. Cookies with a short expiry vanish after a few days of inactivity.
 *  3. Sliding server sessions only get refreshed when something talks to the server.
 *
 * What this module does (everything stays inside your own browser, nothing is sent anywhere
 * except to superbuy.com itself):
 *  - Re-saves every login-relevant Superbuy cookie with a long expiry date, so it survives
 *    restarts and long idle periods.
 *  - Sends a tiny background request to superbuy.com every ~20 minutes while you are logged in
 *    so the server keeps your session fresh.
 *  - Never touches a cookie that Superbuy itself has just deleted, so "Log out" still logs you out.
 *
 * It cannot extend a session that Superbuy's server has decided to end (hard server-side expiry).
 */

export const SESSION_ALARM = 'almanus-superbuy-keepalive';
const COOKIE_DOMAIN = 'superbuy.com';
const KEEPALIVE_URLS = [
  'https://www.superbuy.com/en',
  'https://www.superbuy.com/',
];
const PERSIST_SECONDS = 180 * 24 * 60 * 60; // 180 days (browsers cap at 400)
const REFRESH_BELOW_SECONDS = 60 * 24 * 60 * 60; // re-extend once <60 days remain
/** Analytics / ad / chat-widget cookies: never extended, they aren't part of the login. */
const IGNORED =
  /^(_ga|_gid|_gat|_gcl|_fbp|_fbc|_ttp|_tt_|ttcsid|_rdt|_TDID|intercom|__obref|__cf|cf_|_clck|_clsk|_hj|_uet|mp_|ajs_|amplitude|18ef|turingToken)/i;

export type SessionStatus = {
  enabled: boolean;
  keepAlive: boolean;
  loggedIn: boolean;
  lastSeenLoggedIn: number | null;
  lastPing: number | null;
  lastPingOk: boolean | null;
  cookies: {
    name: string;
    httpOnly: boolean;
    persistent: boolean;
    expires: number | null;
  }[];
  nextExpiry: number | null;
};

type KeeperSettings = { sbKeepLogin: boolean; sbKeepAlive: boolean };

function storageGet<T extends object>(keys: T): Promise<T> {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys as any, (r) => resolve(r as T));
  });
}

const storageSet = (v: object) =>
  new Promise<void>((resolve) => {
    chrome.storage.local.set(v, () => resolve());
  });

async function getKeeperSettings(): Promise<KeeperSettings> {
  return storageGet<KeeperSettings>({ sbKeepLogin: true, sbKeepAlive: true });
}

function cookieUrl(c: chrome.cookies.Cookie) {
  const host = c.domain.startsWith('.') ? c.domain.slice(1) : c.domain;
  return `http${c.secure ? 's' : ''}://${host}${c.path}`;
}

function isOurs(c: chrome.cookies.Cookie) {
  const d = c.domain.replace(/^\./, '');
  return d === COOKIE_DOMAIN || d.endsWith(`.${COOKIE_DOMAIN}`);
}

function shouldExtend(c: chrome.cookies.Cookie, force = false) {
  if (!isOurs(c) || IGNORED.test(c.name)) return false;
  if (c.session || force) return true;
  const remaining = (c.expirationDate ?? 0) - Date.now() / 1000;
  return remaining < REFRESH_BELOW_SECONDS;
}

/** Re-saves one cookie with a long expiry, keeping every other attribute identical.
 *  force: re-save even if it still has plenty of time left (manual "Save session now"). */
async function persistCookie(c: chrome.cookies.Cookie, force = false) {
  if (!shouldExtend(c, force)) return false;
  const details: chrome.cookies.SetDetails = {
    url: cookieUrl(c),
    name: c.name,
    value: c.value,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite,
    storeId: c.storeId,
    expirationDate: Math.floor(Date.now() / 1000) + PERSIST_SECONDS,
  };
  // hostOnly cookies must NOT get a domain attribute, domain cookies must keep theirs.
  if (!c.hostOnly) details.domain = c.domain;
  return new Promise<boolean>((resolve) => {
    chrome.cookies.set(details, (res) => {
      if (chrome.runtime.lastError) {
        console.debug(
          '[almanus] cookie persist failed',
          c.name,
          chrome.runtime.lastError.message
        );
        resolve(false);
      } else {
        resolve(!!res);
      }
    });
  });
}

/** Sweeps every Superbuy cookie once. Returns how many were extended.
 *  Without force, cookies with more than 60 days left are skipped (already safe). */
export async function persistAllSuperbuyCookies(
  force = false
): Promise<number> {
  const { sbKeepLogin } = await getKeeperSettings();
  if (!sbKeepLogin) return 0;
  const cookies = await chrome.cookies.getAll({ domain: COOKIE_DOMAIN });
  // One at a time, so chrome.cookies.set calls don't race each other.
  return cookies.reduce<Promise<number>>(
    async (n, c) => (await n) + ((await persistCookie(c, force)) ? 1 : 0),
    Promise.resolve(0)
  );
}

/** Background request that makes Superbuy's server refresh a sliding session. */
export async function pingSuperbuy(): Promise<boolean> {
  const { sbKeepAlive, sbKeepLogin } = await getKeeperSettings();
  if (!sbKeepAlive || !sbKeepLogin) return false;
  const { sbLoggedIn } = await storageGet({ sbLoggedIn: false });
  if (!sbLoggedIn) return false; // only ping when we know you are logged in
  // Try each URL in turn until one answers.
  const ok = await KEEPALIVE_URLS.reduce<Promise<boolean>>(
    async (prev, url) => {
      if (await prev) return true;
      try {
        const res = await fetch(url, {
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'text/html' },
        });
        return res.ok;
      } catch (e) {
        console.debug('[almanus] keepalive failed', e);
        return false;
      }
    },
    Promise.resolve(false)
  );
  await storageSet({ sbLastPing: Date.now(), sbLastPingOk: ok });
  await persistAllSuperbuyCookies(); // pick up anything the ping refreshed
  return ok;
}

export async function getSessionStatus(): Promise<SessionStatus> {
  const s = await storageGet({
    sbKeepLogin: true,
    sbKeepAlive: true,
    sbLoggedIn: false,
    sbLastSeen: 0,
    sbLastPing: 0,
    sbLastPingOk: null as boolean | null,
  });
  const cookies = await chrome.cookies.getAll({ domain: COOKIE_DOMAIN });
  const list = cookies
    .filter((c) => !IGNORED.test(c.name))
    .map((c) => ({
      name: c.name,
      httpOnly: c.httpOnly,
      persistent: !c.session,
      expires: c.session ? null : Math.round((c.expirationDate ?? 0) * 1000),
    }))
    .sort((a, b) => (a.expires ?? 0) - (b.expires ?? 0));
  const expiries = list.map((c) => c.expires).filter((x): x is number => !!x);
  return {
    enabled: s.sbKeepLogin,
    keepAlive: s.sbKeepAlive,
    loggedIn: s.sbLoggedIn,
    lastSeenLoggedIn: s.sbLastSeen || null,
    lastPing: s.sbLastPing || null,
    lastPingOk: s.sbLastPingOk,
    cookies: list,
    nextExpiry: expiries.length ? Math.min(...expiries) : null,
  };
}

/** Wires every listener. Call once from the service worker / background page. */
export function startSessionKeeper() {
  if (typeof chrome === 'undefined' || !chrome.cookies || !chrome.alarms)
    return;

  // 1. Every time Superbuy sets a cookie, immediately make it persistent.
  chrome.cookies.onChanged.addListener(async (info) => {
    if (info.removed) return; // never resurrect a cookie that was deleted on purpose (logout)
    const { sbKeepLogin } = await getKeeperSettings();
    if (!sbKeepLogin) return;
    persistCookie(info.cookie);
  });

  // 2. Sweep on browser start, install, and extension reload.
  const sweep = () => persistAllSuperbuyCookies();
  chrome.runtime.onStartup.addListener(sweep);
  chrome.runtime.onInstalled.addListener(() => {
    sweep();
    chrome.alarms.create(SESSION_ALARM, {
      delayInMinutes: 1,
      periodInMinutes: 20,
    });
  });
  sweep();

  // 3. Keep-alive heartbeat (alarms survive service worker sleep and fire after the laptop wakes).
  chrome.alarms.get(SESSION_ALARM, (a) => {
    if (!a)
      chrome.alarms.create(SESSION_ALARM, {
        delayInMinutes: 1,
        periodInMinutes: 20,
      });
  });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === SESSION_ALARM) pingSuperbuy();
  });

  // 4. Messages from the Superbuy page script and the popup.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string') return false;
    if (msg.type === 'sb:loginState') {
      const loggedIn = !!msg.loggedIn;
      const update: Record<string, unknown> = { sbLoggedIn: loggedIn };
      if (loggedIn) update.sbLastSeen = Date.now();
      storageSet(update).then(() => sendResponse({ ok: true }));
      if (loggedIn) persistAllSuperbuyCookies();
      return true;
    }
    if (msg.type === 'sb:wake') {
      // Tab came back after a long idle: refresh cookies + ping the server.
      persistAllSuperbuyCookies()
        .then(() => pingSuperbuy())
        .then((ok) => sendResponse({ ok }));
      return true;
    }
    if (msg.type === 'sb:status') {
      getSessionStatus().then(sendResponse);
      return true;
    }
    if (msg.type === 'sb:persistNow') {
      persistAllSuperbuyCookies(!!msg.force).then((n) =>
        sendResponse({ ok: true, extended: n })
      );
      return true;
    }
    if (msg.type === 'sb:pingNow') {
      pingSuperbuy().then((ok) => sendResponse({ ok }));
      return true;
    }
    return false;
  });
}
