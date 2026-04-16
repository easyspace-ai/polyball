# Logs 模块显示内容梳理

## 📋 日志格式说明

每条日志包含以下信息：
- **时间戳**：格式为 `hh:mm:ss.SSS A`（例如：`02:30:45.123 PM`）
- **主题标签**：用 `[标签]` 格式标识日志来源（可选）
- **消息内容**：实际的日志信息
- **日志级别**：Info（信息）、Warning（警告）、Error（错误），不同级别显示不同颜色

---

## 🔍 日志分类

### 1. **[EXCHANGE] 交易所相关日志**

#### 连接初始化
- `[EXCHANGE] Initializing Polymarket connection for market: {市场slug}`
  - **类型**：Info
  - **说明**：开始初始化 Polymarket 连接时记录
  - **示例**：`[EXCHANGE] Initializing Polymarket connection for market: BTC-15m`

#### 订单成交
- `[EXCHANGE] 买入/卖出 {数量} {交易对} @ {价格}`
  - **类型**：Info
  - **说明**：订单成交时记录
  - **示例**：`[EXCHANGE] 买入 100 BTC-15m @ 0.65`

#### 错误信息
- `[EXCHANGE] {错误信息}`
  - **类型**：Error（红色显示）
  - **说明**：交易所连接或操作错误
  - **示例**：
    - `[EXCHANGE] WebSocket connection failed`
    - `[EXCHANGE] Max reconnection attempts reached`
    - `[EXCHANGE] Failed to fetch order book`

#### 启动失败
- `[EXCHANGE] Start failed: {错误信息}`
  - **类型**：Error
  - **说明**：交易所启动失败时记录

#### 创建失败
- `[EXCHANGE] Failed to create exchange: {错误信息}`
  - **类型**：Error
  - **说明**：创建交易所实例失败时记录

#### 无市场信息
- `[EXCHANGE] No market info available`
  - **类型**：Info
  - **说明**：没有可用的市场信息时记录

#### 其他交易所日志
- `[EXCHANGE] {其他消息}`
  - **类型**：Info/Warning/Error（根据严重程度）
  - **说明**：交易所内部的其他日志消息

---

### 2. **[USER] 用户操作日志**

#### 下单操作
- `[USER] Place order - {方向} {交易对} {数量} @ {价格}`
  - **类型**：Info
  - **说明**：用户提交订单时记录
  - **示例**：
    - `[USER] Place order - BUY BTC-15m 100 @ 0.65`
    - `[USER] Place order - SELL ETH-1h 50 @ MARKET`

---

### 3. **[NEWSMAKER] 新闻相关日志**（如果实现新闻功能）

#### 新闻过滤
- `[NEWSMAKER] News ommited due to blocklist ({屏蔽词})`
  - **类型**：Info
  - **说明**：新闻因屏蔽词列表被过滤时记录

---

### 4. 应用启动日志

#### 版本信息
- `BigNews v{版本号} env:{环境}`
  - **类型**：Info
  - **说明**：应用启动时记录版本和环境信息
  - **示例**：`BigNews v1.0.0 env:production`

---

## 🎨 日志显示样式

### 颜色编码
- **Info（信息）**：默认文字颜色（`text-foreground/90`）
- **Warning（警告）**：橙色（`text-orange-500`）
- **Error（错误）**：红色（`text-red-500`）

### 显示格式
```
[时间戳] [主题标签] 消息内容
```

**示例**：
```
[02:30:45.123 PM] EXCHANGE Initializing Polymarket connection for market: BTC-15m
[02:30:46.456 PM] EXCHANGE 买入 100 BTC-15m @ 0.65
[02:30:47.789 PM] USER Place order - BUY BTC-15m 100 @ 0.65
[02:30:48.012 PM] EXCHANGE WebSocket connection failed
```

---

## 📊 日志功能特性

1. **虚拟滚动**：使用 `react-virtuoso` 实现，支持大量日志记录而不影响性能
2. **自动滚动**：新日志自动显示在顶部（日志列表是倒序的）
3. **实时更新**：日志实时追加，无需手动刷新
4. **持久化**：日志存储在内存中，页面刷新后会清空（可通过 Debug 设置导出）

---

## 🔧 日志使用位置

### 当前项目中日志记录的位置：

1. **`use-exchange-connector.hooks.ts`**
   - 交易所连接初始化
   - 订单成交事件
   - 错误事件
   - 日志事件转发

2. **`use-log-order.hooks.ts`**
   - 用户下单操作记录

3. **`PolymarketExchange` 类**（通过事件转发）
   - WebSocket 连接状态
   - 订单簿更新
   - 价格变化
   - 其他内部操作

---

## 💡 使用建议

1. **调试时**：启用 Logs 模块查看详细的系统运行日志
2. **监控时**：关注 Error 级别的日志，及时发现系统问题
3. **分析时**：通过日志时间戳分析操作序列和问题发生时间
4. **导出时**：在 Debug 设置中可以导出日志用于问题排查

---

## 📝 注意事项

- 日志存储在内存中，页面刷新后会丢失
- 大量日志可能影响性能，建议定期清理或导出
- Error 级别的日志会同时显示 Toast 通知
- 某些非关键错误（如 WebSocket 重连）可能不会显示 Toast，但会记录在日志中

