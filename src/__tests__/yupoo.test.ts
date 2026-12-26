import manifest from '../../manifest.json';
import {
  albumIdFrom,
  cleanAlbumUrl,
  darkNow,
  parsePrice,
  rememberId,
  storeFrom,
} from '../lib/yupoo/parse';

describe('Yupoo prices', () => {
  it.each([
    ['#J334 109$ Jordan 3 Retro Georgetown 2021 CT8532-401 #7-#13', 109, 'USD'],
    ['#KB59 115$ Kobe 5 Protro Eagles JF1792-300', 115, 'USD'],
    ['$89 Nike Dunk Low Panda', 89, 'USD'],
    ['¥268 Stone Island hoodie', 268, 'CNY'],
    ['Essentials tee 120￥', 120, 'CNY'],
    ['Moncler jacket 680元', 680, 'CNY'],
    ['P280 Arcteryx Beta', 280, 'CNY'],
    ['💰260 Chrome Hearts', 260, 'CNY'],
    ['Lv bag 1200 rmb', 1200, 'CNY'],
    ['€95 Prada Re-Nylon', 95, 'EUR'],
  ])('reads "%s"', (title, amount, currency) => {
    expect(parsePrice(title)).toEqual({ amount, currency });
  });

  it.each([
    'Jordan 4 Retro Black Cat CU1110-010',
    'Air Force 1 07 size 36-45',
    'Yeezy 350 V2 Zebra',
    'PSG 2025 home kit',
    '',
  ])('finds no price in "%s"', (title) => {
    expect(parsePrice(title)).toBeNull();
  });
});

describe('Yupoo links', () => {
  it('cleans album links', () => {
    expect(
      cleanAlbumUrl(
        'https://martinreps.x.yupoo.com/albums/184689969?uid=1&isSubCate=false&referrercate=4681080'
      )
    ).toBe('https://martinreps.x.yupoo.com/albums/184689969');
    expect(
      cleanAlbumUrl(
        'https://lady-mia.x.yupoo.com/categories/4963463?navSource=custom'
      )
    ).toBe('https://lady-mia.x.yupoo.com/categories/4963463');
    expect(albumIdFrom('/albums/89014425?uid=1')).toBe('89014425');
    expect(albumIdFrom('/categories/2911688')).toBeNull();
    expect(storeFrom('evakicks.x.yupoo.com')).toBe('evakicks');
    expect(storeFrom('yupoo.com')).toBeNull();
  });

  it('remembers opened albums without growing forever', () => {
    expect(rememberId(['a', 'b'], 'a')).toEqual(['b', 'a']);
    expect(rememberId(['a', 'b', 'c'], 'd', 3)).toEqual(['b', 'c', 'd']);
  });
});

describe('Yupoo dark mode', () => {
  it('auto follows the system and the clock', () => {
    expect(darkNow('on', false, 12)).toBe(true);
    expect(darkNow('off', true, 23)).toBe(false);
    expect(darkNow('auto', true, 12)).toBe(true);
    expect(darkNow('auto', false, 12)).toBe(false);
    expect(darkNow('auto', false, 22)).toBe(true);
    expect(darkNow('auto', false, 6)).toBe(true);
  });

  it('runs on every Yupoo store before the page paints', () => {
    const yp = manifest.content_scripts.find((c) =>
      c.js.some((j) => j.includes('yupoo.js'))
    );
    expect(yp?.matches).toEqual(['*://*.x.yupoo.com/*']);
    expect(yp?.run_at).toBe('document_start');
  });
});
