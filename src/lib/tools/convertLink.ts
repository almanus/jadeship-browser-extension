import type { AgentWithRaw } from 'cn-links';
import { CnLink } from 'cn-links';

export type Converted = {
  link: CnLink;
  marketplace: string;
  id: string;
  as: (agent: AgentWithRaw) => string;
  qc: string;
};

/** Parses any marketplace / agent link into something we can re-target. */
export function parseLink(input: string): Converted | null {
  const text = input.trim();
  if (!text) return null;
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
