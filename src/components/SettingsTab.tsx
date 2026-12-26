import type { Agent, AgentWithRaw } from 'cn-links';
import React, { useEffect, useState } from 'react';

import { agentLabel, isTrusted, TRUSTED_AGENTS } from '../lib/agents';
import type { QcSite } from '../lib/qcSites';
import { QC_SITE_KEY, QC_SITES } from '../lib/qcSites';
import { SUPERBUY_PARTNER_CODE } from '../lib/referral';
import { kvGet, kvSet } from '../lib/tools/kv';
import type { Settings } from '../models';
import SessionTab from './SessionTab';
import { Card, Row } from './ui';
import { UpdatesCard } from './Updates';

type Props = { settings: Settings; update: (patch: Partial<Settings>) => void };

type SidebarMode = 'tab' | 'open' | 'off';
const SIDEBAR_MODES: [SidebarMode, string][] = [
  ['tab', 'Tab on the side'],
  ['open', 'Auto-open'],
  ['off', 'Off'],
];

const logo = (a: string) =>
  typeof chrome !== 'undefined' && chrome.runtime?.getURL
    ? chrome.runtime.getURL(`public/agent_logos/${a}_logo.png`)
    : '';

/** Small key/value prefs stored outside Settings (so the popup never overwrites them). */
function useKv<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    kvGet({ [key]: initial } as Record<string, T>).then((r) => setV(r[key]));
  }, [key]);
  return [
    v,
    (next: T) => {
      setV(next);
      kvSet({ [key]: next });
    },
  ];
}

const AgentChip = ({
  a,
  active,
  onClick,
  title,
}: {
  a: string;
  active: boolean;
  onClick: () => void;
  title?: string;
}) => (
  <button
    className={`alm-chip${active ? ' active' : ''}`}
    onClick={onClick}
    title={title}
  >
    {a !== 'raw' && (
      <img
        src={logo(a)}
        alt=""
        onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')}
      />
    )}
    {agentLabel(a)}
  </button>
);

const YUPOO_DARK: [Settings['ypDark'], string][] = [
  ['auto', 'Auto'],
  ['on', 'On'],
  ['off', 'Off'],
];

const SettingsTab = ({ settings, update }: Props) => {
  const [refsOpen, setRefsOpen] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(false);
  const [sidebarMode, setSidebarMode] = useKv<SidebarMode>(
    'almSidebarMode',
    'tab'
  );
  const [qcSite, setQcSite] = useKv<QcSite>(QC_SITE_KEY, 'doppel');
  const [devMode, setDevMode] = useKv<boolean>('almDevMode', false);

  const allLinksOn =
    settings.taobaoLink &&
    settings.weidianLink &&
    settings.s1688Link &&
    settings.tmallLink &&
    settings.xianyuLink !== false &&
    settings.agentLink &&
    settings.thirdPartyLink;
  const inBar = settings.agentsInToolbar.filter(isTrusted) as Agent[];

  const pickAgent = (agent: AgentWithRaw) => {
    const bar =
      agent === 'raw' || inBar.includes(agent as Agent)
        ? inBar
        : [agent as Agent, ...inBar];
    update({ myAgent: agent, agentsInToolbar: bar });
  };

  const toggleBar = (a: Agent) => {
    if (a === settings.myAgent) return; // your own agent always stays in the bar
    update({
      agentsInToolbar: inBar.includes(a)
        ? inBar.filter((x) => x !== a)
        : [...inBar, a],
    });
  };

  return (
    <>
      <Card title="My agent">
        <div className="alm-chips">
          {TRUSTED_AGENTS.map((a) => (
            <AgentChip
              key={a}
              a={a}
              active={settings.myAgent === a}
              onClick={() => pickAgent(a)}
            />
          ))}
          <AgentChip
            a="raw"
            active={settings.myAgent === 'raw'}
            onClick={() => pickAgent('raw')}
            title="Keep Taobao/Weidian/1688 links as they are"
          />
        </div>
        <div className="alm-note">
          Links on Reddit, Yupoo and shopping sites open with{' '}
          <b>{agentLabel(settings.myAgent)}</b>. Open pages update right away;
          links already converted on Reddit update after a refresh. Only agents
          listed on both doppel.fit and FindQC are offered. For Xianyu
          (second-hand) items, Superbuy and CSSBuy open the item directly.
        </div>
      </Card>

      <Card
        title="Agents in the bar"
        right={
          <span className="alm-sub">
            {inBar.length} of {TRUSTED_AGENTS.length}
          </span>
        }
      >
        <div className="alm-chips">
          {TRUSTED_AGENTS.map((a) => (
            <AgentChip
              key={a}
              a={a}
              active={inBar.includes(a)}
              onClick={() => toggleBar(a)}
              title={
                a === settings.myAgent
                  ? 'Your agent, always shown first'
                  : inBar.includes(a)
                  ? 'Click to remove'
                  : 'Click to add'
              }
            />
          ))}
        </div>
        <div className="alm-row-btns" style={{ marginTop: 8 }}>
          <button
            className="alm-btn sm"
            onClick={() => update({ agentsInToolbar: [...TRUSTED_AGENTS] })}
          >
            Add all
          </button>
          <button
            className="alm-btn sm"
            onClick={() =>
              update({
                agentsInToolbar:
                  settings.myAgent === 'raw' ? [] : [settings.myAgent as Agent],
              })
            }
          >
            Only mine
          </button>
        </div>
      </Card>

      <Card title="QC photos open on">
        <div className="alm-chips">
          {QC_SITES.map((s) => (
            <button
              key={s.id}
              className={`alm-chip${qcSite === s.id ? ' active' : ''}`}
              onClick={() => setQcSite(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="alm-note">
          Used by the “QC photos” button in the bar and the sidebar.
        </div>
      </Card>

      <Card title="Item sidebar">
        <div className="alm-chips">
          {SIDEBAR_MODES.map(([m, label]) => (
            <button
              key={m}
              className={`alm-chip${sidebarMode === m ? ' active' : ''}`}
              onClick={() => setSidebarMode(m)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="alm-note">
          Reddit mentions, QC videos and QC photos for the item you are looking
          at.
        </div>
      </Card>

      <Card title="Almanus bar">
        <Row
          title="Show bar on product pages"
          checked={settings.showToolbar}
          onChange={() => update({ showToolbar: !settings.showToolbar })}
        />
        <Row
          title="Keep it pinned while scrolling"
          checked={settings.stickyToolbar}
          onChange={() => update({ stickyToolbar: !settings.stickyToolbar })}
        />
      </Card>

      <Card title="Yupoo">
        <div className="alm-label">Dark mode</div>
        <div className="alm-chips">
          {YUPOO_DARK.map(([m, label]) => (
            <button
              key={m}
              className={`alm-chip${(settings.ypDark ?? 'auto') === m ? ' active' : ''}`}
              onClick={() => update({ ypDark: m })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="alm-note">
          Auto turns it on at night (8pm to 7am) or when your computer is in
          dark mode. Press D on any Yupoo store to switch.
        </div>
        <Row
          title="Prices in my currency"
          sub="Reads prices like 109$, ¥268 or P280 from album titles"
          checked={settings.ypPrices !== false}
          onChange={() => update({ ypPrices: settings.ypPrices === false })}
        />
        <Row
          title="Mark albums I've opened"
          sub="Seen albums fade out; the eye button hides them"
          checked={settings.ypSeen !== false}
          onChange={() => update({ ypSeen: settings.ypSeen === false })}
        />
        <Row
          title="Load more albums as I scroll"
          sub="No more clicking through pages"
          checked={settings.ypInfinite !== false}
          onChange={() => update({ ypInfinite: settings.ypInfinite === false })}
        />
      </Card>

      <Card title="Link conversion">
        <Row
          title="Convert all links"
          checked={allLinksOn}
          onChange={() => {
            const v = !allLinksOn;
            update({
              taobaoLink: v,
              weidianLink: v,
              s1688Link: v,
              tmallLink: v,
              xianyuLink: v,
              agentLink: v,
              thirdPartyLink: v,
            });
          }}
        />
        <Row
          title="Taobao"
          checked={settings.taobaoLink}
          onChange={() => update({ taobaoLink: !settings.taobaoLink })}
        />
        <Row
          title="Weidian"
          checked={settings.weidianLink}
          onChange={() => update({ weidianLink: !settings.weidianLink })}
        />
        <Row
          title="1688"
          checked={settings.s1688Link}
          onChange={() => update({ s1688Link: !settings.s1688Link })}
        />
        <Row
          title="Tmall"
          checked={settings.tmallLink}
          onChange={() => update({ tmallLink: !settings.tmallLink })}
        />
        <Row
          title="Xianyu (Goofish)"
          sub="Second-hand. Converted only for agents that can buy it: Superbuy, CSSBuy (KakoBuy, LoongBuy via order form)"
          checked={settings.xianyuLink !== false}
          onChange={() => update({ xianyuLink: settings.xianyuLink === false })}
        />
        <Row
          title="Other agents’ links"
          checked={settings.agentLink}
          onChange={() => update({ agentLink: !settings.agentLink })}
        />
        <Row
          title="Yupoo"
          checked={settings.thirdPartyLink}
          onChange={() => update({ thirdPartyLink: !settings.thirdPartyLink })}
        />
      </Card>

      <Card title="Display on converted links">
        <Row
          title="Platform logo"
          checked={settings.logoPlatform}
          onChange={() => update({ logoPlatform: !settings.logoPlatform })}
        />
        <Row
          title="Agent logo"
          checked={settings.logoAgent}
          onChange={() => update({ logoAgent: !settings.logoAgent })}
        />
        <Row
          title="Thumbnail"
          checked={settings.showThumbnail}
          onChange={() => update({ showThumbnail: !settings.showThumbnail })}
        />
        <Row
          title="Price"
          checked={settings.showPrice}
          onChange={() => update({ showPrice: !settings.showPrice })}
        />
        <Row
          title="Amount sold"
          checked={settings.showAmountSold}
          onChange={() => update({ showAmountSold: !settings.showAmountSold })}
        />
        <Row
          title="Title"
          checked={settings.showTitle}
          onChange={() => update({ showTitle: !settings.showTitle })}
        />
        <div className="alm-row static">
          <div className="alm-row-title">Title length (0 = no limit)</div>
          <input
            className="alm-input"
            style={{ width: 70, textAlign: 'center' }}
            type="number"
            min="0"
            value={parseInt(settings.displayTitleLength, 10) || 0}
            onChange={(e) => update({ displayTitleLength: e.target.value })}
          />
        </div>
      </Card>

      <Card title="Online features">
        <Row
          title="Product info & stats"
          sub="Price, sales, rank, price history"
          checked={settings.onlineFeatures}
          onChange={() => update({ onlineFeatures: !settings.onlineFeatures })}
        />
        <Row
          title="QC photos button in the bar"
          checked={settings.onlineFeaturesQcPhotos}
          onChange={() =>
            update({ onlineFeaturesQcPhotos: !settings.onlineFeaturesQcPhotos })
          }
        />
        <div className="alm-note">
          Data comes from public sources: Jadeship (sales, price history),
          UUFinds (QC counts, videos), Reddit and the PullPush archive
          (mentions, QC posts), and FindQC pages you open yourself.
        </div>
      </Card>

      <Card
        title="Referral links"
        right={
          <button className="alm-btn sm" onClick={() => setRefsOpen(!refsOpen)}>
            {refsOpen ? 'Hide' : 'Edit'}
          </button>
        }
      >
        {refsOpen ? (
          <>
            <Row
              title="Use referral links"
              sub={`New Superbuy accounts get the Almanus code (${SUPERBUY_PARTNER_CODE}), unless you already have one`}
              checked={settings.affiliateProgram}
              onChange={() =>
                update({ affiliateProgram: !settings.affiliateProgram })
              }
            />
            {TRUSTED_AGENTS.map((a) => (
              <div key={a} style={{ marginTop: 8 }}>
                <div className="alm-label">{agentLabel(a)}</div>
                <input
                  className="alm-input"
                  placeholder={
                    a === 'superbuy'
                      ? `Default: Almanus code (${SUPERBUY_PARTNER_CODE})`
                      : `${agentLabel(a)} referral link`
                  }
                  value={(settings.customAffiliateRefs ?? {})[a] ?? ''}
                  onChange={(e) =>
                    update({
                      customAffiliateRefs: {
                        ...(settings.customAffiliateRefs ?? {}),
                        [a]: e.target.value,
                      },
                    })
                  }
                />
              </div>
            ))}
          </>
        ) : (
          <div className="alm-sub">
            {settings.affiliateProgram
              ? `Signing up on Superbuy adds the Almanus referral code (${SUPERBUY_PARTNER_CODE}) if you don't have one yet. It never replaces a code you already have.`
              : 'Referral links are off.'}
          </div>
        )}
      </Card>

      <Card
        title="Superbuy login"
        right={
          <button
            className="alm-btn sm"
            onClick={() => setSessionOpen(!sessionOpen)}
          >
            {sessionOpen ? 'Hide' : 'Show'}
          </button>
        }
      >
        {sessionOpen ? (
          <SessionTab />
        ) : (
          <div className="alm-sub">
            Keeps you logged in to Superbuy through restarts and idle days.
          </div>
        )}
      </Card>

      <UpdatesCard />

      <Card title="Developer">
        <Row
          title="Dev mode"
          sub="Adds a Dev tab to test every data source"
          checked={devMode}
          onChange={() => setDevMode(!devMode)}
        />
      </Card>
    </>
  );
};

export default SettingsTab;
