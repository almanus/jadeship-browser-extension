/**
 * Runs on superbuy.com. Tells the background session keeper whether you are logged in,
 * and wakes the session up when a tab that sat idle for a long time becomes visible again.
 *
 * Superbuy keeps a small "who am I" cache in sessionStorage (LOCAL_USER_INFO) and
 * localStorage (sb-user-tier). Guests have `notLogin: 1` / `userTier: "guest"`.
 */

import { partnerCodeFrom, readCookie, SUPERBUY_INVITE_COOKIE, SUPERBUY_PARTNER_CODE, superbuyReferralTarget } from './lib/referral';

const WAKE_AFTER_MS = 20 * 60 * 1000; // tab hidden for 20+ minutes counts as "idle"
const GUEST_GRACE_MS = 25 * 1000; // page may still be loading the user, don't report "guest" too early
const RELOAD_GUARD_KEY = 'almanus_wake_reload';
const RELOAD_GUARD_MS = 30 * 60 * 1000;

function readJson(storage: Storage, key: string): Record<string, any> | null {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function detectLoggedIn(): boolean {
  const tier = readJson(localStorage, 'sb-user-tier');
  if (tier && typeof tier.userTier === 'string' && tier.userTier !== 'guest' && String(tier.uid) !== '0') {
    return true;
  }
  const info = readJson(sessionStorage, 'LOCAL_USER_INFO');
  if (info && !info.notLogin) {
    return Object.keys(info).some((k) => /^(uid|userid|user_id|username|user_name|nick|nickname|email|member|userinfo)/i.test(k));
  }
  return false;
}

function send<T = any>(message: object): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (res) => {
        if (chrome.runtime.lastError) resolve(undefined);
        else resolve(res as T);
      });
    } catch {
      resolve(undefined); // extension was reloaded; this orphaned script just stops
    }
  });
}

function main() {
  const loadedAt = Date.now();
  let lastReported: boolean | null = null;
  let hiddenAt: number | null = document.hidden ? Date.now() : null;

  const report = (loggedIn: boolean) => {
    if (lastReported === loggedIn) return;
    lastReported = loggedIn;
    send({ type: 'sb:loginState', loggedIn });
  };

  const check = () => {
    const loggedIn = detectLoggedIn();
    if (loggedIn) report(true);
    else if (lastReported === true || Date.now() - loadedAt > GUEST_GRACE_MS) report(false);
    return loggedIn;
  };

  check();
  const interval = window.setInterval(() => {
    try {
      check();
    } catch {
      window.clearInterval(interval);
    }
  }, 5000);

  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    const idleFor = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = null;
    if (idleFor < WAKE_AFTER_MS) return;

    // Tab was idle a long time: re-extend cookies and refresh the server session.
    const wasLoggedIn = lastReported === true;
    await send({ type: 'sb:wake' });

    // If the page itself forgot who you are but we know you were logged in, reload once.
    window.setTimeout(() => {
      const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
      if (wasLoggedIn && !detectLoggedIn() && Date.now() - last > RELOAD_GUARD_MS) {
        sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
      }
    }, 2500);
  });
}

/**
 * Sign-up pages get the Almanus partner code when the user has no referral yet
 * (Settings → Referral links → "Use referral links" turns this off).
 */
const REFERRAL_GUARD_KEY = 'almanus_ref_redirect';
function referralWatch() {
  let lastHref = '';
  const run = () => {
    if (window.location.href === lastHref) return;
    lastHref = window.location.href;
    try {
      chrome.storage.local.get({ affiliateProgram: true, customAffiliateRefs: {} }, (r) => {
        if (chrome.runtime.lastError || r.affiliateProgram === false) return;
        const code = partnerCodeFrom(r.customAffiliateRefs?.superbuy) ?? SUPERBUY_PARTNER_CODE;
        const target = superbuyReferralTarget(new URL(window.location.href), readCookie(document.cookie, SUPERBUY_INVITE_COOKIE), code);
        if (!target) return;
        // Never loop: at most one redirect a minute per tab.
        const last = Number(sessionStorage.getItem(REFERRAL_GUARD_KEY) || 0);
        if (Date.now() - last < 60_000) return;
        sessionStorage.setItem(REFERRAL_GUARD_KEY, String(Date.now()));
        window.location.replace(target);
      });
    } catch {
      /* extension reloaded */
    }
  };
  run();
  // Superbuy switches between login and sign-up without reloading.
  const t = window.setInterval(() => {
    try {
      run();
    } catch {
      window.clearInterval(t);
    }
  }, 800);
}

main();
referralWatch();
