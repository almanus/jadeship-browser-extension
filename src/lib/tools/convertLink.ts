import type { AgentWithRaw } from 'cn-links';
import { CnLink } from 'cn-links';

import {
  findXianyuInText,
  parseXianyu,
  xianyuAgentLink,
  xianyuUrl,
} from '../xianyu';

export type Converted = {
  link?: CnLink;
  marketplace: string;
  id: string;
  /** Link for that agent; null if the agent can't buy from this marketplace (Xianyu). */
  as: (agent: AgentWithRaw) => string | null;
  qc: string | null;
};

/** Parses any marketplace / agent link (or Xianyu share text) into something we can re-target. */
export function parseLink(input: string): Converted | null {
  const text = input.trim();
  if (!text) return null;
  const xy =
    parseXianyu(text) ??
    (/\s/.test(text) || /goofish|xianyu|闲鱼/i.test(text)
      ? findXianyuInText(text)
      : null);
  if (xy) {
    return {
      marketplace: 'xianyu',
      id: xy,
      as: (agent) =>
        agent === 'raw' ? xianyuUrl(xy) : xianyuAgentLink(agent, xy),
      qc: null,
    };
  }
  const res = CnLink.safeInstantiate(text);
  if (!res.success) return null;
  const link = res.data;
  return {
    link,
    marketplace: link.marketplace,
    id: link.id,
    as: (agent) => link.as(agent, undefined, '27').href,
    qc: `https://doppel.fit/item/${link.marketplace}/${link.id}`,
  };
}

export function trackingUrls(num: string) {
  const n = encodeURIComponent(num.trim());
  return {
    track17: `https://t.17track.net/en#nums=${n}`,
    parcels: `https://parcelsapp.com/en/tracking/${n}`,
  };
}
