# 订单簿数据不稳定 - 根本原因分析

## 核心问题

### 1. **WebSocket 连接复用导致订阅混乱** ⚠️ **最严重**

**问题描述**：
- `websocketService` 是单例，全局只有一个实例
- 当切换市场（BTC/ETH 或 15m/1h）时：
  1. 旧的 `PolymarketExchange` 被 dispose，但 WebSocket 连接可能还在
  2. 新的 `PolymarketExchange.start()` 调用 `websocketService.connect()`
  3. `websocketService.connect()` 检测到已连接，只合并回调，**不重新订阅**
  4. 结果：WebSocket 还在订阅旧的 assetId，但回调指向新的 exchange

**代码位置**：`websocket-service.ts:29-54`
```typescript
if (this.ws && this.ws.readyState === WebSocket.OPEN) {
  // 如果市场信息改变，断开并重连
  if (this.marketInfo && 
      (this.marketInfo.yesAssetId !== marketInfo.yesAssetId || 
       this.marketInfo.noAssetId !== marketInfo.noAssetId)) {
    console.log('🔄 Market changed, reconnecting WebSocket...');
    this.disconnect();
  } else {
    // 已经连接到同一个市场，合并回调而不是替换
    this.callbacks = { ...this.callbacks, ...callbacks };
    return; // ⚠️ 这里直接返回，不重新订阅！
  }
}
```

**问题**：
- 检查逻辑只检查 `yesAssetId` 和 `noAssetId` 是否变化
- 但如果 `marketInfo` 对象本身变化了（比如从 BTC 15m 切换到 ETH 15m），但检查时 `this.marketInfo` 可能还是旧的
- 导致没有断开重连，继续使用旧的订阅

### 2. **市场切换时的时序竞态条件**

**问题描述**：
- `use-exchange-connector.hooks.ts` 依赖 `[marketInfo?.slug, currentCycle?.slug]`
- 当切换市场时：
  1. `marketInfo?.slug` 变化，触发重新创建 `PolymarketExchange`
  2. 但 `marketInfo` 对象本身可能还在异步获取中
  3. 新的 `PolymarketExchange` 用旧的或部分更新的 `marketInfo` 创建
  4. WebSocket 订阅了错误的 assetId

**代码位置**：`use-exchange-connector.hooks.ts:151`
```typescript
}, [marketInfo?.slug, currentCycle?.slug, log, throttledSetAppState]);
```

**问题**：
- 依赖项只检查 `slug`，但 `marketInfo` 对象可能还在更新中
- 应该依赖 `marketInfo?.yesAssetId` 和 `marketInfo?.noAssetId`，而不是 `slug`

### 3. **WebSocket 订阅状态管理问题**

**问题描述**：
- `isSubscribed` 标志在重连时可能没有正确重置
- 当市场切换时，即使断开了连接，`isSubscribed` 可能还是 `true`
- 导致重新连接后不会重新订阅

**代码位置**：`websocket-service.ts:210-213`
```typescript
if (this.isSubscribed) {
  console.log('⚠️ Already subscribed to market, skipping duplicate subscription');
  return;
}
```

### 4. **监听器注册时机问题**

**问题描述**：
- `useOrderBook` 依赖 `[exchange, marketInfo?.slug]`
- 当 `exchange` 变化时，会注册新的监听器
- 但此时 `marketInfo` 可能还是旧的，导致监听器用旧的 assetId 过滤数据

**代码位置**：`use-order-book.hooks.ts:106`
```typescript
}, [exchange, marketInfo?.slug]);
```

**问题**：
- 应该依赖 `marketInfo?.yesAssetId` 和 `marketInfo?.noAssetId`，确保市场信息完全更新后再注册监听器

### 5. **数据过滤逻辑问题**

**问题描述**：
- `useOrderBook` 的回调中，使用 `marketInfo.yesAssetId` 和 `marketInfo.noAssetId` 来判断数据是否匹配
- 但如果 `marketInfo` 在回调执行时已经变化（市场切换），可能过滤掉正确的数据

**代码位置**：`use-order-book.hooks.ts:54-55`
```typescript
const isYesToken = data.isYesToken !== undefined ? data.isYesToken : (assetId === marketInfo.yesAssetId);
const isNoToken = data.isNoToken !== undefined ? data.isNoToken : (assetId === marketInfo.noAssetId);
```

## 解决方案

### 方案 1：强制断开重连（推荐）

**实现**：
- 当检测到市场切换时，强制断开 WebSocket 连接
- 确保每次市场切换都重新建立连接和订阅

### 方案 2：改进依赖项检查

**实现**：
- `use-exchange-connector` 依赖 `marketInfo?.yesAssetId` 和 `marketInfo?.noAssetId`，而不是 `slug`
- `useOrderBook` 也依赖 `marketInfo?.yesAssetId` 和 `marketInfo?.noAssetId`

### 方案 3：改进 WebSocket 订阅检查

**实现**：
- 在 `subscribeToMarket()` 中，检查当前订阅的 assetId 是否匹配
- 如果不匹配，先取消订阅，再重新订阅

### 方案 4：使用市场标识符

**实现**：
- 为每个市场组合（BTC 15m, ETH 15m 等）创建唯一标识符
- WebSocket 连接时检查标识符是否变化，变化则断开重连

## 推荐实施方案

**组合方案 1 + 2 + 3**：
1. 强制断开重连：市场切换时断开 WebSocket
2. 改进依赖项：使用 assetId 而不是 slug
3. 改进订阅检查：确保订阅的 assetId 匹配当前市场

