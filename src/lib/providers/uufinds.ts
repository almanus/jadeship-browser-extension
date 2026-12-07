/**
 * UUFinds public endpoints that answer plain GET requests (no login, no signing):
 *  - products/qcSkuAttr: QC photo counts per item (by Taobao/Weidian id)
 *  - goods/detail/v2/<id>: item details (weight, last QC date, sales)
 *  - user/qc/info/qcVideo: QC videos
 * Their QC photo album endpoint needs signed requests, so we link to UUFinds for photos.
 */
import { normMarketplace } from '../insights/keys';
import type { ItemRef } from '../insights/types';
import { cached, getJson } from './http';

const API = 'https://api.uufinds.com';

export type UufindsSummary = {
  qcPhotos?: number;
  qcAlbums?: number;
  agents: { name: string; count: number }[];
  tags: { name: string; count: number }[];
};

export type UufindsDetail = {
  id: string;
  title?: string;
  priceUsd?: number;
  weightGrams?: number;
  sales?: number;
  lastQcBy?: string;
  lastQcAt?: number;
};

export type UufindsVideo = { url: string; cover?: string; t?: number };

const CHANNEL: Record<string, string> = { taobao: 'taobao', weidian: 'weidian', '1688': '1688' };

function ok<T>(j: any): T | null {
  return j && j.success && j.result ? (j.result as T) : null;
}

export function getUufindsSummary(item: ItemRef, force = false): Promise<UufindsSummary | null> {
  const channel = CHANNEL[normMarketplace(item.marketplace)];
  if (!channel) return Promise.resolve(null);
  return cached(`uuf:sum:${channel}:${item.id}`, 6 * 3600 * 1000, async () => {
    try {
      const r = ok<any>(await getJson(`${API}/products/qcSkuAttr?spuNo=${encodeURIComponent(item.id)}&channel=${channel}&imageColor=true&imageTag=true`));
      if (!r) return null;
      return {
        qcPhotos: Number(r.qcImgQuantity) || 0,
        qcAlbums: Number(r.qcImgAlbumQuantity) || 0,
        agents: (Array.isArray(r.allBuyVOList) ? r.allBuyVOList : []).map((a: any) => ({ name: String(a.buyName ?? ''), count: Number(a.count) || 0 })),
        tags: (Array.isArray(r.imageTagList) ? r.imageTagList : []).map((t: any) => ({ name: String(t.nameEn ?? t.tagCode ?? ''), count: Number(t.count) || 0 })),
      };
    } catch {
      return null;
    }
  }, force);
}

export function getUufindsDetail(goodsId: string, force = false): Promise<UufindsDetail | null> {
  return cached(`uuf:detail:${goodsId}`, 6 * 3600 * 1000, async () => {
    try {
      const r = ok<any>(await getJson(`${API}/goods/detail/v2/${encodeURIComponent(goodsId)}`));
      if (!r) return null;
      const last = r.lastProductTime ? Date.parse(String(r.lastProductTime).replace(' ', 'T') + '+08:00') : NaN;
      return {
        id: goodsId,
        title: r.subject ? String(r.subject) : undefined,
        priceUsd: Number(r.price) || undefined,
        weightGrams: Number(r.weight) || undefined,
        sales: Number(r.saleVolume) || undefined,
        lastQcBy: r.lastProductUser ? String(r.lastProductUser) : undefined,
        lastQcAt: Number.isNaN(last) ? undefined : last,
      };
    } catch {
      return null;
    }
  }, force);
}

function pickUrl(o: any, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = o?.[k];
    if (typeof v === 'string' && /^https:\/\//.test(v)) return v;
  }
  return undefined;
}

export function getUufindsVideos(goodsId: string, force = false): Promise<UufindsVideo[]> {
  return cached(`uuf:vid:${goodsId}`, 6 * 3600 * 1000, async () => {
    try {
      const r = ok<any>(await getJson(`${API}/user/qc/info/qcVideo?id=${encodeURIComponent(goodsId)}&fileType=VIDEO&pageNo=1&pageSize=12`));
      const records = Array.isArray(r?.records) ? r.records : [];
      return records
        .map((v: any) => {
          const url = pickUrl(v, ['videoUrl', 'fileUrl', 'url', 'qcUrl', 'filePath']);
          if (!url) return null;
          const t = Date.parse(String(v.createTime ?? v.qcTime ?? v.uploadTime ?? '').replace(' ', 'T') + '+08:00');
          return { url, cover: pickUrl(v, ['coverUrl', 'cover', 'thumbnail', 'imgUrl', 'firstFrame']), t: Number.isNaN(t) ? undefined : t };
        })
        .filter(Boolean) as UufindsVideo[];
    } catch {
      return [];
    }
  }, force);
}
