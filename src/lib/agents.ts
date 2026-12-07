/**
 * Agents Almanus offers. Kept to agents that BOTH doppel.fit and FindQC list (checked 2026-12-07)
 * and that cn-links can build item links for. Smaller / unknown agents are left out on purpose.
 *
 * Listed on both sites but not linkable yet (no verified link format): LitBuy, WheeBuy, RizzitGO,
 * GTBuy, ZentBuy, OOTDBuy, BBDBuy, PikoBuy, FansBuy.
 */
import type { Agent, AgentWithRaw } from 'cn-links';

export const TRUSTED_AGENTS = [
  'superbuy',
  'oopbuy',
  'kakobuy',
  'hipobuy',
  'lovegobuy',
  'cssbuy',
  'usfans',
  'orientdig',
  'joyagoo',
  'sugargoo',
  'loongbuy',
  'itaobuy',
  'eastmallbuy',
] as const satisfies readonly Agent[];

export type TrustedAgent = (typeof TRUSTED_AGENTS)[number];

export const AGENT_LABELS: Record<string, string> = {
  raw: 'Original link',
  superbuy: 'Superbuy',
  oopbuy: 'OopBuy',
  kakobuy: 'KakoBuy',
  hipobuy: 'Hipobuy',
  lovegobuy: 'LoveGoBuy',
  cssbuy: 'CSSBuy',
  usfans: 'USFans',
  orientdig: 'OrientDig',
  joyagoo: 'JoyaGoo',
  sugargoo: 'Sugargoo',
  loongbuy: 'LoongBuy',
  itaobuy: 'iTaoBuy',
  eastmallbuy: 'EastMallBuy',
};

export const DEFAULT_AGENT: TrustedAgent = 'superbuy';
export const DEFAULT_BAR_AGENTS: Agent[] = ['superbuy', 'oopbuy', 'kakobuy', 'hipobuy'];

export const agentLabel = (a: string) => AGENT_LABELS[a] ?? a;

export function isTrusted(a: unknown): a is TrustedAgent {
  return typeof a === 'string' && (TRUSTED_AGENTS as readonly string[]).includes(a);
}

/** Fixes stored agent settings: unknown / dropped agents are replaced, order is kept. */
export function sanitizeAgents(myAgent: unknown, inBar: unknown): { myAgent: AgentWithRaw; agentsInToolbar: Agent[] } {
  const mine: AgentWithRaw = myAgent === 'raw' || isTrusted(myAgent) ? (myAgent as AgentWithRaw) : DEFAULT_AGENT;
  const list = (Array.isArray(inBar) ? inBar : []).filter(isTrusted) as Agent[];
  const bar = Array.from(new Set(list.length ? list : DEFAULT_BAR_AGENTS));
  if (mine !== 'raw' && !bar.includes(mine as Agent)) bar.unshift(mine as Agent);
  return { myAgent: mine, agentsInToolbar: bar };
}

/** Bar order: your agent first, then the rest in the order you added them. */
export function barOrder(myAgent: AgentWithRaw, inBar: Agent[], exclude?: string): Agent[] {
  const list = inBar.filter((a) => isTrusted(a) && a !== exclude);
  return [...list.filter((a) => a === myAgent), ...list.filter((a) => a !== myAgent)];
}
