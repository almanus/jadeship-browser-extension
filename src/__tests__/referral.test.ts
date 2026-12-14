import { DEFAULT_AGENT, sanitizeAgents } from '../lib/agents';
import {
  isSuperbuySignup,
  partnerCodeFrom,
  readCookie,
  SUPERBUY_SIGNUP_URL,
  superbuyReferralTarget,
} from '../lib/referral';
import { defaultSettings } from '../models/Settings';

const u = (s: string) => new URL(s);

describe('Superbuy is the default agent', () => {
  it('for new installs and as the fallback', () => {
    expect(defaultSettings.myAgent).toBe('superbuy');
    expect(DEFAULT_AGENT).toBe('superbuy');
    expect(defaultSettings.agentsInToolbar[0]).toBe('superbuy');
    expect(sanitizeAgents('pandabuy', []).myAgent).toBe('superbuy');
  });
});

describe('Superbuy referral', () => {
  it('knows the sign-up pages', () => {
    expect(
      isSuperbuySignup(
        u('https://www.superbuy.com/en/page/login?type=register')
      )
    ).toBe(true);
    expect(
      isSuperbuySignup(
        u('https://www.superbuy.com/cn/page/login/?type=register')
      )
    ).toBe(true);
    expect(
      isSuperbuySignup(u('https://www.superbuy.com/en/page/register/'))
    ).toBe(true);
    expect(
      isSuperbuySignup(u('https://www.superbuy.com/en/page/register/success/'))
    ).toBe(false);
    expect(isSuperbuySignup(u('https://www.superbuy.com/en/page/login'))).toBe(
      false
    );
    expect(
      isSuperbuySignup(u('https://www.superbuy.com/en/page/buy/?url=x'))
    ).toBe(false);
    expect(isSuperbuySignup(u('https://evil.com/en/page/register/'))).toBe(
      false
    );
  });

  it('adds the code to a sign-up page with no referral', () => {
    expect(
      superbuyReferralTarget(
        u('https://www.superbuy.com/en/page/login?type=register'),
        null,
        'strixy'
      )
    ).toBe(
      'https://www.superbuy.com/en/page/login?type=register&partnercode=strixy'
    );
    expect(
      superbuyReferralTarget(
        u('https://www.superbuy.com/en/page/register/'),
        null,
        'strixy'
      )
    ).toBe('https://www.superbuy.com/en/page/register/?partnercode=strixy');
  });

  it('never replaces an existing referral, and never loops', () => {
    expect(
      superbuyReferralTarget(
        u(
          'https://www.superbuy.com/en/page/login?type=register&partnercode=other'
        ),
        null,
        'strixy'
      )
    ).toBeNull();
    expect(
      superbuyReferralTarget(
        u('https://www.superbuy.com/en/page/register/?invitationcode=abc'),
        null,
        'strixy'
      )
    ).toBeNull();
    expect(
      superbuyReferralTarget(
        u('https://www.superbuy.com/en/page/register/'),
        'other',
        'strixy'
      )
    ).toBeNull();
    expect(
      superbuyReferralTarget(u(SUPERBUY_SIGNUP_URL), null, 'strixy')
    ).toBeNull();
    expect(
      superbuyReferralTarget(u('https://www.superbuy.com/en/'), null, 'strixy')
    ).toBeNull();
  });

  it('reads codes and cookies', () => {
    expect(partnerCodeFrom(SUPERBUY_SIGNUP_URL)).toBe('strixy');
    expect(partnerCodeFrom('mycode')).toBe('mycode');
    expect(partnerCodeFrom('')).toBeNull();
    expect(
      readCookie(
        'a=1; superbuyLoginInviteCode=xyz; b=2',
        'superbuyLoginInviteCode'
      )
    ).toBe('xyz');
    expect(readCookie('a=1', 'superbuyLoginInviteCode')).toBeNull();
  });
});
