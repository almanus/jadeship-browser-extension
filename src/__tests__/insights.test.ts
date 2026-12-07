import { searchableSeller } from '../lib/insights/background';
import { detectFromUrl } from '../lib/insights/detectItem';
import { parseFindqcItem, parseFindqcSeller, pickQcImages } from '../lib/insights/findqcParse';
import { findqcUrl, itemKey } from '../lib/insights/keys';
import { fromPullpush, fromRedditSearch, mergeMentions } from '../lib/insights/reddit';

// Shape of the visible text on a FindQC item page (taken from findqc.com/detail/TB/700284994293).
const FINDQC_TEXT = `Categories
Trending
Sellers
Karma
EN · USD
Classic Small Logo T-Shirt
Raw Link
Find similar
TOPAMX
TAOBAO
4.2
VISIT SELLER
Classic Small Logo T-Shirt
$20.30
Dom. Shipping: $0.90
5-DAY RETURNS
Specifications
karma 42
PRODUCT INTELLIGENCE
This T-shirt ships from the China warehouse with an average dispatch turnaround of just 2 to 3 days...see more
t-shirt
QC stable
fast dispatch
1 Recent Returns
REAL BUYER REVIEW
4.5
(4)

Good quality everything looks spot on, sizing is true to size
View on MyCNBox
VERIFIED ASSETS
Premium QC
27 Assets
black
Size: M
Dispatch 0.9d
Transit 4d
navy blue
Size: M
Dispatch 1.1d
Transit 2d
Outfit Ideas
Explore styles and pieces to wear with this item.
Minimalist
Bottom
Theory Neoteric Jogger Pants
Footwear
Common Projects Achilles Low White
Streetwear
Bottom
Carhartt WIP Regular Cargo Pant
Footwear
Nike Air Force 1
Recently Viewed
View All
karma 165
[Green X/Gx Version] XT-6 Link1`;

describe('detectFromUrl', () => {
  it('reads doppel.fit and FindQC item urls', () => {
    expect(detectFromUrl('https://doppel.fit/item/taobao/700284994293')?.item).toEqual({ marketplace: 'taobao', id: '700284994293' });
    expect(detectFromUrl('https://findqc.com/detail/T1688/994424885205')?.item).toEqual({ marketplace: '1688', id: '994424885205' });
    expect(detectFromUrl('https://findqc.com/detail/WD/123456')?.item?.marketplace).toBe('weidian');
  });

  it('reads agent and marketplace urls through cn-links', () => {
    const sb = detectFromUrl(
      'https://www.superbuy.com/en/page/buy/?url=https%3A%2F%2Fitem.taobao.com%2Fitem.htm%3Fid%3D700284994293'
    );
    expect(sb).toMatchObject({ site: 'agent', item: { marketplace: 'taobao', id: '700284994293' } });
    expect(detectFromUrl('https://detail.1688.com/offer/994424885205.html')).toMatchObject({ site: 'marketplace' });
  });

  it('treats yupoo as a store and ignores non-item pages', () => {
    expect(detectFromUrl('https://topamx.x.yupoo.com/albums/1')).toMatchObject({ site: 'yupoo', seller: 'topamx', item: null });
    expect(detectFromUrl('https://doppel.fit/')).toBeNull();
    expect(detectFromUrl('https://findqc.com/karma')).toBeNull();
    expect(detectFromUrl('https://www.superbuy.com/en/')).toBeNull();
  });

  it('shares cache keys between taobao and tmall and builds FindQC links', () => {
    expect(itemKey({ marketplace: 'tmall', id: '1' })).toBe(itemKey({ marketplace: 'taobao', id: '1' }));
    expect(findqcUrl({ marketplace: '1688', id: '9' })).toBe('https://findqc.com/detail/T1688/9');
  });
});

describe('parseFindqcItem', () => {
  const snap = parseFindqcItem(FINDQC_TEXT, [], { mallType: 'TB', id: '700284994293', url: 'u', key: 'taobao:700284994293' });

  it('reads seller, title, price and intelligence', () => {
    expect(snap.seller).toEqual({ name: 'TOPAMX', rating: '4.2', platform: 'TAOBAO' });
    expect(snap.title).toBe('Classic Small Logo T-Shirt');
    expect(snap.price).toBe('$20.30');
    expect(snap.intelligence).toMatch(/^This T-shirt ships/);
    expect(snap.intelligence).not.toMatch(/see more/);
    expect(snap.tags).toEqual(['t-shirt', 'QC stable', 'fast dispatch', '1 Recent Returns']);
  });

  it('reads review, karma of this item only, QC stats and outfits', () => {
    expect(snap.review).toMatchObject({ rating: '4.5', count: '4' });
    expect(snap.review?.text).toMatch(/^Good quality/);
    expect(snap.karma).toBe(42); // not the 165 from "Recently viewed"
    expect(snap.premiumQcCount).toBe(27);
    expect(snap.avgDispatchDays).toBe(1);
    expect(snap.avgTransitDays).toBe(3);
    expect(snap.outfits).toEqual([
      { style: 'Minimalist', pieces: [{ slot: 'Bottom', name: 'Theory Neoteric Jogger Pants' }, { slot: 'Footwear', name: 'Common Projects Achilles Low White' }] },
      { style: 'Streetwear', pieces: [{ slot: 'Bottom', name: 'Carhartt WIP Regular Cargo Pant' }, { slot: 'Footwear', name: 'Nike Air Force 1' }] },
    ]);
  });

  it('keeps only FindQC QC images and shrinks them', () => {
    expect(
      pickQcImages([
        'https://tbqc.findqc.com/qcimage/C1/J1.jpg_960x960q50.webp',
        'https://tbqc.findqc.com/qcimage/C1/J1.jpg_960x960q50.webp',
        'https://tbcdn.findqc.com/findsqc/x.png_400x400q40.webp',
        'https://evil.example.com/qcimage/x.webp',
      ])
    ).toEqual(['https://tbqc.findqc.com/qcimage/C1/J1.jpg_400x400q50.webp']);
  });

  it('reads the seller name from a seller page title', () => {
    expect(parseFindqcSeller('Yongkang Hongzhen Apparel Store\n4.7\n', 'Yongkang Hongzhen Apparel Store - T1688 | Find QC', 'u')).toMatchObject({
      name: 'Yongkang Hongzhen Apparel Store',
      rating: '4.7',
    });
  });
});

describe('reddit mentions', () => {
  const live = fromRedditSearch({
    data: {
      children: [
        { data: { id: 'a', title: 'W2C 700284994293', selftext: '', subreddit: 'FashionReps', author: 'x', score: 12, created_utc: 200, permalink: '/r/FashionReps/comments/a/w2c/', thumbnail: 'self' } },
        { data: { id: 'bad', title: 'x', permalink: 'javascript:alert(1)' } },
      ],
    },
  });
  const archive = [
    ...fromPullpush(
      {
        data: [
          { id: 'c1', body: 'https://item.taobao.com/item.htm?id=700284994293', subreddit: 'mulebuyfinds', author: 'y', score: 3, created_utc: 300, permalink: '/r/mulebuyfinds/comments/z/x/c1/' },
          { id: 'c2', body: '[removed]', permalink: '/r/x/comments/z/x/c2/' },
          { id: 'c3', body: 'unrelated fuzzy match', permalink: '/r/x/comments/z/x/c3/', created_utc: 400 },
        ],
      },
      'comment'
    ),
    ...fromPullpush({ data: [{ id: 'a', title: 'W2C 700284994293', selftext: '', subreddit: 'FashionReps', permalink: '/r/FashionReps/comments/a/w2c/', created_utc: 200 }] }, 'post'),
  ];

  it('drops unsafe links, removed comments and fuzzy archive hits, prefers live data', () => {
    const merged = mergeMentions([live, archive], '700284994293');
    expect(merged.map((m) => m.id)).toEqual(['t1_c1', 't3_a']);
    expect(merged[1].source).toBe('reddit');
    expect(merged[1].thumbnail).toBeUndefined();
    expect(merged.every((m) => m.permalink.startsWith('https://www.reddit.com/r/'))).toBe(true);
  });

  it('matches seller names as whole words only (TOPAMX is not Topamax)', () => {
    const posts = fromRedditSearch({
      data: {
        children: [
          { data: { id: 'p1', title: 'Beginning Topamax 25mg?', selftext: '', subreddit: 'headache', permalink: '/r/headache/comments/p1/x/', created_utc: 1 } },
          { data: { id: 'p2', title: 'TOPAMX review after 5 orders', selftext: '', subreddit: 'FashionReps', permalink: '/r/FashionReps/comments/p2/x/', created_utc: 2 } },
          { data: { id: 'p3', title: 'w2c', selftext: 'seller: topamx.x.yupoo.com', subreddit: 'FashionReps', permalink: '/r/FashionReps/comments/p3/x/', created_utc: 3 } },
        ],
      },
    });
    expect(mergeMentions([posts], 'TOPAMX').map((m) => m.id)).toEqual(['t3_p3', 't3_p2']);
  });

  it('only searches seller names that Reddit users would type', () => {
    expect(searchableSeller('TOPAMX')).toBe('TOPAMX');
    expect(searchableSeller('永康宏振服饰')).toBeNull();
    expect(searchableSeller('ab')).toBeNull();
  });
});
