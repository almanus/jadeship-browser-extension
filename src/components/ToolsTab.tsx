import type { AgentWithRaw } from 'cn-links';
import React, { useEffect, useMemo, useState } from 'react';

import { agentLabel, TRUSTED_AGENTS } from '../lib/agents';
import type { QcSite } from '../lib/qcSites';
import { QC_SITE_KEY, qcSiteLabel, qcUrl } from '../lib/qcSites';
import { parseLink, trackingUrls } from '../lib/tools/convertLink';
import { XIANYU_AGENTS, xianyuSupport } from '../lib/xianyu';
import { convert, CURRENCIES, fmt, getRates, type Rates } from '../lib/tools/currency';
import { kvGet, kvSet } from '../lib/tools/kv';
import { CLOTHES_ROWS, SHOE_ROWS } from '../lib/tools/sizes';
import { toggleWish } from '../lib/tools/wishlist';
import type { Settings } from '../models';
import { Arrow, Card, copyText, openTab, Search, useToast } from './ui';

type Props = { settings: Settings };

/* ── 1. Link converter ─────────────────────────────────── */
const LinkConverter = ({ settings, toast }: Props & { toast: (m: string) => void }) => {
  const [input, setInput] = useState('');
  const [target, setTarget] = useState<AgentWithRaw>(settings.myAgent);
  const [fromTab, setFromTab] = useState(false);
  const parsed = useMemo(() => parseLink(input), [input]);
  const [qcSite, setQcSite] = useState<QcSite>('doppel');
  useEffect(() => {
    kvGet<Record<string, QcSite>>({ [QC_SITE_KEY]: 'doppel' }).then((r) => setQcSite(r[QC_SITE_KEY]));
  }, []);

  useEffect(() => setTarget(settings.myAgent), [settings.myAgent]);

  // Prefill from the page you are looking at (only works on supported shopping sites).
  useEffect(() => {
    try {
      chrome.tabs?.query({ active: true, currentWindow: true }, (tabs) => {
        const url = tabs?.[0]?.url;
        if (url && parseLink(url)) {
          setInput(url);
          setFromTab(true);
        }
      });
    } catch {
      /* popup opened outside the extension (preview) */
    }
  }, []);

  const isXianyu = parsed?.marketplace === 'xianyu';
  const chips: AgentWithRaw[] = useMemo(() => {
    // Xianyu: only agents that can buy from it.
    if (isXianyu) return ['raw', ...(XIANYU_AGENTS as AgentWithRaw[])];
    const set = new Set<AgentWithRaw>(['raw', settings.myAgent, ...settings.agentsInToolbar]);
    return Array.from(set);
  }, [settings, isXianyu]);

  // Your agent can't buy from Xianyu: switch to the first one that can.
  useEffect(() => {
    if (isXianyu && target !== 'raw' && !xianyuSupport(target)) setTarget('superbuy');
    if (!isXianyu) setTarget(settings.myAgent);
  }, [isXianyu]); // eslint-disable-line react-hooks/exhaustive-deps

  const href = parsed?.as(target) ?? null;
  const platformName = isXianyu ? 'Goofish' : parsed?.marketplace;

  return (
    <>
      <div className="alm-hero">
        <h1 className="alm-h1">
          Shop China.
          <br />
          Pay <span className="alm-serif">smarter.</span>
        </h1>
        <div className="alm-pill">
          <Search />
          <input
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setFromTab(false);
            }}
            placeholder="Paste a Taobao, Weidian, 1688, Xianyu or agent link"
            spellCheck={false}
          />
          {input && (
            <button className="alm-icon-btn" style={{ border: 0, width: 28, height: 28 }} onClick={() => setInput('')} title="Clear">
              ✕
            </button>
          )}
        </div>
      </div>

      {input && !parsed && (
        <div className="alm-note" style={{ marginTop: -6, marginBottom: 12 }}>
          That doesn’t look like a supported product link yet.
        </div>
      )}

      {parsed && href && (
        <Card
          title={
            <span>
              {parsed.marketplace} <span className="alm-sub">· {parsed.id}</span>
            </span>
          }
          right={fromTab ? <span className="alm-tag ok">current page</span> : undefined}
        >
          <div className="alm-label">Convert to</div>
          <div className="alm-chips" style={{ marginBottom: 12 }}>
            {chips.map((a) => (
              <button key={a} className={`alm-chip${a === target ? ' active' : ''}`} onClick={() => setTarget(a)}>
                {a === 'raw' ? platformName : agentLabel(a)}
                {isXianyu && xianyuSupport(a) === 'form' ? ' · form' : ''}
                {isXianyu && xianyuSupport(a) === 'login' ? ' · login' : ''}
              </button>
            ))}
            {!isXianyu && <select
              className="alm-chip"
              style={{ background: 'transparent', maxWidth: 90 }}
              value=""
              onChange={(e) => e.target.value && setTarget(e.target.value as AgentWithRaw)}
              aria-label="More agents"
            >
              <option value="">more…</option>
              {TRUSTED_AGENTS.filter((a) => !chips.includes(a)).map((a) => (
                <option key={a} value={a}>
                  {agentLabel(a)}
                </option>
              ))}
            </select>}
          </div>
          {isXianyu && (
            <div className="alm-note" style={{ marginTop: -4, marginBottom: 10 }}>
              Xianyu is second-hand: only Superbuy and CSSBuy open the item directly. KakoBuy and LoongBuy open an order form with the link filled in.
              {settings.myAgent !== 'raw' && !xianyuSupport(settings.myAgent) ? ` ${agentLabel(settings.myAgent)} can't buy from Xianyu.` : ''}
            </div>
          )}
          <div className="alm-row-btns">
            <button className="alm-btn primary" onClick={() => openTab(href)}>
              Open in {target === 'raw' ? platformName : agentLabel(target)} <Arrow />
            </button>
            <button
              className="alm-btn"
              onClick={async () => {
                await copyText(href);
                toast('Link copied');
              }}
            >
              Copy
            </button>
            {!isXianyu && (
              <button className="alm-btn" onClick={() => openTab(qcUrl(qcSite, { marketplace: parsed.marketplace, id: parsed.id }))} title={`QC photos on ${qcSiteLabel(qcSite)}`}>
                QC photos
              </button>
            )}
            <button
              className="alm-btn"
              onClick={async () => {
                const raw = parsed.as('raw') ?? '';
                const saved = await toggleWish({
                  marketplace: parsed.marketplace,
                  id: parsed.id,
                  title: `${parsed.marketplace} · ${parsed.id}`,
                  url: raw,
                });
                toast(saved ? 'Saved to your list' : 'Removed from list');
              }}
            >
              ☆ Save
            </button>
          </div>
        </Card>
      )}
    </>
  );
};

/* ── 2. Currency ───────────────────────────────────────── */
const CurrencyCard = () => {
  const [amount, setAmount] = useState('100');
  const [code, setCode] = useState('EUR');
  const [rates, setRates] = useState<Rates | null>(null);
  const [rev, setRev] = useState(false); // false: ¥ → code, true: code → ¥
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    kvGet({ almCurrency: 'EUR' }).then((r) => setCode(r.almCurrency));
    getRates().then(setRates);
  }, []);

  const n = parseFloat(amount.replace(',', '.'));
  const out = rates && Number.isFinite(n) ? (rev ? convert(n, code, 'CNY', rates.rates) : convert(n, 'CNY', code, rates.rates)) : NaN;
  const rate = rates ? rates.rates[code] : undefined;

  return (
    <Card
      title="Currency"
      right={
        <button
          className="alm-btn sm"
          disabled={loading}
          onClick={async () => {
            setLoading(true);
            setRates(await getRates(true));
            setLoading(false);
          }}
        >
          {loading ? '…' : 'Refresh'}
        </button>
      }
    >
      <div className="alm-field-row">
        <input className="alm-input" type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <button className="alm-btn" onClick={() => setRev(!rev)} title="Swap direction" style={{ minWidth: 76 }}>
          {rev ? code : 'CNY ¥'} ⇄
        </button>
      </div>
      <div style={{ marginTop: 8 }}>
        <select
          className="alm-select"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            kvSet({ almCurrency: e.target.value });
          }}
        >
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.label}
            </option>
          ))}
        </select>
      </div>
      <div className="alm-result">
        <span className="alm-amount">{fmt(out, rev ? 'CNY' : code)}</span>
        <span className="alm-sub">{rate ? `¥1 = ${rate.toFixed(4)} ${code}` : 'loading rates…'}</span>
      </div>
      <div className="alm-note">
        {rates ? `Rates updated ${new Date(rates.ts).toLocaleString()}.` : 'Rates unavailable offline.'} Agents add their own spread and fees.
      </div>
    </Card>
  );
};

/* ── 3. Sizes ──────────────────────────────────────────── */
const SizeCard = () => {
  const [kind, setKind] = useState<'shoes' | 'clothes'>('shoes');
  const [pick, setPick] = useState('');
  return (
    <Card
      title="Size guide"
      right={
        <div className="alm-seg">
          <button className={kind === 'shoes' ? 'active' : ''} onClick={() => setKind('shoes')}>
            Shoes
          </button>
          <button className={kind === 'clothes' ? 'active' : ''} onClick={() => setKind('clothes')}>
            Clothes
          </button>
        </div>
      }
    >
      <div className="alm-scroll">
        {kind === 'shoes' ? (
          <table className="alm-table">
            <thead>
              <tr>
                <th>EU</th>
                <th>US M</th>
                <th>US W</th>
                <th>UK</th>
                <th>cm</th>
              </tr>
            </thead>
            <tbody>
              {SHOE_ROWS.map((r) => (
                <tr key={r.eu} className={pick === r.eu ? 'hl' : ''} onClick={() => setPick(r.eu === pick ? '' : r.eu)} style={{ cursor: 'pointer' }}>
                  <td>{r.eu}</td>
                  <td>{r.usM}</td>
                  <td>{r.usW}</td>
                  <td>{r.uk}</td>
                  <td>{r.cm}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="alm-table">
            <thead>
              <tr>
                <th>CN tag</th>
                <th>≈ Western</th>
                <th>EU</th>
                <th>Chest cm</th>
              </tr>
            </thead>
            <tbody>
              {CLOTHES_ROWS.map((r) => (
                <tr key={r.cn} className={pick === r.cn ? 'hl' : ''} onClick={() => setPick(r.cn === pick ? '' : r.cn)} style={{ cursor: 'pointer' }}>
                  <td>{r.cn}</td>
                  <td>{r.west}</td>
                  <td>{r.eu}</td>
                  <td>{r.chest}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="alm-note">
        {kind === 'shoes'
          ? 'Chinese shoe sizes are usually EU sizes or foot length in mm (255 = 25.5 cm).'
          : 'Chinese tags run about one size smaller than Western ones. Measure a garment you own and compare with the seller’s chart.'}
      </div>
    </Card>
  );
};

/* ── 4. Parcel tracking ────────────────────────────────── */
const TrackCard = () => {
  const [num, setNum] = useState('');
  const ok = num.trim().length >= 6;
  const urls = trackingUrls(num);
  return (
    <Card title="Track a parcel">
      <div className="alm-field-row">
        <input
          className="alm-input"
          placeholder="Tracking number"
          value={num}
          onChange={(e) => setNum(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ok && openTab(urls.track17)}
        />
        <button className="alm-btn primary" disabled={!ok} onClick={() => openTab(urls.track17)}>
          17TRACK <Arrow />
        </button>
      </div>
      <div className="alm-row-btns" style={{ marginTop: 8 }}>
        <button className="alm-btn sm" disabled={!ok} onClick={() => openTab(urls.parcels)}>
          Parcels app
        </button>
      </div>
    </Card>
  );
};

const ToolsTab = ({ settings }: Props) => {
  const { show, node } = useToast();
  return (
    <>
      <LinkConverter settings={settings} toast={show} />
      <CurrencyCard />
      <SizeCard />
      <TrackCard />
      {node}
    </>
  );
};

export default ToolsTab;
