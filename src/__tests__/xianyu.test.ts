import { getTargetHrefs } from '../lib/getTargetHrefs';
import { detectFromUrl } from '../lib/insights/detectItem';
import { parseLink } from '../lib/tools/convertLink';
import {
  findXianyuInText,
  parseXianyu,
  xianyuAgentLink,
  xianyuSupport,
} from '../lib/xianyu';
import { defaultSettings } from '../models/Settings';

const ID = '1106605433478';
const GOOFISH = `https://www.goofish.com/item?id=${ID}`;

describe('parseXianyu', () => {
  it.each([
    GOOFISH,
    `https://goofish.com/item?id=${ID}&categoryId=126862528`,
    `https://h5.m.goofish.com/item?id=${ID}`,
    `https://2.taobao.com/item.htm?id=${ID}`,
    `https://market.m.taobao.com/app/idleFish-F2e/widle-taobao-rax/page-detail?id=${ID}`,
    `https://www.superbuy.com/en/page/buy/?from=search-input&url=${encodeURIComponent(
      GOOFISH
    )}`,
    `https://www.kakobuy.com/item/details?url=${encodeURIComponent(GOOFISH)}`,
    `https://www.cssbuy.com/shop/goodsDetail?type=xianyu&id=${ID}`,
    `https://www.sugargoo.com/#/products?productLink=${encodeURIComponent(
      GOOFISH
    )}`,
    `https://www.oopbuy.com/product/xianyu/${ID}`,
  ])('reads %s', (url) => {
    expect(parseXianyu(url)).toBe(ID);
  });

  it.each([
    'https://item.taobao.com/item.htm?id=700284994293',
    `https://www.superbuy.com/en/page/buy/?url=${encodeURIComponent(
      'https://item.taobao.com/item.htm?id=700284994293'
    )}`,
    'https://www.goofish.com/search?q=xt6',
    'https://weidian.com/item.html?itemID=7782485091',
    'not a url',
  ])('ignores %s', (url) => {
    expect(parseXianyu(url)).toBeNull();
  });

  it('finds the link inside app share text', () => {
    expect(
      findXianyuInText(`【闲鱼】萨洛蒙xt6 ${GOOFISH} 点击链接直接打开`)
    ).toBe(ID);
  });
});

describe('Xianyu agent links', () => {
  it('builds links only for agents that can buy from Xianyu', () => {
    expect(xianyuAgentLink('superbuy', ID)).toBe(
      `https://www.superbuy.com/en/page/buy/?from=search-input&url=${encodeURIComponent(
        GOOFISH
      )}`
    );
    expect(xianyuAgentLink('cssbuy', ID)).toBe(
      `https://www.cssbuy.com/shop/goodsDetail?type=xianyu&id=${ID}`
    );
    expect(xianyuAgentLink('raw', ID)).toBe(GOOFISH);
    expect(xianyuAgentLink('oopbuy', ID)).toBeNull();
    expect(xianyuSupport('kakobuy')).toBe('form');
    expect(xianyuSupport('hipobuy')).toBeNull();
  });

  it('round-trips: every agent link reads back to the same item', () => {
    ['superbuy', 'cssbuy', 'kakobuy', 'loongbuy', 'sugargoo'].forEach((a) => {
      expect(parseXianyu(xianyuAgentLink(a, ID)!)).toBe(ID);
    });
  });

  it('the popup converter handles Xianyu', () => {
    const p = parseLink(GOOFISH)!;
    expect(p.marketplace).toBe('xianyu');
    expect(p.qc).toBeNull();
    expect(p.as('oopbuy')).toBeNull();
    expect(p.as('superbuy')).toContain('superbuy.com');
  });
});

describe('Xianyu pages', () => {
  it('detects the item on Goofish and on agent pages', () => {
    expect(detectFromUrl(GOOFISH)).toEqual({
      item: { marketplace: 'xianyu', id: ID },
      site: 'marketplace',
    });
    expect(detectFromUrl(xianyuAgentLink('cssbuy', ID)!)).toEqual({
      item: { marketplace: 'xianyu', id: ID },
      site: 'agent',
    });
  });

  it('scans Reddit for Goofish links unless turned off', () => {
    expect(getTargetHrefs(defaultSettings)).toContain('goofish.com/item');
    expect(
      getTargetHrefs({ ...defaultSettings, xianyuLink: false })
    ).not.toContain('goofish.com/item');
  });
});
