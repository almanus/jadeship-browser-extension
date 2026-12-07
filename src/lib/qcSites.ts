/** Where the "QC photos" buttons send you. */
import { normMarketplace } from './insights/keys';
import type { ItemRef } from './insights/types';

export type QcSite = 'doppel' | 'findqc' | 'uufinds';
export const QC_SITE_KEY = 'almQcSite';

export const QC_SITES: { id: QcSite; label: string }[] = [
  { id: 'doppel', label: 'doppel.fit' },
  { id: 'findqc', label: 'FindQC' },
  { id: 'uufinds', label: 'UUFinds' },
];

const FINDQC_MALL: Record<string, string> = { taobao: 'TB', '1688': 'T1688', weidian: 'WD' };

/**
 * UUFinds pages need UUFinds' own item id, which the background looks up (see providers/uufinds).
 * Until then (or if it is unknown) we fall back to FindQC.
 */
export function qcUrl(site: QcSite, item: ItemRef, uufindsId?: string | null): string {
  const mp = normMarketplace(item.marketplace);
  const id = encodeURIComponent(item.id);
  if (site === 'uufinds' && uufindsId) return `https://www.uufinds.com/goodItemDetail/qc/${encodeURIComponent(uufindsId)}`;
  if (site === 'findqc' || site === 'uufinds') return `https://findqc.com/detail/${FINDQC_MALL[mp] ?? 'TB'}/${id}`;
  return `https://doppel.fit/item/${mp}/${id}`;
}

export const qcSiteLabel = (s: QcSite) => QC_SITES.find((x) => x.id === s)?.label ?? s;
