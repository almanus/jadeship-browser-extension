// Xianyu / Goofish (闲鱼) dictionary — harvested from the live goofish.com
// homepage and search page. Second-hand marketplace vocabulary: condition
// grades, seller-credit badges, "want" counts, price-drop history, services.
// Merges into __TB_DICT without overwriting existing Taobao entries.

(() => {
  const entries = {
    // ── Site identity / chrome ────────────────────────────────────
    '闲鱼': 'Xianyu', '闲鱼 - 闲不住？上闲鱼！': 'Xianyu — got idle stuff? Sell it here!',
    '发闲置': 'List an item', '闲置': 'Idle item', '个人闲置': 'Personal listings',
    '网页版发闲置功能又升级啦！': 'Web listing just got an upgrade!',
    '消息': 'Messages', '反馈': 'Feedback', '客服': 'Support', '回顶部': 'Back to top',
    '商品分类': 'Categories', '站点地图': 'Site map', '频道列表': 'Channels',
    'Banner横幅': 'Banner', '首页 Banner 横幅': 'Homepage banner',
    '闲鱼社区隐私政策': 'Xianyu privacy policy', '软件许可协议': 'Software licence',
    '闲鱼社区用户服务协议': 'Xianyu terms of service', '闲鱼规则': 'Xianyu rules',
    '意见征集': 'Feedback', '算法备案': 'Algorithm filing', '电子营业执照': 'Business licence',
    '© Goofish.com 版权所有': '© Goofish.com', '推动绿色发展，促进闲置流通': 'Greener living through reuse',
    '《促进绿色消费实施方案》': 'Green Consumption Plan',
    '阿里巴巴集团': 'Alibaba Group', '一淘': 'Etao', '阿里健康': 'Ali Health',
    '全球速卖通': 'AliExpress', '阿里巴巴国际站': 'Alibaba.com', '高德': 'Amap',
    '大麦': 'Damai', '阿里影业': 'Alibaba Pictures', '钉钉': 'DingTalk',
    '阿里妈妈': 'Alimama', '阿里云': 'Alibaba Cloud',

    // ── Sort & filters (search page) ──────────────────────────────
    '最近活跃': 'Recently active', '距离最近': 'Nearest', '信用排序': 'By seller credit',
    '新降价': 'Newly reduced', '新发布': 'Newly listed', '最新': 'Newest',
    '1天内': 'Past 24h', '3天内': 'Past 3 days', '7天内': 'Past week', '14天内': 'Past 2 weeks',
    '区域': 'Region', '验货宝': 'Inspection guarantee', '验号担保': 'Account escrow',
    '超赞鱼小铺': 'Top-rated shop', '严选': 'Curated', '转卖': 'Resale',

    // ── Condition grades ──────────────────────────────────────────
    '全新': 'Brand new', '几乎全新': 'Like new', '轻微使用痕迹': 'Light wear',
    '少量磕碰划痕': 'Minor scuffs & scratches', '明显使用痕迹': 'Visible wear',
    '明显穿着痕迹': 'Visible wear', '功能正常': 'Fully working', '外观良好': 'Good condition',
    '有瑕疵': 'Has flaws', '零件机': 'For parts', '未拆封': 'Sealed', '仅拆封': 'Opened, unused',
    '国行': 'China retail model', '大陆国行': 'Mainland China model', '港版': 'Hong Kong model',
    '美版': 'US model', '日版': 'Japan model', '欧版': 'EU model', '有锁': 'Carrier-locked',
    '无锁': 'Unlocked', '官换机': 'Official replacement unit', '翻新机': 'Refurbished',

    // ── Seller badges & trust ─────────────────────────────────────
    '卖家信用极好': 'Excellent seller credit', '卖家信用优秀': 'Great seller credit',
    '卖家信用良好': 'Good seller credit', '百分百好评': '100% positive',
    '回复超快': 'Replies fast', '发货极快': 'Ships fast', '芝麻信用': 'Zhima Credit',
    '实名认证': 'ID verified', '企业认证': 'Business verified', '个人卖家': 'Private seller',
    '想要': 'Want', '我想要': 'I want this', '聊一聊': 'Chat', '立即购买': 'Buy now',
    '求购': 'Wanted', '议价': 'Make an offer', '不议价': 'Firm price', '一口价': 'Fixed price',
    '支持验货': 'Inspection available', '自提': 'Local pickup', '同城': 'Same city',
    '全国包邮': 'Free nationwide shipping', '顺丰': 'SF Express', '仅支持自提': 'Pickup only',
    '已售出': 'Sold', '已下架': 'Delisted', '在售': 'For sale',

    // ── Services (技能) — Xianyu-specific ─────────────────────────
    '技能': 'Services', '卡券': 'Vouchers', '家政服务': 'Home services', '搬家': 'Moving',
    '家政保洁': 'Cleaning', '保姆': 'Nanny', '月嫂': 'Postnatal nanny',
    '跑腿代办': 'Errands', '同城服务': 'Local services', '拼单助力': 'Group-buy help',
    '代驾': 'Designated driver', '代排队': 'Queueing service', '定制设计': 'Custom design',
    '修图': 'Photo retouching', 'ppt制作': 'PPT design', '头像约稿': 'Avatar commissions',
    '文案撰写': 'Copywriting', '动画设计': 'Animation', '视频剪辑': 'Video editing',
    '硬装设计': 'Renovation design', '海报设计': 'Poster design', '服装设计': 'Fashion design',
    '建模': '3D modelling', '上门回收': 'Doorstep recycling', '黄金回收': 'Gold buyback',
    '手机回收': 'Phone buyback', '电脑回收': 'PC buyback', '废品回收': 'Scrap recycling',
    '家具回收': 'Furniture buyback', '旧衣回收': 'Clothing recycling', '技能培训': 'Lessons',
    'ppt教学': 'PPT lessons', 'office教学': 'Office lessons', '绘画教学': 'Drawing lessons',
    '烹饪教学': 'Cooking lessons', '设计教学': 'Design lessons', '声乐指导': 'Vocal coaching',
    '书法教学': 'Calligraphy lessons', '养生指导': 'Wellness coaching',
    '形象管理': 'Image consulting', '健身指导': 'Fitness coaching',
    '餐饮美食': 'Food & drink', '奶茶券': 'Bubble tea vouchers', '咖啡券': 'Coffee vouchers',
    '火锅券': 'Hotpot vouchers', '外卖券': 'Delivery vouchers', '会员账号': 'Subscriptions',
    '视频会员': 'Video subscriptions', '网盘会员': 'Cloud storage', '音乐会员': 'Music subscriptions',
    '音频会员': 'Audio subscriptions', '读书会员': 'Reading subscriptions', '话费充值': 'Phone top-up',
    '便民服务': 'Everyday services', '代金卡': 'Gift cards', '京东卡': 'JD cards',
    '健身卡': 'Gym memberships', '游泳卡': 'Pool passes', '加油卡': 'Fuel cards',
    '美容卡': 'Salon cards', '电影票': 'Cinema tickets', '网约车券': 'Ride vouchers',
    '演出门票': 'Event tickets', '景点门票': 'Attraction tickets',

    // ── Gaming trade (very Xianyu) ────────────────────────────────
    '游戏交易': 'Game trading', '账号': 'Accounts', '租号': 'Account rental', '代练': 'Boosting',
    '自抽号': 'Self-rolled accounts', '首充号': 'Starter accounts', '道具': 'Items',
    '皮肤': 'Skins', '点券': 'Game currency', '装备': 'Gear',

    // ── Housing (Xianyu has a rentals vertical) ───────────────────
    '租房': 'Rentals', '租房/房产': 'Rentals & property', '住房出租': 'Homes for rent',
    '二手房源': 'Resale homes', '新房': 'New builds', '转租': 'Sublet', '合租': 'Flatshare',
    '整租': 'Whole unit', '车位': 'Parking spaces', '仓库': 'Warehouses', '商铺': 'Retail units',

    // ── Collectibles / fandom (二次元) ────────────────────────────
    '潮玩': 'Designer toys', '二次元': 'Anime & manga', '手办模玩': 'Figures & models',
    '手办': 'Figures', '盲盒': 'Blind boxes', 'BJD娃娃': 'BJD dolls', '棉花娃娃': 'Cotton dolls',
    '吧唧': 'Badges', '明星小卡': 'Photocards', '车模': 'Model cars', '人偶公仔': 'Dolls & plushies',
    '扭蛋食玩': 'Gachapon & candy toys', '痛包': 'Ita bags', '四坑': 'Lolita/JK/Hanfu/Qi',
    '汉服': 'Hanfu', '棋牌桌游': 'Board & card games',

    // ── Misc categories seen on Goofish ───────────────────────────
    '衣橱捡漏': 'Wardrobe bargains', '时尚美衣低价淘': 'Cheap fashion finds',
    '烫门新品随手入': 'Hot new listings', '热门装备省心入': 'Popular gear',
    '省钱卡券': 'Discount vouchers', '吃喝玩乐放心购': 'Food & fun',
    '居家好物': 'Home finds', '大牌美妆': 'Brand beauty', '女装穿搭': "Women's outfits",
    '钱币收藏': 'Coin collecting', '吉他乐器': 'Guitars & instruments', '垂钓': 'Fishing',
    '机车': 'Motorbikes', '摄影摄像': 'Cameras', '农牧': 'Farming', '设备': 'Equipment',
    '花卉': 'Plants & flowers', '音像': 'Media', '个护': 'Personal care', '美妆': 'Beauty',
    '珠宝': 'Jewelry', '礼品': 'Gifts', '文玩': 'Collectibles', '家装': 'Home décor',
  };

  const D = window.__TB_DICT;
  for (const [k, v] of Object.entries(entries)) if (!D.has(k)) D.set(k, v);

  // ── Xianyu-specific patterns ────────────────────────────────────
  const cnNum = s => s.replace('万', '0k');
  window.__TB_PATTERNS.push(
    // "108人想要" → "108 want this"
    { re: /^([\d.]+万?)\s*人想要$/, fn: m => `${cnNum(m[1])} want this` },
    // condition grades: 95新 / 9成新 / 99新
    { re: /^(\d{1,2})成新$/, fn: m => `${m[1]}0% condition` },
    { re: /^(\d{2,3})新$/, fn: m => `${m[1]}% condition` },
    // price-drop history: "累计降价30.00元" / "累计降价15%"
    { re: /^累计降价\s*([\d.]+)元$/, fn: m => `¥${m[1]} off since listing` },
    { re: /^累计降价\s*([\d.]+)%$/, fn: m => `${m[1]}% off since listing` },
    { re: /^(\d+)天内降价$/, fn: m => `Price cut in last ${m[1]} day${m[1] === '1' ? '' : 's'}` },
    // freshness: "42分钟前发布" / "3小时前发布" / "2天前发布"
    { re: /^(\d+)分钟前发布$/, fn: m => `Posted ${m[1]}m ago` },
    { re: /^(\d+)小时前发布$/, fn: m => `Posted ${m[1]}h ago` },
    { re: /^(\d+)天前发布$/, fn: m => `Posted ${m[1]}d ago` },
    { re: /^刚刚发布$/, fn: () => 'Just posted' },
    // age of the item: "1年以上" / "半年内"
    { re: /^(\d+)年以上$/, fn: m => `Over ${m[1]} year${m[1] === '1' ? '' : 's'} old` },
    { re: /^(\d+)个?月内$/, fn: m => `Under ${m[1]} month${m[1] === '1' ? '' : 's'} old` },
    { re: /^半年内$/, fn: () => 'Under 6 months old' },
    // "购入价7.2折" → bought-at discount
    { re: /^购入价([\d.]+)折$/, fn: m => `${Math.round(100 - parseFloat(m[1]) * 10)}% below retail` },
    // "已降价50元" / "省200元"
    { re: /^已降价\s*([\d.]+)元$/, fn: m => `¥${m[1]} off` },
    { re: /^省\s*([\d.]+)元$/, fn: m => `Save ¥${m[1]}` },
  );
})();
