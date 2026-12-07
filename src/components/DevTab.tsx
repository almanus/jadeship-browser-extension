/**
 * Developer testing bar (Settings → Developer → Dev mode).
 * Runs each data source on its own for one item and shows status, time and raw output.
 */
import { CnLink } from 'cn-links';
import React, { useState } from 'react';

import { Card, send } from './ui';

type DevResult = { ok: boolean; ms: number; count?: number; summary: string; data?: string };
type FetchLog = { at: number; url: string; status: number | string; ms: number; bytes: number };

const PROBES: { id: string; label: string }[] = [
  { id: 'reddit', label: 'Reddit (live)' },
  { id: 'pullpush', label: 'PullPush archive' },
  { id: 'jadeship', label: 'Jadeship' },
  { id: 'uufinds-summary', label: 'UUFinds QC counts' },
  { id: 'uufinds-detail', label: 'UUFinds detail' },
  { id: 'uufinds-videos', label: 'UUFinds videos' },
  { id: 'doppel-agents', label: 'doppel.fit agents' },
  { id: 'findqc-snapshot', label: 'FindQC saved page' },
  { id: 'findqc-reach', label: 'FindQC reachable' },
  { id: 'stats', label: 'Stats popover data' },
  { id: 'insights', label: 'Sidebar data (all)' },
];

function parseItem(input: string) {
  const v = input.trim();
  if (/^\d{6,}$/.test(v)) return { marketplace: 'taobao', id: v };
  const r = CnLink.safeInstantiate(v);
  if (!r.success) return null;
  const d = r.data as any;
  return { marketplace: String(d.marketplace), id: String(d.id) };
}

const DevTab = () => {
  const [input, setInput] = useState('https://item.taobao.com/item.htm?id=700284994293');
  const [results, setResults] = useState<Record<string, DevResult | 'running'>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [log, setLog] = useState<FetchLog[] | null>(null);
  const [note, setNote] = useState('');
  const item = parseItem(input);

  const run = async (probe: string) => {
    if (!item) return;
    setResults((r) => ({ ...r, [probe]: 'running' }));
    const res = await send<DevResult>({ type: 'alm:dev', probe, item });
    setResults((r) => ({ ...r, [probe]: res ?? { ok: false, ms: 0, summary: 'no answer from the background (extension reloaded?)' } }));
  };
  const runAll = async () => {
    for (const p of PROBES) {
      // one at a time so the timings mean something
      // eslint-disable-next-line no-await-in-loop
      await run(p.id);
    }
  };

  return (
    <>
      <Card title="Test item">
        <input className="alm-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Item link or Taobao id" />
        <div className="alm-note" style={{ marginTop: 6 }}>
          {item ? `${item.marketplace} · ${item.id}` : 'Not a Taobao / Weidian / 1688 / agent link'}
        </div>
        <div className="alm-row-btns" style={{ marginTop: 8 }}>
          <button className="alm-btn primary sm" disabled={!item} onClick={runAll}>Run all</button>
          <button className="alm-btn sm" onClick={async () => setLog((await send<FetchLog[]>({ type: 'alm:dev', probe: 'log' })) ?? [])}>Request log</button>
          <button className="alm-btn sm" onClick={async () => { const r = await send<{ removed: number }>({ type: 'alm:dev', probe: 'clear-cache' }); setNote(`Cleared ${r?.removed ?? 0} cached entries`); }}>Clear cache</button>
          <button className="alm-btn sm" onClick={async () => { await send({ type: 'alm:dev', probe: 'reset-reddit' }); setNote('Reddit back-off reset'); }}>Reset Reddit back-off</button>
        </div>
        {note && <div className="alm-note" style={{ marginTop: 6 }}>{note}</div>}
      </Card>

      <Card title="Sources">
        {PROBES.map((p) => {
          const r = results[p.id];
          const done = r && r !== 'running' ? r : null;
          return (
            <div key={p.id} className="alm-dev-row">
              <div className="alm-dev-line">
                <span className={`alm-dev-dot ${r === 'running' ? 'run' : done ? (done.ok ? 'ok' : 'bad') : ''}`} />
                <span className="alm-dev-name">{p.label}</span>
                {done && <span className="alm-dev-ms">{done.ms} ms</span>}
                <button className="alm-btn sm" disabled={!item || r === 'running'} onClick={() => run(p.id)}>
                  {r === 'running' ? '…' : 'Run'}
                </button>
              </div>
              {done && (
                <div className="alm-dev-sum" onClick={() => setOpen(open === p.id ? null : p.id)} title="Show raw output">
                  {done.summary} {done.data ? (open === p.id ? '▾' : '▸') : ''}
                </div>
              )}
              {done?.data && open === p.id && <pre className="alm-dev-pre">{done.data}</pre>}
            </div>
          );
        })}
      </Card>

      {log && (
        <Card title={`Recent requests · ${log.length}`}>
          {!log.length && <div className="alm-note">No requests since the background last started.</div>}
          {log.map((l, i) => (
            <div key={i} className="alm-dev-log">
              <span className={`alm-dev-dot ${typeof l.status === 'number' && l.status < 400 ? 'ok' : 'bad'}`} />
              <span className="alm-dev-ms">{String(l.status)}</span>
              <span className="alm-dev-ms">{l.ms}ms</span>
              <span className="alm-dev-url" title={l.url}>{l.url.replace(/^https:\/\//, '')}</span>
            </div>
          ))}
        </Card>
      )}
    </>
  );
};

export default DevTab;
