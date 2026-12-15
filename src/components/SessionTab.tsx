import React, { useCallback, useEffect, useState } from 'react';

import { kvGet, kvSet } from '../lib/tools/kv';
import { Arrow, Card, inDays, openTab, Row, send, timeAgo, useToast } from './ui';

type Status = {
  enabled: boolean;
  keepAlive: boolean;
  loggedIn: boolean;
  lastSeenLoggedIn: number | null;
  lastPing: number | null;
  lastPingOk: boolean | null;
  cookies: { name: string; httpOnly: boolean; persistent: boolean; expires: number | null }[];
  nextExpiry: number | null;
};

const SessionTab = () => {
  const [st, setSt] = useState<Status | null>(null);
  const [showCookies, setShowCookies] = useState(false);
  const [busy, setBusy] = useState(false);
  const { show, node } = useToast();

  const load = useCallback(async () => {
    const s = await send<Status>({ type: 'sb:status' });
    if (s) setSt(s);
  }, []);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 4000);
    return () => window.clearInterval(t);
  }, [load]);

  const setPref = async (patch: { sbKeepLogin?: boolean; sbKeepAlive?: boolean }) => {
    await kvSet(patch);
    if (patch.sbKeepLogin) await send({ type: 'sb:persistNow' });
    load();
  };

  if (!st) return <div className="alm-empty">Loading session…</div>;

  const persistent = st.cookies.filter((c) => c.persistent).length;
  const sessionOnly = st.cookies.length - persistent;
  const dotClass = !st.enabled ? 'bad' : st.loggedIn ? 'ok' : 'warn';
  const headline = !st.enabled
    ? 'Session keeper is off'
    : st.loggedIn
    ? 'Superbuy: logged in & protected'
    : 'Superbuy: not logged in yet';

  return (
    <>
      <Card>
        <div className="alm-status">
          <div className={`alm-dot ${dotClass}`} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="alm-big">{headline}</div>
            <div className="alm-sub">
              {st.loggedIn
                ? `Login saved for about ${inDays(st.nextExpiry)} · last confirmed ${timeAgo(st.lastSeenLoggedIn)}`
                : 'Log in on superbuy.com once — Almanus remembers it from then on.'}
            </div>
          </div>
        </div>
        <div className="alm-row-btns" style={{ marginTop: 12 }}>
          <button className="alm-btn primary" onClick={() => openTab('https://www.superbuy.com/en')}>
            Open Superbuy <Arrow />
          </button>
          <button
            className="alm-btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await send<{ extended: number }>({ type: 'sb:persistNow', force: true });
              await load();
              setBusy(false);
              if (!r) show('Could not reach the extension');
              else if (!r.extended) show('No Superbuy login cookies found. Log in first');
              else show(`Saved ${r.extended} login cookie${r.extended === 1 ? '' : 's'} for 180 days`);
            }}
          >
            Save session now
          </button>
        </div>
      </Card>

      <Card title="Stay logged in">
        <Row
          title="Keep me logged in"
          sub="Stores your Superbuy login cookies with a long expiry so a restart, shutdown or days of inactivity don’t sign you out"
          checked={st.enabled}
          onChange={() => setPref({ sbKeepLogin: !st.enabled })}
        />
        <Row
          title="Background refresh"
          sub="Quietly pings superbuy.com every ~20 minutes while you’re logged in, so the server keeps your session fresh"
          checked={st.keepAlive}
          onChange={() => setPref({ sbKeepAlive: !st.keepAlive })}
        />
        {st.keepAlive && st.loggedIn && (
          <div className="alm-note">
            Last refresh: {timeAgo(st.lastPing)} {st.lastPingOk === false ? '· failed (offline?)' : st.lastPingOk ? '· ok' : ''}
          </div>
        )}
      </Card>

      <Card
        title="What’s saved"
        right={
          <button className="alm-btn sm" onClick={() => setShowCookies(!showCookies)}>
            {showCookies ? 'Hide' : 'Details'}
          </button>
        }
      >
        <div className="alm-sub">
          {persistent} long-lived · {sessionOnly} session-only cookie{st.cookies.length === 1 ? '' : 's'} on superbuy.com
        </div>
        {showCookies && (
          <div className="alm-scroll" style={{ marginTop: 8 }}>
            {st.cookies.map((c) => (
              <div key={c.name} className="alm-cookie">
                <code>{c.name}</code>
                <span>
                  {c.httpOnly && <span className="alm-tag" style={{ marginRight: 4 }}>🔒</span>}
                  <span className={`alm-tag ${c.persistent ? 'ok' : 'warn'}`}>{c.persistent ? inDays(c.expires) : 'session only'}</span>
                </span>
              </div>
            ))}
            {!st.cookies.length && <div className="alm-note">No Superbuy cookies yet.</div>}
          </div>
        )}
        <div className="alm-note">
          Everything stays in your browser. Almanus only re-saves cookies Superbuy already gave you; it never reads or sends your password. Clicking “Log out” on Superbuy still logs you out. If Superbuy’s server ends a session on its own after a fixed time, you’ll need to log in again.
        </div>
      </Card>
      {node}
    </>
  );
};

export default SessionTab;
