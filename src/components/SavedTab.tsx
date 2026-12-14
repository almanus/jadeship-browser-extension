import { CnLink } from 'cn-links';
import React, { useCallback, useEffect, useState } from 'react';

import { agentLabel } from '../lib/agents';
import type { QcSite } from '../lib/qcSites';
import { QC_SITE_KEY, qcSiteLabel, qcUrl } from '../lib/qcSites';
import { kvGet, kvOnChange } from '../lib/tools/kv';
import { parseXianyu, xianyuAgentLink, xianyuUrl } from '../lib/xianyu';
import { getWishlist, isWished, removeWish, toggleWish, type WishItem } from '../lib/tools/wishlist';
import type { Settings } from '../models';
import { Arrow, copyText, openTab, useToast } from './ui';

const RAW: Record<string, (id: string) => string> = {
  taobao: (id) => `https://item.taobao.com/item.htm?id=${id}`,
  tmall: (id) => `https://detail.tmall.com/item.htm?id=${id}`,
  '1688': (id) => `https://detail.1688.com/offer/${id}.html`,
  weidian: (id) => `https://weidian.com/item.html?itemID=${id}`,
  xianyu: (id) => xianyuUrl(id),
};

/** Paste any product or agent link to save it without opening the page. */
const AddByLink = ({ onAdded }: { onAdded: (msg: string) => void }) => {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const add = async () => {
    const xy = parseXianyu(v.trim());
    const r = CnLink.safeInstantiate(v.trim());
    const d = xy ? { marketplace: 'xianyu', id: xy } : r.success ? (r.data as any) : null;
    if (!d || !RAW[String(d.marketplace)]) {
      setErr('Paste a Taobao, Tmall, Weidian, 1688, Xianyu or agent product link.');
      return;
    }
    const mp = String(d.marketplace);
    const id = String(d.id);
    setV('');
    setErr('');
    if (await isWished(mp, id)) {
      onAdded('Already in your list');
      return;
    }
    await toggleWish({ marketplace: mp, id, title: `${mp} item ${id}`, url: RAW[mp](id) });
    onAdded('Saved');
  };
  return (
    <div className="alm-card">
      <div className="alm-field-row">
        <input className="alm-input" value={v} placeholder="Paste a product link to save it…" onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="alm-btn primary" onClick={add} disabled={!v.trim()}>Save</button>
      </div>
      {err && <div className="alm-note" style={{ marginTop: 6 }}>{err}</div>}
    </div>
  );
};

const SavedTab = ({ settings, onCount }: { settings: Settings; onCount: (n: number) => void }) => {
  const [items, setItems] = useState<WishItem[]>([]);
  const { show, node } = useToast();
  const [qcSite, setQcSite] = useState<QcSite>('doppel');
  useEffect(() => {
    kvGet<Record<string, QcSite>>({ [QC_SITE_KEY]: 'doppel' }).then((r) => setQcSite(r[QC_SITE_KEY]));
  }, []);

  const load = useCallback(() => {
    getWishlist().then((l) => {
      setItems(l);
      onCount(l.length);
    });
  }, [onCount]);

  useEffect(() => {
    load();
    return kvOnChange((c, a) => a === 'local' && c.almWishlist && load());
  }, [load]);

  const agentHref = (i: WishItem) => {
    if (i.marketplace === 'xianyu') return xianyuAgentLink(settings.myAgent, i.id) ?? xianyuAgentLink('superbuy', i.id)!;
    const r = CnLink.safeInstantiate(i.url);
    return r.success ? r.data.as(settings.myAgent, undefined, '27').href : i.url;
  };

  if (!items.length) {
    return (
      <>
        <div className="alm-empty">
          <span className="alm-serif">Your shortlist.</span>
          Keep items you might buy in one place, then open them on your agent ({agentLabel(settings.myAgent)}) or check QC when you are ready.
        </div>
        <div className="alm-card">
          <div className="alm-label">How to save</div>
          <div className="alm-note">
            1. Open any Taobao, Weidian, 1688, Xianyu (Goofish) or agent product page.<br />
            2. Press <b>☆ Save item</b> in the Almanus bar at the top of the page, or in the Almanus sidebar (the tab on the right edge).<br />
            3. Or paste a link below.
          </div>
        </div>
        <AddByLink onAdded={show} />
        {node}
      </>
    );
  }

  return (
    <>
      <AddByLink onAdded={show} />
      <div className="alm-row-btns" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <span className="alm-sub">
          {items.length} saved item{items.length === 1 ? '' : 's'}
        </span>
        <button
          className="alm-btn sm"
          onClick={async () => {
            await copyText(items.map(agentHref).join('\n'));
            show('All links copied');
          }}
        >
          Copy all as {agentLabel(settings.myAgent)}
        </button>
      </div>
      <div className="alm-card" style={{ paddingTop: 4, paddingBottom: 4 }}>
        {items.map((i) => (
          <div key={i.key} className="alm-item">
            <div className="alm-item-main">
              <div className="alm-item-title" title={i.title}>
                {i.title}
              </div>
              <div className="alm-item-meta">
                {i.marketplace} · {new Date(i.addedAt).toLocaleDateString()}
              </div>
            </div>
            <button className="alm-btn sm primary" onClick={() => openTab(agentHref(i))} title={i.marketplace === 'xianyu' && !xianyuAgentLink(settings.myAgent, i.id) ? 'Open on Superbuy (your agent can\'t buy from Xianyu)' : `Open on ${agentLabel(settings.myAgent)}`}>
              Buy <Arrow />
            </button>
            {i.marketplace === 'xianyu' ? (
              <button className="alm-btn sm" onClick={() => openTab(xianyuUrl(i.id))} title="Open on Goofish (Xianyu)">
                Goofish
              </button>
            ) : (
              <button className="alm-btn sm" onClick={() => openTab(qcUrl(qcSite, { marketplace: i.marketplace, id: i.id }))} title={`QC photos on ${qcSiteLabel(qcSite)}`}>
                QC
              </button>
            )}
            <button className="alm-icon-btn" style={{ width: 26, height: 26 }} onClick={() => removeWish(i.key)} title="Remove">
              ✕
            </button>
          </div>
        ))}
      </div>
      {node}
    </>
  );
};

export default SavedTab;
