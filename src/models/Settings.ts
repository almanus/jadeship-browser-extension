import type { Agent, AgentWithRaw } from 'cn-links';

import type { AffiliateLinks } from '.';

export const settingNames: (keyof Settings)[] = [
  'taobaoLink',
  'weidianLink',
  's1688Link',
  'tmallLink',
  'xianyuLink',
  'agentLink',
  'thirdPartyLink',
  'logoAgent',
  'logoPlatform',
  'myAgent',
  'affiliateProgram',
  'affiliateAppend',
  'onlineFeatures',
  'onlineFeaturesQcPhotos',
  'showThumbnail',
  'showPrice',
  'showAmountSold',
  'showPos',
  'showTitle',
  'displayTitleLength',
  'displayOverwriteTitle',
  'affiliate',
  'showToolbar',
  'stickyToolbar',
  'agentsInToolbar',
  'isDefault',
  'customAffiliateRefs',
  'theme',
  'ypDark',
  'ypPrices',
  'ypSeen',
  'ypInfinite',
];

export type Settings = {
  agentLink: boolean;
  thirdPartyLink: boolean;
  affiliateProgram: boolean;
  affiliateAppend: boolean;
  logoAgent: boolean;
  logoPlatform: boolean;
  myAgent: AgentWithRaw;
  taobaoLink: boolean;
  weidianLink: boolean;
  s1688Link: boolean;
  tmallLink: boolean;
  /** Convert Xianyu / Goofish links (only to agents that can buy from Xianyu) */
  xianyuLink: boolean;
  onlineFeatures: boolean;
  onlineFeaturesQcPhotos: boolean;
  showThumbnail: boolean;
  showPrice: boolean;
  showAmountSold: boolean;
  showPos: boolean;
  showTitle: boolean;
  displayTitleLength: string;
  displayOverwriteTitle: boolean;
  affiliate?: AffiliateLinks | null;
  showToolbar: boolean;
  stickyToolbar: boolean;
  isDefault: boolean;
  agentsInToolbar: Agent[];
  customAffiliateRefs: Partial<Record<string, string>>;
  theme: 'dark' | 'light';
  /** Yupoo stores: dark mode ('auto' = at night or when the system is dark) */
  ypDark: 'auto' | 'on' | 'off';
  /** Yupoo: show album prices in your currency */
  ypPrices: boolean;
  /** Yupoo: mark albums you already opened */
  ypSeen: boolean;
  /** Yupoo: load the next page of albums while scrolling */
  ypInfinite: boolean;
};

export const defaultSettings: Settings = {
  agentLink: true,
  thirdPartyLink: true,
  affiliateProgram: true,
  affiliateAppend: false,
  logoAgent: false,
  logoPlatform: true,
  myAgent: 'superbuy',
  taobaoLink: true,
  weidianLink: true,
  s1688Link: true,
  tmallLink: true,
  xianyuLink: true,
  onlineFeatures: true,
  onlineFeaturesQcPhotos: true,
  showThumbnail: true,
  showPrice: true,
  showAmountSold: true,
  showPos: false,
  showTitle: true,
  displayTitleLength: '64',
  displayOverwriteTitle: false,
  showToolbar: true,
  stickyToolbar: true,
  isDefault: true,
  agentsInToolbar: ['superbuy', 'oopbuy', 'kakobuy', 'hipobuy'],
  customAffiliateRefs: {},
  theme: 'dark',
  ypDark: 'auto',
  ypPrices: true,
  ypSeen: true,
  ypInfinite: true,
};
