/**
 * Runs on findqc.com pages you open. Reads what's already on screen and saves it locally,
 * so the Almanus sidebar can show it later on Superbuy, Taobao, doppel.fit, etc.
 * It makes no requests to FindQC itself.
 */
import { dateFromQcPath, parseFindqcItem, parseFindqcSeller, parseKarma, pickQcImages, relAgo } from './findqcParse';
import { itemKey } from './keys';
import { getFindqc, putFindqc, putFindqcSeller } from './store';
import type { FindqcSnapshot, ItemRef } from './types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(test: () => boolean, timeout: number) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (test()) return true;
    // eslint-disable-next-line no-await-in-loop
    await sleep(400);
  }
  return false;
}

const pageText = () => document.body?.innerText ?? '';
const pageImages = () => Array.from(document.images, (i) => i.currentSrc || i.src).filter(Boolean);

/** Opens FindQC's own "see more" on the product-intelligence text, once. */
function expandIntelligence() {
  const heading = Array.from(document.querySelectorAll('body *')).find(
    (el) => el.childElementCount === 0 && /^product intelligence$/i.test(el.textContent?.trim() ?? '')
  );
  if (!heading) return false;
  const candidates = Array.from(document.querySelectorAll<HTMLElement>('button, a, span, div')).filter(
    (el) => el.childElementCount === 0 && /^(\.\.\.|…)?\s*see more$/i.test(el.textContent?.trim() ?? '')
  );
  // eslint-disable-next-line no-bitwise
  const after = candidates.find((el) => heading.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (!after || after.closest('a[href]')) return false;
  after.click();
  return true;
}

const QC_IMG = /^https:\/\/[a-z0-9.-]*findqc\.com\/(qcimage|qcwk|gbs|ultraQcImage)\//i;

/** QC photos with a date: from the path when it has one, else the card's "2 weeks ago" label. */
function datedQcImages(now: number): { url: string; t?: number; label?: string }[] {
  const out: { url: string; t?: number; label?: string }[] = [];
  for (const img of Array.from(document.images)) {
    const src = img.currentSrc || img.src;
    if (!QC_IMG.test(src)) continue;
    const url = pickQcImages([src], 1)[0];
    if (!url || out.some((o) => o.url === url)) continue;
    let label: string | undefined;
    let t = dateFromQcPath(src);
    let el: HTMLElement | null = img;
    for (let n = 0; n < 7 && el; n += 1) {
      el = el.parentElement;
      const tx = el?.innerText ?? '';
      if (tx.length < 400 && /ago/.test(tx)) {
        label = tx.split('\n').map((x) => x.trim()).filter(Boolean)[0]?.slice(0, 80);
        t = t ?? relAgo(tx, now);
        break;
      }
    }
    out.push({ url, t, label });
    if (out.length >= 40) break;
  }
  return out;
}

function karmaLinks() {
  const posts = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/karma-post-detail/"]'), (a) => a.href);
  const all = document.querySelector<HTMLAnchorElement>('a[href*="/karma-posts/"]')?.href;
  return { posts, all };
}

function merge(prev: FindqcSnapshot | null, next: FindqcSnapshot): FindqcSnapshot {
  if (!prev) return next;
  const longer = <T>(a: T[], b: T[]) => (b.length >= a.length ? b : a);
  return {
    ...prev,
    ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined && v !== '')),
    intelligence:
      (next.intelligence?.length ?? 0) >= (prev.intelligence?.length ?? 0) ? next.intelligence : prev.intelligence,
    tags: longer(prev.tags, next.tags),
    qcImages: longer(prev.qcImages, next.qcImages),
    outfits: longer(prev.outfits, next.outfits),
    qcDated: longer(prev.qcDated ?? [], next.qcDated ?? []),
    karmaMentions: longer(prev.karmaMentions ?? [], next.karmaMentions ?? []),
    savedAt: Date.now(),
  } as FindqcSnapshot;
}

export async function captureFindqcItem(item: ItemRef, mallType: string): Promise<FindqcSnapshot | null> {
  const ready = await waitFor(() => /VISIT SELLER|PRODUCT INTELLIGENCE/i.test(pageText()), 20000);
  if (!ready) return null;
  if (expandIntelligence()) await sleep(800);
  const snap = parseFindqcItem(pageText(), pageImages(), {
    mallType,
    id: item.id,
    url: location.href.split('#')[0],
    key: itemKey(item),
  });
  const { posts, all } = karmaLinks();
  snap.karmaMentions = parseKarma(pageText(), snap.savedAt, posts, snap.url);
  snap.karmaUrl = all;
  snap.qcDated = datedQcImages(snap.savedAt);
  const merged = merge(await getFindqc(item), snap);
  await putFindqc(item, merged);
  return merged;
}

export async function captureFindqcSeller(): Promise<boolean> {
  const ready = await waitFor(() => /\| Find ?QC/i.test(document.title) && pageText().length > 500, 20000);
  if (!ready) return false;
  const snap = parseFindqcSeller(pageText(), document.title, location.href.split('#')[0]);
  if (!snap) return false;
  await putFindqcSeller(snap);
  return true;
}
