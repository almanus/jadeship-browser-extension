import { barOrder, sanitizeAgents } from '../lib/agents';
import { withKarma } from '../lib/insights/background';
import { dateFromQcPath, parseKarma, relAgo } from '../lib/insights/findqcParse';
import { mediaFromMentions, sortMedia } from '../lib/insights/media';
import { postMedia } from '../lib/insights/reddit';
import type { Mention } from '../lib/insights/types';
import { parseJadeshipHtml, salesByMonth } from '../lib/providers/jadeship';
import { qcUrl } from '../lib/qcSites';

describe('agents', () => {
  it('replaces dropped agents and always keeps your agent in the bar', () => {
    expect(sanitizeAgents('litbuy', ['litbuy', 'kakobuy'])).toEqual({ myAgent: 'superbuy', agentsInToolbar: ['superbuy', 'kakobuy'] });
    expect(sanitizeAgents('raw', [])).toEqual({ myAgent: 'raw', agentsInToolbar: ['superbuy', 'oopbuy', 'kakobuy', 'hipobuy'] });
    expect(sanitizeAgents('cssbuy', ['kakobuy']).agentsInToolbar).toEqual(['cssbuy', 'kakobuy']);
  });

  it('puts your agent first and skips the agent you are on', () => {
    expect(barOrder('kakobuy', ['superbuy', 'oopbuy', 'kakobuy'])).toEqual(['kakobuy', 'superbuy', 'oopbuy']);
    expect(barOrder('kakobuy', ['superbuy', 'kakobuy', 'wegobuy' as any], 'superbuy')).toEqual(['kakobuy']);
  });
});

describe('qc sites', () => {
  const item = { marketplace: 'weidian', id: '7782485091' };
  it('builds links for each QC site', () => {
    expect(qcUrl('doppel', item)).toBe('https://doppel.fit/item/weidian/7782485091');
    expect(qcUrl('findqc', item)).toBe('https://findqc.com/detail/WD/7782485091');
    expect(qcUrl('uufinds', item)).toBe('https://findqc.com/detail/WD/7782485091');
    expect(qcUrl('uufinds', item, '123')).toBe('https://www.uufinds.com/goodItemDetail/qc/123');
  });
});

describe('jadeship parser', () => {
  const html = `<html><head><title>Hoodie | JadeShip</title>
<meta name="description" content="Sold: 448, #1732 most popular item. Price: ¥130/$21 (price history available). Listed in 3 spreadsheets."/></head>
<body>601<!-- --> QC pics available <a href="https://www.uufinds.com/goodItemDetail/qc/1853614629269864450">x</a>
First sale: <!-- -->Feb 5, 2023<
Latest sale:<!-- --> <!-- -->Nov 25, 2026<
<script>self.__next_f.push([1,"{\\"feed\\":[{\\"price\\":120,\\"goodsOrderTime\\":\\"$D2026-10-05T00:07:08.000Z\\"},{\\"price\\":134,\\"goodsOrderTime\\":\\"$D2026-11-22T23:58:10.000Z\\"}],\\"weight\\":900}"])</script></body></html>`;

  it('reads sales, rank, price, QC count and the sales feed', () => {
    const r = parseJadeshipHtml(html, 'u');
    expect(r).toMatchObject({ totalSales: 448, rank: 1732, priceCny: 130, priceUsd: 21, spreadsheets: 3, qcCount: 601, title: 'Hoodie', weightGrams: 900 });
    expect(r.uufindsId).toBe('1853614629269864450');
    expect(r.firstSale).toBe('Feb 5, 2023');
    expect(r.sales.map((s) => s.price)).toEqual([120, 134]);
  });

  it('buckets sales by month', () => {
    const r = parseJadeshipHtml(html, 'u');
    const months = salesByMonth(r.sales, 3, Date.UTC(2026, 11, 7));
    expect(months.map((m) => m.count)).toEqual([1, 1, 0]);
  });
});

describe('FindQC karma', () => {
  const now = Date.UTC(2026, 11, 7);
  const text = `Karma Reviews
View all (4)
A
Ancient-Fall-1122
·
4d ago
posted in
FashionReps
"These XT-6 arrived with really good quality in hand. Just k
... See more"
"These XT-6 arrived with really good quality in hand. Just keep in mind this version isn't waterproof."
Content sourced from public Reddit posts.
Karma Post
View all (4)
F
r/FashionReps ·1d ago
Ancient-Fall-1122
(REVIEW) Salomon XT6 Black Coffee
18
+1 items
F
r/FashionReps ·4d ago
Ancient-Fall-1122
Salomon XT-6 Black Coffee
107
+1 items
What other items the user bought in the post
VERIFIED ASSETS`;

  it('parses relative times', () => {
    expect(relAgo('4d ago', now)).toBe(now - 4 * 86400e3);
    expect(relAgo('2 weeks ago', now)).toBe(now - 14 * 86400e3);
    expect(relAgo('1 month ago', now)).toBe(now - 30 * 86400e3);
    expect(relAgo('soon', now)).toBeUndefined();
  });

  it('reads the date from QC image paths', () => {
    expect(dateFromQcPath('https://tbqc.findqc.com/qcwk/20261126/gbs_x.jpg')).toBe(Date.UTC(2026, 10, 26));
    expect(dateFromQcPath('https://tbqc.findqc.com/qcimage/F1/K2.jpg')).toBeUndefined();
  });

  it('turns karma reviews and posts into mentions, newest first', () => {
    const m = parseKarma(text, now, ['https://findqc.com/karma-post-detail/1', 'https://findqc.com/karma-post-detail/2'], 'page');
    expect(m).toHaveLength(3);
    expect(m[0]).toMatchObject({ kind: 'post', title: '(REVIEW) Salomon XT6 Black Coffee', score: 18, subreddit: 'FashionReps', permalink: 'https://findqc.com/karma-post-detail/1' });
    const review = m.find((x) => x.kind === 'comment')!;
    expect(review.text).toContain("isn't waterproof");
    expect(review.author).toBe('Ancient-Fall-1122');
    expect(review.created).toBe(now - 4 * 86400e3);
  });

  it('merges karma with Reddit results without duplicating titles', () => {
    const reddit: Mention = { id: 't3_a', kind: 'post', title: 'Salomon XT-6 Black Coffee', text: '', subreddit: 'FashionReps', author: 'x', score: 107, created: now - 4 * 86400e3, permalink: 'r', source: 'archive' };
    const karma = parseKarma(text, now);
    const merged = withKarma({ mentions: [reddit], fetchedAt: now, errors: [] }, karma)!;
    expect(merged.mentions).toHaveLength(3);
    expect(merged.mentions[0].created).toBeGreaterThanOrEqual(merged.mentions[1].created);
    expect(withKarma(null, karma)!.mentions).toHaveLength(3);
  });
});

describe('Reddit QC media', () => {
  it('reads galleries, reddit videos and direct images', () => {
    const gallery = postMedia({
      gallery_data: { items: [{ media_id: 'b' }, { media_id: 'a' }] },
      media_metadata: {
        a: { status: 'valid', s: { u: 'https://preview.redd.it/a.jpg?w=1&amp;s=2' }, p: [{ u: 'https://preview.redd.it/a-s.jpg' }] },
        b: { status: 'valid', s: { u: 'https://preview.redd.it/b.jpg' } },
      },
    });
    expect(gallery.map((m) => m.url)).toEqual(['https://preview.redd.it/b.jpg', 'https://preview.redd.it/a.jpg?w=1&s=2']);

    const video = postMedia({ secure_media: { reddit_video: { fallback_url: 'https://v.redd.it/x/DASH_720.mp4' } }, preview: { images: [{ source: { url: 'https://preview.redd.it/p.jpg' } }] } });
    expect(video[0]).toEqual({ type: 'video', url: 'https://v.redd.it/x/DASH_720.mp4', thumb: 'https://preview.redd.it/p.jpg' });

    expect(postMedia({ url: 'https://i.redd.it/q.jpeg' })[0].type).toBe('image');
    expect(postMedia({ url: 'javascript:alert(1).png' })).toEqual([]);
  });

  it('sorts media newest first and drops duplicates', () => {
    const base = { id: '1', kind: 'post' as const, text: '', subreddit: 's', author: 'a', score: 1, permalink: 'p', source: 'reddit' as const };
    const media = mediaFromMentions([
      { ...base, created: 1, media: [{ type: 'image', url: 'https://x/1.jpg' }] },
      { ...base, id: '2', created: 5, media: [{ type: 'image', url: 'https://x/2.jpg' }, { type: 'image', url: 'https://x/1.jpg' }] },
    ]);
    expect(sortMedia(media).map((m) => m.url)).toEqual(['https://x/2.jpg', 'https://x/1.jpg']);
  });
});
