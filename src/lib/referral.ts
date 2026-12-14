/**
 * Superbuy referral (Almanus partner code).
 *
 * How Superbuy handles it (from its own site code): any page opened with ?partnercode=X
 * saves X in the `superbuyLoginInviteCode` cookie for 30 days, and the sign-up form fills
 * its invite code from that cookie, then from the URL.
 *
 * We only add our code on a sign-up page when the user has no referral yet, so we never
 * replace a code someone else referred them with.
 */
export const SUPERBUY_PARTNER_CODE = 'strixy';
export const SUPERBUY_SIGNUP_URL = `https://www.superbuy.com/en/page/login?partnercode=${SUPERBUY_PARTNER_CODE}&type=register`;
export const SUPERBUY_INVITE_COOKIE = 'superbuyLoginInviteCode';

const REFERRAL_PARAMS = ['partnercode', 'invitationcode', 'code'];

/** Superbuy sign-up pages: /en/page/login?type=register and /en/page/register/ (not the success page). */
export function isSuperbuySignup(url: URL): boolean {
  if (!/(^|\.)superbuy\.com$/.test(url.hostname)) return false;
  const p = url.pathname.toLowerCase();
  if (/\/page\/register(\/|$)/.test(p)) return !p.includes('/success');
  return (
    /\/page\/login(\/|$)/.test(p) && url.searchParams.get('type') === 'register'
  );
}

/** Partner code from a Superbuy referral link (or a bare code); null if there is none. */
export function partnerCodeFrom(
  link: string | undefined | null
): string | null {
  const v = (link ?? '').trim();
  if (!v) return null;
  if (/^[\w-]{2,40}$/.test(v)) return v;
  try {
    const u = new URL(v);
    return (
      REFERRAL_PARAMS.map((k) => u.searchParams.get(k)).find(
        (x) => x && /^[\w-]{2,40}$/.test(x)
      ) ?? null
    );
  } catch {
    return null;
  }
}

export function readCookie(cookies: string, name: string): string | null {
  const hit = cookies
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`));
  if (!hit) return null;
  const v = decodeURIComponent(hit.slice(name.length + 1)).trim();
  return v || null;
}

/**
 * Where to send a Superbuy sign-up page so it carries `code`, or null to leave it alone:
 * not a sign-up page, the URL already has a referral, or the user already has one saved.
 */
export function superbuyReferralTarget(
  url: URL,
  savedInvite: string | null,
  code: string
): string | null {
  if (!code || !isSuperbuySignup(url)) return null;
  if (REFERRAL_PARAMS.some((k) => url.searchParams.get(k))) return null;
  if (savedInvite) return null;
  const next = new URL(url.href);
  next.searchParams.set('partnercode', code);
  return next.href;
}
