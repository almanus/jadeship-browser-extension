/**
 * Collects QC photos and videos for one item from every source Almanus can read,
 * newest first: Reddit posts that mention the item, FindQC pages you opened, UUFinds videos.
 */
import type { UufindsVideo } from '../providers/uufinds';
import type { FindqcSnapshot, Mention, QcMedia } from './types';

export function mediaFromMentions(mentions: Mention[]): QcMedia[] {
  const out: QcMedia[] = [];
  for (const m of mentions) {
    for (const x of m.media ?? []) {
      out.push({ ...x, link: m.permalink, t: m.created, source: 'reddit', label: `r/${m.subreddit}${m.title ? ` · ${m.title}` : ''}` });
    }
  }
  return out;
}

export function mediaFromFindqc(fq: FindqcSnapshot | null): QcMedia[] {
  if (!fq) return [];
  const dated = fq.qcDated?.length ? fq.qcDated : fq.qcImages.map((url) => ({ url, t: undefined, label: undefined }));
  return dated.map((d) => ({ type: 'image' as const, url: d.url, thumb: d.url, link: fq.url, t: d.t, source: 'findqc' as const, label: d.label ? `FindQC · ${d.label}` : 'FindQC' }));
}

export function mediaFromUufinds(videos: UufindsVideo[], goodsId?: string): QcMedia[] {
  const link = goodsId ? `https://www.uufinds.com/goodItemDetail/qc/${encodeURIComponent(goodsId)}` : '';
  return videos.map((v) => ({ type: 'video' as const, url: v.url, thumb: v.cover, link: link || v.url, t: v.t, source: 'uufinds' as const, label: 'UUFinds QC video' }));
}

/** Dedupe by url, newest first (undated last). */
export function sortMedia(all: QcMedia[]): QcMedia[] {
  const seen = new Set<string>();
  return all
    .filter((m) => (seen.has(m.url) ? false : (seen.add(m.url), true)))
    .sort((a, b) => (b.t ?? 0) - (a.t ?? 0));
}
