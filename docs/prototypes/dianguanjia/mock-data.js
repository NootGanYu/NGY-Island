window.DIANGUANJIA_MOCK = {
  account: {
    email: "owner@fbkjsj.cn",
    channelId: "ch_owner_default",
    serverUrl: "https://fbkjsj.cn/ngy-sync",
    internalPushEndpoint: "http://127.0.0.1:18091/internal/dianguanjia/v1",
    lastSyncLabel: "10:34:12",
  },

  normalSnapshot: {
    collapsedText: "3 店异常",
    headline: "3 家门店需要处理",
    subtitle: "美团 14 家营业中 · 淘闪购 6 家营业中 · 2 家推广告警",
    tone: "warning",
    updatedAt: Date.now() - 42_000,
    ttlSeconds: 300,
    metrics: [
      { label: "今日预计收入", value: "¥12,480", delta: "+8.4% 较昨日", tone: "success" },
      { label: "有效订单", value: "386", delta: "催单 2 · 退款 1", tone: "normal" },
      { label: "异常店铺", value: "3", delta: "会话 1 · 推广 2", tone: "danger" },
      { label: "待回复评价", value: "5", delta: "含 1 条差评", tone: "warning" },
      { label: "推广消耗", value: "¥642", delta: "ROI 4.1", tone: "normal" },
      { label: "自动任务", value: "正常", delta: "6 / 6 运行中", tone: "success" },
    ],
    rows: [
      {
        id: "shop-01",
        title: "黄焖鸡米饭（大学城店）",
        detail: "美团登录态已过期，采集与评价同步已暂停",
        value: "待重登",
        badge: "会话过期",
        tone: "danger",
        url: "https://fbkjsj.cn:18083/merchant/sessions?shop=01",
      },
      {
        id: "shop-02",
        title: "招牌拌饭（软件园店）",
        detail: "点金推广余额低于阈值，托管已自动降档",
        value: "¥48.20",
        badge: "余额不足",
        tone: "warning",
        url: "https://fbkjsj.cn:18083/merchant/cpc?shop=02",
      },
      {
        id: "shop-03",
        title: "鲜卤小厨（高新南区）",
        detail: "收到 1 条 2 星差评，建议 30 分钟内跟进",
        value: "2★",
        badge: "差评待办",
        tone: "warning",
        url: "https://fbkjsj.cn:18083/merchant/reviews?shop=03",
      },
      {
        id: "shop-04",
        title: "轻食沙拉（CBD 旗舰店）",
        detail: "今日出餐准时率 98.6%，自动出餐已托管",
        value: "¥3,210",
        badge: "营业中",
        tone: "normal",
        url: "https://fbkjsj.cn:18083/merchant/overview?shop=04",
      },
    ],
  },

  longTextSnapshot: {
    collapsedText: "12 家门店存在超长名称与异常告警等待立即处理",
    headline: "12 家连锁加盟门店在午高峰时段触发会话失效、推广余额告警与多笔异常退款（压测超长标题换行表现）",
    subtitle: "这是一个用于压测副标题截断与换行的超长文本，包含美团外卖、淘宝闪购、饿了么多个平台以及十余项自动化规则状态摘要信息",
    tone: "danger",
    updatedAt: Date.now() - 18_000,
    ttlSeconds: 300,
    metrics: [
      { label: "今日全部门店预计净收入汇总", value: "¥1,284,960.55", delta: "+18.6% 同比上周三高峰", tone: "success" },
      { label: "全部有效堂食与外卖订单量", value: "14,829", delta: "催单 27 · 异常退单 9", tone: "warning" },
      { label: "待人工介入处理的异常门店数", value: "12", delta: "会话 4 · 推广 5 · 差评 3", tone: "danger" },
    ],
    rows: [
      {
        id: "long-01",
        title: "老成都冒菜串串香（高新区科技园软件产业基地三期负一楼美食广场 A 区 18 号档口店）",
        detail: "美团与淘宝闪购双端登录凭证同时触发风控验证，自动回复、差评巡检、点金推广余额同步已全部挂起等待重新扫码认证",
        value: "需验证",
        badge: "双端风控验证",
        tone: "danger",
        url: "https://fbkjsj.cn:18083/merchant/sessions?shop=long-01",
      },
    ],
  },

  initialEvents: [
    {
      eventId: "evt_20261222_001",
      groupKey: "session:shop-01",
      level: "critical",
      category: "session",
      title: "黄焖鸡米饭（大学城店）会话已过期",
      body: "美团 Cookie 失效，采集与自动回复已暂停，请尽快在店管家后台完成重新登录。",
      occurredAt: Date.now() - 2 * 60_000,
      url: "https://fbkjsj.cn:18083/merchant/sessions?shop=01",
      read: false,
      resolved: false,
    },
    {
      eventId: "evt_20261222_002",
      groupKey: "cpc:shop-02",
      level: "warning",
      category: "cpc",
      title: "招牌拌饭（软件园店）点金余额不足",
      body: "当前账户余额 ¥48.20，低于预警线 ¥100，托管已自动切换为保守出价。",
      occurredAt: Date.now() - 9 * 60_000,
      url: "https://fbkjsj.cn:18083/merchant/cpc?shop=02",
      read: false,
      resolved: false,
    },
    {
      eventId: "evt_20261222_003",
      groupKey: "review:shop-03",
      level: "warning",
      category: "review",
      title: "鲜卤小厨（高新南区）收到 2 星差评",
      body: "待处理队列新增 1 条低分评价，建议在 30 分钟内跟进核查。",
      occurredAt: Date.now() - 19 * 60_000,
      url: "https://fbkjsj.cn:18083/merchant/reviews?shop=03",
      read: false,
      resolved: false,
    },
    {
      eventId: "evt_20261222_004",
      groupKey: "report:daily",
      level: "info",
      category: "report",
      title: "早间经营简报已生成",
      body: "昨日总营收 ¥19,840，环比增长 5.1%，无严重履约超时。",
      occurredAt: Date.now() - 95 * 60_000,
      url: "https://fbkjsj.cn:18083/reports/daily",
      read: true,
      resolved: false,
    },
  ],

  contractSample: `# 1. 下游推送通知事件（同机内网 HTTP，Nginx 封公网）
POST http://127.0.0.1:18091/internal/dianguanjia/v1/events
Authorization: Bearer <DIANGUANJIA_PUSH_TOKEN>
{
  "channel": "owner@fbkjsj.cn",
  "eventId": "evt_20261222_009",
  "groupKey": "cpc:shop-02",
  "level": "warning",
  "category": "cpc",
  "title": "招牌拌饭（软件园店）点金余额不足",
  "body": "当前账户余额 ¥48.20，低于预警线 ¥100。",
  "occurredAt": 1797953600000,
  "url": "https://fbkjsj.cn:18083/merchant/cpc?shop=02"
}

# 2. 下游更新状态快照（全量替换 + 可选 TTL）
PUT http://127.0.0.1:18091/internal/dianguanjia/v1/panel
Authorization: Bearer <DIANGUANJIA_PUSH_TOKEN>
{
  "channel": "owner@fbkjsj.cn",
  "collapsedText": "3 店异常",
  "headline": "3 家门店需要处理",
  "tone": "warning",
  "updatedAt": 1797953600000,
  "ttlSeconds": 300,
  "metrics": [ /* 最多 6 项 */ ],
  "rows":    [ /* 最多 20 项 */ ]
}

# 3. 撤销/解决告警（按 eventId 或 groupKey）
POST http://127.0.0.1:18091/internal/dianguanjia/v1/events/resolve
{ "channel": "owner@fbkjsj.cn", "groupKey": "cpc:shop-02" }

# 4. 桌面灵动岛订阅（公网 HTTPS + 复用同邮箱账号登录态）
GET https://fbkjsj.cn/ngy-sync/api/v1/dianguanjia/stream?since=<cursor>`,
};
