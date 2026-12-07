/**
 * Item stats for the toolbar's Stats popover. Each source is optional, so the popover still
 * works if one of them disappears (Jadeship, UUFinds) or was never visited (FindQC).
 */
import type { JadeshipItem } from '../providers/jadeship';
import { getJadeshipItem, salesByMonth } from '../providers/jadeship';
import type { UufindsDetail, UufindsSummary } from '../providers/uufinds';
import { getUufindsDetail, getUufindsSummary } from '../providers/uufinds';
import { getCachedMentions, getFindqc } from './store';
import type { FindqcSnapshot, ItemRef } from './types';

export type ItemStats = {
  item: ItemRef;
  jadeship: (Omit<JadeshipItem, 'sales'> & {
    months: { label: string; count: number }[];
    priceMin?: number;
    priceMax?: number;
    recorded: number;
  }) | null;
  uufinds: { summary: UufindsSummary | null; detail: UufindsDetail | null; id?: string } | null;
  findqc: Pick<FindqcSnapshot, 'url' | 'karma' | 'review' | 'premiumQcCount' | 'avgDispatchDays' | 'avgTransitDays' | 'price' | 'savedAt'> | null;
  redditMentions?: number;
  errors: string[];
};

const settle = async <T>(label: string, p: Promise<T>, errors: string[]): Promise<T | null> => {
  try {
    return await p;
  } catch (e) {
    errors.push(`${label}: ${(e as Error).message || 'failed'}`);
    return null;
  }
};

export async function getItemStats(item: ItemRef, force = false): Promise<ItemStats> {
  const errors: string[] = [];
  const [js, summary, fq, men] = await Promise.all([
    settle('Jadeship', getJadeshipItem(item, force), errors),
    settle('UUFinds', getUufindsSummary(item, force), errors),
    getFindqc(item).catch(() => null),
    getCachedMentions(item.id).catch(() => null),
  ]);
  const uufId = js?.uufindsId;
  const detail = uufId ? await settle('UUFinds detail', getUufindsDetail(uufId, force), errors) : null;

  let jadeship: ItemStats['jadeship'] = null;
  if (js) {
    const { sales, ...rest } = js;
    const prices = sales.map((s) => s.price).filter((p) => p > 0);
    jadeship = {
      ...rest,
      months: salesByMonth(sales, 12),
      priceMin: prices.length ? Math.min(...prices) : undefined,
      priceMax: prices.length ? Math.max(...prices) : undefined,
      recorded: sales.length,
    };
  }

  return {
    item,
    jadeship,
    uufinds: summary || detail ? { summary, detail, id: uufId } : null,
    findqc: fq
      ? {
          url: fq.url,
          karma: fq.karma,
          review: fq.review,
          premiumQcCount: fq.premiumQcCount,
          avgDispatchDays: fq.avgDispatchDays,
          avgTransitDays: fq.avgTransitDays,
          price: fq.price,
          savedAt: fq.savedAt,
        }
      : null,
    redditMentions: men ? men.mentions.length : undefined,
    errors,
  };
}
