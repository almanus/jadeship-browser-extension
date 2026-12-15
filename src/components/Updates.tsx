import React, { useCallback, useEffect, useState } from 'react';

import type { UpdateStatus } from '../lib/updater';
import { Card, openTab, send, timeAgo } from './ui';

function useUpdates() {
  const [st, setSt] = useState<UpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);

  const run = useCallback(async (type: string) => {
    if (type === 'upd:check') setChecking(true);
    const r = await send<UpdateStatus>({ type });
    if (type === 'upd:check') setChecking(false);
    if (r && 'current' in r) setSt(r);
  }, []);

  return { st, checking, run };
}

/** Shared across the popup: one GitHub check per popup open. */
let checkedThisOpen = false;

const Steps = ({ st, run }: { st: UpdateStatus; run: (t: string) => void }) => (
  <>
    <ol className="alm-update-steps">
      <li>
        Download <b>chromium.zip</b>
      </li>
      <li>
        Unzip it and copy the files into your extension folder (replace the old
        ones)
      </li>
      <li>Done: the extension notices the new files and reloads itself</li>
    </ol>
    <div className="alm-update-actions">
      <button
        className="alm-btn sm primary"
        onClick={() => openTab(st.zipUrl || st.page!)}
      >
        Download
      </button>
      <button
        className="alm-btn sm"
        onClick={() => run('upd:reloadNow')}
        title="If it doesn’t reload by itself"
      >
        Reload now
      </button>
      {st.page && (
        <button className="alm-btn sm" onClick={() => openTab(st.page!)}>
          Details
        </button>
      )}
    </div>
  </>
);

/** Banner at the top of the popup when an update is out or was just installed. */
export const UpdateBanner = () => {
  const { st, run } = useUpdates();

  useEffect(() => {
    run('upd:status').then(() => {
      if (!checkedThisOpen) {
        checkedThisOpen = true;
        run('upd:check');
      }
    });
  }, [run]);

  // While an update is pending, watch for the unzipped files and reload into them.
  const pending = !!st?.available;
  useEffect(() => {
    if (!pending) return undefined;
    const t = window.setInterval(() => send({ type: 'upd:diskCheck' }), 2000);
    return () => window.clearInterval(t);
  }, [pending]);

  if (!st) return null;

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

  if (!st.available || st.snoozedNow) return null;
  return (
    <div className="alm-update">
      <div>
        <b>Update available: {st.latest}</b> (you have {st.current})
      </div>
      <Steps st={st} run={run} />
      <div className="alm-update-actions">
        <button className="alm-btn sm" onClick={() => run('upd:snooze')}>
          Remind me tomorrow
        </button>
      </div>
    </div>
  );
};

/** "Updates" card for the Settings tab. */
export const UpdatesCard = () => {
  const { st, checking, run } = useUpdates();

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
          disabled={checking}
          onClick={() => run('upd:check')}
        >
          {checking ? 'Checking…' : 'Check now'}
        </button>
      }
    >
      <div className="alm-note">
        Version <b>{st.current}</b> · {state} · last checked{' '}
        {timeAgo(st.checkedAt ?? null)}
        {st.error && !st.available ? ` (${st.error})` : ''}
      </div>
      {st.available && <Steps st={st} run={run} />}
      <div className="alm-note">
        Chrome only installs updates by itself for Chrome Web Store extensions.
        This one checks GitHub, tells you when there’s a new version, and
        reloads itself once you’ve copied in the new files.
      </div>
    </Card>
  );
};
