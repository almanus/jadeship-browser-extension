import {
  persistAllSuperbuyCookies,
  startSessionKeeper,
} from '../lib/sessionKeeper';

type Cookie = Partial<chrome.cookies.Cookie> & { name: string; domain: string };

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

function setup(localStore: Record<string, unknown> = {}) {
  let onChanged: (info: any) => void = () => {};
  const set = jest.fn((_d: any, cb?: (c: any) => void) => cb?.({}));
  (globalThis as any).chrome = {
    runtime: {
      lastError: undefined,
      onStartup: { addListener: jest.fn() },
      onInstalled: { addListener: jest.fn() },
      onMessage: { addListener: jest.fn() },
    },
    alarms: {
      create: jest.fn(),
      get: jest.fn(),
      onAlarm: { addListener: jest.fn() },
    },
    storage: {
      local: {
        get: (keys: any, cb: (r: any) => void) =>
          cb({ ...keys, ...localStore }),
        set: (_v: any, cb?: () => void) => cb?.(),
      },
    },
    cookies: {
      getAll: jest.fn(async () => []),
      set,
      onChanged: {
        addListener: (fn: any) => {
          onChanged = fn;
        },
      },
    },
  };
  startSessionKeeper();
  const fire = async (cookie: Cookie, removed = false) => {
    onChanged({
      removed,
      cookie: {
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
        storeId: '0',
        hostOnly: false,
        session: false,
        value: 'x',
        ...cookie,
      },
    });
    await new Promise((r) => {
      setTimeout(r, 0);
    });
  };
  return { set, fire };
}

describe('session keeper', () => {
  it('turns a session login cookie into a long-lived one and keeps its attributes', async () => {
    const { set, fire } = setup();
    await fire({ name: 'sb_token', domain: '.superbuy.com', session: true });
    expect(set).toHaveBeenCalledTimes(1);
    const d = set.mock.calls[0][0];
    expect(d.url).toBe('https://superbuy.com/');
    expect(d.domain).toBe('.superbuy.com');
    expect(d.httpOnly).toBe(true);
    expect(d.secure).toBe(true);
    expect(d.expirationDate).toBeGreaterThan(now() + 170 * DAY);
  });

  it('does not add a domain attribute for host-only cookies', async () => {
    const { set, fire } = setup();
    await fire({
      name: 'uid',
      domain: 'www.superbuy.com',
      hostOnly: true,
      session: true,
    });
    expect(set.mock.calls[0][0].domain).toBeUndefined();
    expect(set.mock.calls[0][0].url).toBe('https://www.superbuy.com/');
  });

  it('extends a cookie that is about to expire', async () => {
    const { set, fire } = setup();
    await fire({
      name: 'sb_token',
      domain: '.superbuy.com',
      expirationDate: now() + 2 * DAY,
    });
    expect(set).toHaveBeenCalledTimes(1);
  });

  it('does not loop on cookies it already extended', async () => {
    const { set, fire } = setup();
    await fire({
      name: 'sb_token',
      domain: '.superbuy.com',
      expirationDate: now() + 180 * DAY,
    });
    expect(set).not.toHaveBeenCalled();
  });

  it('never resurrects a deleted cookie (logout keeps working)', async () => {
    const { set, fire } = setup();
    await fire(
      { name: 'sb_token', domain: '.superbuy.com', session: true },
      true
    );
    expect(set).not.toHaveBeenCalled();
  });

  it('ignores analytics cookies, other sites, and the anti-bot token', async () => {
    const { set, fire } = setup();
    await fire({ name: '_ga', domain: '.superbuy.com', session: true });
    await fire({ name: 'turingToken', domain: '.superbuy.com', session: true });
    await fire({ name: 'sid', domain: '.taobao.com', session: true });
    await fire({ name: 'sid', domain: '.notsuperbuy.com', session: true });
    expect(set).not.toHaveBeenCalled();
  });

  it('does nothing when the user turned the keeper off', async () => {
    const { set, fire } = setup({ sbKeepLogin: false });
    await fire({ name: 'sb_token', domain: '.superbuy.com', session: true });
    expect(set).not.toHaveBeenCalled();
  });

  it('"Save session now" (force) re-saves login cookies that are already long-lived', async () => {
    const { set } = setup();
    const base = {
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      storeId: '0',
      hostOnly: false,
      session: false,
      value: 'x',
    };
    (chrome.cookies.getAll as jest.Mock).mockResolvedValue([
      {
        ...base,
        name: 'sb_token',
        domain: '.superbuy.com',
        expirationDate: now() + 110 * DAY,
      },
      {
        ...base,
        name: '_ga',
        domain: '.superbuy.com',
        expirationDate: now() + 110 * DAY,
      },
    ]);
    set.mockClear();
    expect(await persistAllSuperbuyCookies()).toBe(0); // automatic sweep: nothing due yet
    expect(await persistAllSuperbuyCookies(true)).toBe(1); // manual: login cookie refreshed, analytics skipped
    expect(set.mock.calls[0][0].expirationDate).toBeGreaterThan(
      now() + 170 * DAY
    );
  });
});
