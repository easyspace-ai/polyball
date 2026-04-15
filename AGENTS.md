# Polymarket 篮球半自动交易系统 — AGENTS.md

## 项目概述

本地自用型 Polymarket 篮球赛事半自动交易工具。私钥本地签名，绝不上传服务器。支持价格区间分仓、跟踪止损、全局止盈，全参数可视化配置。

**技术栈**
- 后端：Go 1.22+，Gin，GORM + SQLite
- 前端：React 18 + Vite 5，TypeScript，Tailwind CSS
- 通信：REST API + WebSocket（实时推送）
- 签名：浏览器端本地签名（ethers.js），私钥不离开前端

---

## 项目结构

```
polymarket-trader/
├── backend/
│   ├── main.go
│   ├── config/
│   │   └── config.go            # 全局配置加载与默认值
│   ├── db/
│   │   └── db.go                # SQLite 初始化，GORM models
│   ├── models/
│   │   ├── config.go            # UserConfig 表（全局参数）
│   │   ├── market.go            # Market 表（赛事缓存）
│   │   ├── position.go          # Position 表（持仓记录）
│   │   └── trade_log.go         # TradeLog 表（操作日志）
│   ├── api/
│   │   ├── router.go
│   │   ├── wallet.go            # 钱包余额接口
│   │   ├── markets.go           # 赛事拉取与过滤
│   │   ├── orders.go            # 买入/卖出/撤单
│   │   ├── positions.go         # 持仓查询与盈亏
│   │   └── config.go            # 参数读写接口
│   ├── polymarket/
│   │   ├── client.go            # Polymarket HTTP 客户端（含限流重试）
│   │   ├── markets.go           # 赛事列表 & 盘口查询
│   │   └── orders.go            # 订单提交（接收前端签名）
│   ├── monitor/
│   │   ├── engine.go            # 监控主循环（goroutine）
│   │   ├── trailing_stop.go     # 单场跟踪止损逻辑
│   │   └── global_tp.go         # 全局止盈逻辑
│   └── ws/
│       └── hub.go               # WebSocket 广播中心
├── frontend/
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── api/
│   │   │   └── client.ts        # axios 封装，统一错误处理
│   │   ├── hooks/
│   │   │   ├── useWallet.ts     # 私钥导入，本地签名
│   │   │   ├── useWebSocket.ts  # WS 连接与消息订阅
│   │   │   └── useConfig.ts     # 全局参数读写
│   │   ├── store/
│   │   │   └── tradingStore.ts  # Zustand 全局状态
│   │   ├── components/
│   │   │   ├── layout/
│   │   │   │   └── AppShell.tsx
│   │   │   ├── wallet/
│   │   │   │   └── WalletPanel.tsx
│   │   │   ├── config/
│   │   │   │   └── ConfigPanel.tsx
│   │   │   ├── markets/
│   │   │   │   ├── MarketTable.tsx
│   │   │   │   └── MarketRow.tsx
│   │   │   ├── monitor/
│   │   │   │   └── MonitorPanel.tsx
│   │   │   └── common/
│   │   │       ├── ConfirmDialog.tsx
│   │   │       └── AlertToast.tsx
│   │   └── types/
│   │       └── index.ts
│   ├── vite.config.ts
│   └── tailwind.config.ts
├── data/
│   └── trader.db                # SQLite 数据库文件
└── .env                         # 仅后端环境变量（无私钥）
```

---

## 数据库 Schema（SQLite via GORM）

```sql
-- 全局参数（单行配置表）
CREATE TABLE user_configs (
  id                    INTEGER PRIMARY KEY DEFAULT 1,
  daily_fund_ratio      REAL    DEFAULT 0.20,   -- 当日资金池占比
  stop_loss_pct         REAL    DEFAULT 0.10,   -- 单场跟踪止损回撤比例
  global_tp_pct         REAL    DEFAULT 0.30,   -- 全局止盈比例
  max_spread_cents      REAL    DEFAULT 2.0,    -- 最大允许价差（美分）
  min_depth_multiplier  REAL    DEFAULT 3.0,    -- 盘口深度最小倍数
  refresh_interval_sec  INTEGER DEFAULT 5,      -- 数据刷新频率
  zone_a_min            REAL    DEFAULT 70,     -- 区间A下限
  zone_a_max            REAL    DEFAULT 80,     -- 区间A上限
  zone_a_ratio          REAL    DEFAULT 0.20,   -- 区间A资金占比
  zone_b_min            REAL    DEFAULT 60,
  zone_b_max            REAL    DEFAULT 70,
  zone_b_ratio          REAL    DEFAULT 0.175,
  zone_c_min            REAL    DEFAULT 50,
  zone_c_max            REAL    DEFAULT 60,
  zone_c_ratio          REAL    DEFAULT 0.125,
  updated_at            DATETIME
);

-- 持仓记录
CREATE TABLE positions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  market_id       TEXT    NOT NULL UNIQUE,
  market_name     TEXT    NOT NULL,
  outcome         TEXT    NOT NULL,         -- YES / NO
  open_price      REAL    NOT NULL,         -- 买入价
  amount_usdc     REAL    NOT NULL,         -- 投入金额
  shares          REAL    NOT NULL,         -- 份额数量
  stop_loss_pct   REAL    NOT NULL,         -- 本场止损比例（可单独配置）
  high_watermark  REAL    NOT NULL,         -- 场内最高价
  current_price   REAL,
  status          TEXT    DEFAULT 'open',   -- open / stopped / closed / manual
  order_id        TEXT,
  bought_at       DATETIME,
  closed_at       DATETIME,
  pnl_usdc        REAL    DEFAULT 0,
  created_at      DATETIME,
  updated_at      DATETIME
);

-- 操作日志
CREATE TABLE trade_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  market_id   TEXT,
  action      TEXT,    -- BUY / SELL / CANCEL / STOP_LOSS / GLOBAL_TP
  detail      TEXT,    -- JSON
  status      TEXT,    -- ok / error
  created_at  DATETIME
);

-- 赛事缓存（每日拉取存储）
CREATE TABLE markets (
  id            TEXT PRIMARY KEY,   -- Polymarket market ID
  name          TEXT,
  start_time    DATETIME,
  open_price    REAL,
  current_price REAL,
  spread        REAL,
  depth_yes     REAL,
  depth_no      REAL,
  zone          TEXT,               -- A / B / C
  fetched_at    DATETIME
);
```

---

## 后端核心接口（REST）

### 钱包 & 配置
| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/wallet/balance` | 查询 USDC 余额 |
| GET | `/api/config` | 读取全局参数 |
| PUT | `/api/config` | 更新全局参数（即时生效） |

### 赛事
| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/markets/tomorrow` | 拉取明日篮球赛事（含过滤、盘口校验） |
| GET | `/api/markets/:id/book` | 实时盘口查询 |

### 订单（前端传签名，后端广播链上）
| Method | Path | 说明 |
|--------|------|------|
| POST | `/api/orders/buy` | 单场限价买入 |
| POST | `/api/orders/buy-batch` | 批量买入 |
| POST | `/api/orders/sell` | 单场市价卖出 |
| POST | `/api/orders/sell-all` | 一键全部平仓 |
| DELETE | `/api/orders/cancel-all` | 撤销所有挂单 |

### 持仓 & 监控
| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/positions` | 持仓列表（含实时盈亏） |
| GET | `/api/positions/summary` | 总盈亏 & 全局止盈进度 |
| POST | `/api/monitor/start` | 启动风控监控引擎 |
| POST | `/api/monitor/stop` | 停止监控引擎 |

### WebSocket
```
ws://localhost:8080/ws
```
推送事件类型：
- `price_update` — 持仓实时价格
- `stop_loss_triggered` — 单场止损触发
- `global_tp_triggered` — 全局止盈触发
- `order_filled` — 订单成交确认

---

## 前端核心逻辑规范

### 私钥安全（useWallet.ts）
```typescript
// 私钥仅存储于内存（React state），绝不写入 localStorage / sessionStorage / 任何后端
// 签名流程：前端用 ethers.js 本地签名 → 只传 signedOrder 给后端
const signOrder = async (orderPayload: OrderPayload): Promise<SignedOrder> => {
  const wallet = new ethers.Wallet(privateKey);
  // EIP-712 签名
  return wallet.signTypedData(domain, types, orderPayload);
};
```

### 建议金额计算（纯前端计算，实时显示）
```typescript
// 同区间多场均分
const calcSuggestedAmount = (
  totalPool: number,      // 当日资金池
  zone: 'A' | 'B' | 'C',
  countInZone: number,    // 同区间赛事数
  config: UserConfig
): number => {
  const ratioMap = { A: config.zoneARatio, B: config.zoneBRatio, C: config.zoneCRatio };
  return (totalPool * ratioMap[zone]) / countInZone;
};
```

### 入场校验（买入前必须全部通过）
```typescript
const validateEntry = (market: Market, amount: number, config: UserConfig): ValidationResult => {
  const checks = [
    { pass: market.spread <= config.maxSpreadCents, msg: '价差超限' },
    { pass: market.depthYes >= amount * config.minDepthMultiplier, msg: '深度不足' },
    { pass: !isAlreadyBought(market.id), msg: '已持有该仓位' },
    { pass: walletBalance >= amount, msg: '余额不足' },
  ];
  return { valid: checks.every(c => c.pass), errors: checks.filter(c => !c.pass).map(c => c.msg) };
};
```

### 跟踪止损逻辑（后端 monitor/trailing_stop.go）
```go
// 每 RefreshInterval 秒执行一次
func checkTrailingStop(pos *Position, currentPrice float64, cfg *UserConfig) bool {
    if currentPrice > pos.HighWatermark {
        pos.HighWatermark = currentPrice  // 更新高水位
    }
    stopPrice := pos.HighWatermark * (1 - pos.StopLossPct)
    return currentPrice <= stopPrice      // true = 触发止损
}
```

### 全局止盈逻辑（后端 monitor/global_tp.go）
```go
// 仅计算 status='open' 的有效持仓
func checkGlobalTP(positions []Position, cfg *UserConfig) bool {
    totalCost, totalValue := 0.0, 0.0
    for _, p := range positions {
        if p.Status == "open" {
            totalCost += p.AmountUSDC
            totalValue += p.Shares * p.CurrentPrice
        }
    }
    if totalCost == 0 { return false }
    return (totalValue-totalCost)/totalCost >= cfg.GlobalTPPct
}
```

---

## UI 状态与颜色规范

| 状态 | Badge 颜色 | 说明 |
|------|-----------|------|
| 未买入 | gray | 默认 |
| 已买入 | blue | open |
| 已止损 | gray + 划线 | stopped |
| 手动卖出 | gray + 划线 | manual |
| 盘口合格 | green dot | spread & depth 通过 |
| 盘口不合格 | red dot | 任一不通过 |
| 盈利 | green text | PnL > 0 |
| 亏损 | red text | PnL < 0 |

**强制二次确认场景**：批量买入、一键全平、全局止盈触发时弹出确认弹窗

**声音提醒**：止损触发、全局止盈触发播放 beep（Web Audio API）

---

## 风控规则（不可绕过）

1. **入场**：白名单仅限 NBA / NCAA；价格区间 50–80；价差 ≤ 上限；深度 ≥ 倍数；余额充足；不重复建仓
2. **跟踪止损**：比赛开始后启动；价格 ≤ 高水位 × (1 − 止损比例) 则立即市价卖出
3. **全局止盈**：有效持仓浮盈 / 有效持仓成本 ≥ 止盈比例 → 撤单 → 全平 → 停止监控
4. **已止损场次**：从全局止盈计算中排除
5. **API 限流**：指数退避重试（1s → 2s → 4s，最多 5 次）；下单失败标红支持手动重试

---

## 异常处理规范

| 场景 | 处理方式 |
|------|---------|
| API 429 | 指数退避重试，最多 5 次，超出报错 |
| 下单失败 | 写入 trade_logs，前端标红，支持手动重试 |
| 网络断开 | WS 自动重连（指数退避），本地 SQLite 持久化状态 |
| 价格获取失败 | 保持上次价格，UI 显示数据过期警告 |
| 止损/止盈执行失败 | 写日志 + 弹窗告警，不静默失败 |

---

## 开发优先级

```
P0（核心链路，先跑通）
  1. 私钥导入 & 本地签名
  2. 钱包余额查询
  3. 明日赛事拉取 & 区间过滤
  4. 建议金额计算（前端）
  5. 单场买入 & 批量买入
  6. 持仓列表查询

P1（风控，第二阶段）
  7. 跟踪止损监控引擎
  8. 全局止盈逻辑
  9. WebSocket 实时推送
  10. 单场卖出 & 一键全平

P2（体验完善）
  11. 全参数配置面板
  12. 声音提醒 & 弹窗确认
  13. 操作日志展示
  14. 当日统计报表
```

---

## 环境变量（.env，后端读取）

```env
# Polymarket API
POLYMARKET_API_URL=https://clob.polymarket.com
POLYMARKET_GAMMA_URL=https://gamma-api.polymarket.com

# 数据库
DB_PATH=./data/trader.db

# 服务端口
PORT=6666

# 仅白名单分类
ALLOWED_SPORTS=basketball_nba,basketball_ncaa
```

> ⚠️ 私钥不写入任何配置文件，仅在浏览器内存中使用。

---

## 关键约束（AI 编码时必须遵守）

- **私钥绝不传后端**：后端只接收 `signedOrder`，不接收任何私钥或助记词字段
- **止损/止盈不可静默失败**：执行失败必须写日志并通知前端
- **参数修改即时生效**：监控引擎每轮循环从 DB 重新读取配置
- **已止损仓位隔离**：status != 'open' 的仓位不参与全局止盈计算
- **买入前必须完整校验**：跳过校验的买入操作视为 bug
- **SQLite 并发写**：使用 WAL 模式，`PRAGMA journal_mode=WAL`
- **前端状态来源**：Zustand store，WebSocket 事件驱动更新，不轮询
