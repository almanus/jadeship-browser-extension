// Chat / DM interface vocabulary for Taobao (message.taobao.com, Wangwang) and
// Xianyu (goofish.com/im). The message-list chrome, composer, read receipts and
// conversation-list timestamps — none of which appear on browse pages, so none
// of it was in the earlier dictionaries.

(() => {
  const entries = {
    // ── Conversation list ─────────────────────────────────────────
    '聊天列表': 'Chats',
    '消息列表': 'Messages',
    '搜索最近联系人': 'Search recent contacts',
    '最近联系人': 'Recent contacts',
    '联系人': 'Contacts',
    '全部消息': 'All messages',
    '未读消息': 'Unread',
    '系统消息': 'System messages',
    '官方通知': 'Official notices',
    '交易物流': 'Orders & shipping',
    '互动消息': 'Interactions',
    '我的客服': 'My support',
    '尚未选择任何联系人': 'No conversation selected',
    '快点左侧列表聊起来吧~': 'Pick a chat from the list to get started',
    '暂无消息': 'No messages',
    '暂无聊天记录': 'No chat history',
    '加载更多': 'Load more',
    '查看更多消息': 'View earlier messages',
    '以上是历史消息': 'End of earlier messages',

    // ── Composer ──────────────────────────────────────────────────
    '发送': 'Send',
    '发 送': 'Send',
    '请输入消息': 'Type a message',
    '请输入消息，按Enter键发送或点击发送按钮发送': 'Type a message — press Enter or click Send',
    '请输入消息，按Enter键 或 点击发送按钮发送': 'Type a message — press Enter or click Send',
    '按Enter键发送': 'Press Enter to send',
    '常用语': 'Quick replies',
    '表情': 'Emoji',
    '图片': 'Image',
    '发送图片': 'Send image',
    '截图': 'Screenshot',
    '文件': 'File',
    '语音': 'Voice',
    '位置': 'Location',
    '视频通话': 'Video call',
    '发送宝贝链接': 'Send item link',
    '宝贝链接': 'Item link',
    '正在咨询的宝贝': 'Item being discussed',
    '咨询的宝贝': 'Item discussed',
    '进入店铺': 'Enter shop',
    '闲鱼号': 'Xianyu ID',
    '订单': 'Orders',

    // ── Message states ────────────────────────────────────────────
    '已读': 'Read',
    '未读': 'Unread',
    '已发送': 'Sent',
    '发送中': 'Sending',
    '发送失败': 'Failed to send',
    '重新发送': 'Resend',
    '对方正在输入': 'Typing…',
    '正在输入': 'Typing…',
    '正在输入...': 'Typing…',
    '消息已撤回': 'Message recalled',
    '你撤回了一条消息': 'You recalled a message',
    '对方撤回了一条消息': 'They recalled a message',
    '撤回': 'Recall',
    '复制': 'Copy',
    '转发': 'Forward',
    '引用': 'Quote',
    '举报': 'Report',
    '拉黑': 'Block',
    '删除会话': 'Delete conversation',
    '置顶': 'Pin',
    '取消置顶': 'Unpin',
    '标记未读': 'Mark unread',
    '免打扰': 'Mute',

    // ── Timestamps ────────────────────────────────────────────────
    '刚刚': 'Just now',
    '昨天': 'Yesterday',
    '前天': '2 days ago',
    '星期一': 'Monday', '星期二': 'Tuesday', '星期三': 'Wednesday',
    '星期四': 'Thursday', '星期五': 'Friday', '星期六': 'Saturday', '星期日': 'Sunday',
    '周一': 'Mon', '周二': 'Tue', '周三': 'Wed', '周四': 'Thu',
    '周五': 'Fri', '周六': 'Sat', '周日': 'Sun',

    // ── Common seller / system phrases ────────────────────────────
    '欢迎您光临本店': 'Welcome to our shop',
    '欢迎光临': 'Welcome',
    '在的': "I'm here",
    '亲，在的': "Hi, I'm here",
    '有什么可以帮您': 'How can I help?',
    '请问有什么可以帮您的': 'How can I help you?',
    '稍等': 'One moment',
    '稍等一下': 'One moment',
    '好的': 'OK',
    '收到': 'Got it',
    '您购买的虚拟商品已发货': 'Your digital item has been delivered',
    '该商品已下架': 'This item has been delisted',
    '订单已发货': 'Order shipped',
    '订单已完成': 'Order complete',
    '交易关闭': 'Transaction closed',

    // ── Xianyu chat extras ────────────────────────────────────────
    '我想要': 'I want this',
    '我要买': 'I want to buy',
    '还在吗': 'Still available?',
    '包邮吗': 'Free shipping?',
    '可以便宜点吗': 'Can you lower the price?',
    '发我看看': 'Send me a photo',
    '芝麻信用': 'Zhima Credit',
    '辽阳': 'Liaoyang', '沈阳': 'Shenyang', '大连': 'Dalian',
    '哈尔滨': 'Harbin', '长春': 'Changchun', '合肥': 'Hefei',
    '南昌': 'Nanchang', '昆明': 'Kunming', '南宁': 'Nanning',
    '太原': 'Taiyuan', '兰州': 'Lanzhou', '贵阳': 'Guiyang',
  };

  const D = window.__TB_DICT;
  for (const [k, v] of Object.entries(entries)) if (!D.has(k)) D.set(k, v);

  window.__TB_PATTERNS.push(
    // "含运费0.00元" on the Xianyu item header
    { re: /^含运费\s*([\d.]+)\s*元$/, fn: m => (parseFloat(m[1]) === 0 ? 'Shipping included' : `incl. ¥${m[1]} shipping`) },
    { re: /^运费\s*([\d.]+)\s*元$/, fn: m => `¥${m[1]} shipping` },
    // conversation-list relative timestamps
    { re: /^(\d+)\s*分钟前$/, fn: m => `${m[1]} min ago` },
    { re: /^(\d+)\s*小时前$/, fn: m => `${m[1]}h ago` },
    { re: /^(\d+)\s*天前$/, fn: m => `${m[1]}d ago` },
    { re: /^(\d+)\s*秒前$/, fn: m => `${m[1]}s ago` },
    // "💰100闲鱼币待领"
    { re: /^(.*?)(\d+)闲鱼币待领$/, fn: m => `${m[1]}${m[2]} Xianyu coins to claim` },
    { re: /^(\d+)闲鱼币$/, fn: m => `${m[1]} Xianyu coins` },
    // composer character counter is already language-neutral (0 / 500)
    { re: /^共(\d+)条消息$/, fn: m => `${m[1]} messages` },
  );
})();
