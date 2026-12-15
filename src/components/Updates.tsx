import React, { useCallback, useEffect, useState } from 'react';

import type { UpdateStatus } from '../lib/updater';
import { Card, openTab, Row, send, timeAgo } from './ui';

type Busy = null | 'check' | 'apply';

function useUpdates() {
  const [st, setSt] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (type: string, extra: object = {}, b: Busy = null) => {
      setBusy(b);
      const r = await send<UpdateStatus & { ok?: boolean; error?: string }>({
        type,
        ...extra,
      });
      setBusy(null);
      if (type === 'upd:apply') {
        if (r?.ok) setError(null);
        else setError(r?.error || 'Update failed');
        return;
      }
      if (r && 'current' in r) setSt(r);
    },
    []
  );

  return { st, busy, error, run };
}

/** Shared across the popup: one check per popup open. */
let checkedThisOpen = false;

/** Banner at the top of the popup when an update is out or was just installed. */
export const UpdateBanner = () => {
  const { st, busy, error, run } = useUpdates();

  useEffect(() => {
    run('upd:status').then(() => {
      if (!checkedThisOpen) {
        checkedThisOpen = true;
        run('upd:check');
      }
    });
  }, [run]);

  if (!st) return null;
  if (busy === 'apply')
    return (
      <div className="alm-update">Updating… the extension will reload.</div>
    );

  if (st.justUpdated) {
    return (
      <div className="alm-update">
        <div>
          ✓ Updated to <b>{st.current}</b>
        </div>
        <div className="alm-update-actions">
          {st.page && (
            <button className="alm-btn sm" onClick={() => openTab(st.page!)}>
              What’s new
            </button>
          )}
          <button className="alm-btn sm" onClick={() => run('upd:dismiss')}>
            OK
          </button>
        </div>
      </div>
    );
  }

  if (!st.available) return null;
  return (
    <div className="alm-update">
      <div>
        <b>Update available: {st.latest}</b> (you have {st.current})
      </div>
      <div className="alm-update-actions">
        {st.helper ? (
          <button
            className="alm-btn sm primary"
            onClick={() => run('upd:apply', {}, 'apply')}
          >
            Update now
          </button>
        ) : (
          <button
            className="alm-btn sm primary"
            onClick={() => openTab(st.zipUrl || st.page!)}
          >
            Download
          </button>
        )}
        <button className="alm-btn sm" onClick={() => openTab(st.page!)}>
          Details
        </button>
      </div>
      {!st.helper && (
        <div className="alm-update-hint">
          For one-click and automatic updates, double-click{' '}
          <b>Install Auto-Update (Windows).bat</b> (Windows) or{' '}
          <b>Install Auto-Update.command</b> (Mac) in the extension folder once.
        </div>
      )}
      {error && <div className="alm-update-hint">Error: {error}</div>}
    </div>
  );
};

/** "Updates" card for the Settings tab. */
export const UpdatesCard = () => {
  const { st, busy, error, run } = useUpdates();

  useEffect(() => {
    run('upd:status');
  }, [run]);

  if (!st) return null;
  let state = 'up to date';
  if (st.available) state = `${st.latest} available`;
  else if (st.error) state = 'check failed';

  return (
    <Card
      title="Updates"
      right={
        <button
          className="alm-btn sm"
          disabled={!!busy}
          onClick={() => run('upd:check', {}, 'check')}
        >
          {busy === 'check' ? 'Checking…' : 'Check now'}
        </button>
      }
    >
      <div className="alm-note">
        Version <b>{st.current}</b> · {state} · last checked{' '}
        {timeAgo(st.checkedAt ?? null)}
        {st.error && !st.available ? ` (${st.error})` : ''}
      </div>
      {st.available && st.helper && (
        <button
          className="alm-btn"
          disabled={!!busy}
          onClick={() => run('upd:apply', {}, 'apply')}
        >
          {busy === 'apply' ? 'Updating…' : `Update to ${st.latest}`}
        </button>
      )}
      {st.helper ? (
        <Row
          title="Install updates automatically"
          sub={`Auto-update helper is installed (${
            st.helperMode === 'git' ? 'git pull' : 'downloads the release zip'
          }). New versions install and reload by themselves.`}
          checked={st.auto}
          onChange={() => run('upd:setAuto', { value: !st.auto })}
        />
      ) : (
        <div className="alm-note">
          One-click and automatic updates need a small helper: double-click{' '}
          <b>Install Auto-Update (Windows).bat</b> (Windows) or{' '}
          <b>Install Auto-Update.command</b> (Mac) in the extension folder once,
          then reload the extension. Without it you get a banner and a download
          link when a new version is out.
        </div>
      )}
      {error && <div className="alm-note">Error: {error}</div>}
    </Card>
  );
};
