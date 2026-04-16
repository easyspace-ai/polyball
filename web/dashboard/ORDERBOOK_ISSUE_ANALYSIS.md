# 订单簿数据不稳定问题分析

## 问题描述
订单簿数据在刷新时不稳定，有时候能显示数据，有时候显示不出来。

## 根本原因分析

### 1. **时序竞态条件（Race Condition）**

**问题**：
- `PolymarketExchange.start()` 异步调用 `websocketService.connect()` 并注册 `onBookUpdate` 回调
- `useOrderBook` hook 异步调用 `exchange.listenOrderBook()` 注册事件监听器
- 这两个操作是独立的异步操作，存在时序问题：

```
时间线：
T1: PolymarketExchange.start() 开始
T2: websocketService.connect() 开始连接
T3: useOrderBook 注册监听器（可能此时 exchange 还没有 start）
T4: WebSocket 连接成功
T5: 订阅消息发送
T6: 收到订单簿数据，触发 onBookUpdate
T7: 发射 orderbook 事件
T8: useOrderBook 的监听器注册完成（如果 T8 > T7，数据丢失）
```

**影响**：
- 如果监听器注册在数据到达之后，会丢失初始数据
- 如果 WebSocket 连接在监听器注册之前完成，也会丢失数据

### 2. **WebSocket 重连时订阅状态丢失**

**问题**：
- `websocketService` 使用 `isSubscribed` 标志防止重复订阅
- 重连时如果标志没有正确重置，可能不会重新订阅
- 重连后 `onBookUpdate` 回调可能丢失

**代码位置**：`websocket-service.ts:210-213`
```typescript
if (this.isSubscribed) {
  console.log('⚠️ Already subscribed to market, skipping duplicate subscription');
  return;
}
```

### 3. **依赖项变化导致监听器重建**

**问题**：
- `useOrderBook` 的依赖项是 `[exchange, marketInfo?.slug]`
- 当这些值变化时，会清理旧的监听器并注册新的
- 清理和注册之间有时间窗口，可能丢失数据

**代码位置**：`use-order-book.hooks.ts:106`
```typescript
}, [exchange, marketInfo?.slug]); // 只依赖 exchange 和 marketInfo.slug
```

### 4. **事件发射和监听器注册的时序问题**

**问题**：
- `PolymarketExchange` 在 `onBookUpdate` 回调中立即发射事件
- 如果此时 `useOrderBook` 的监听器还没有注册，事件会丢失
- 没有机制确保监听器在数据到达之前注册

### 5. **WebSocket 连接状态检查不足**

**问题**：
- `listenOrderBook` 注册监听器时，不检查 WebSocket 是否已连接
- 如果 WebSocket 未连接，监听器注册了但收不到数据
- 没有在连接成功后主动获取一次数据

## 解决方案

### 方案 1：确保监听器在 WebSocket 连接之前注册（推荐）

**实现**：
1. 在 `PolymarketExchange` 构造函数或 `start()` 方法中，先注册事件监听器
2. 然后再连接 WebSocket
3. 确保监听器在数据到达之前就准备好

### 方案 2：在 WebSocket 连接成功后主动获取数据

**实现**：
1. 在 `websocketService.connect()` 成功后，主动请求一次订单簿数据
2. 或者在 `onConnected` 回调中触发一次数据获取

### 方案 3：使用数据缓存机制

**实现**：
1. 在 `PolymarketExchange` 中缓存最近的订单簿数据
2. 当新的监听器注册时，立即发送缓存的数据
3. 确保新注册的监听器能立即获得数据

### 方案 4：改进重连逻辑

**实现**：
1. 重连时重置 `isSubscribed` 标志
2. 确保重连后重新订阅
3. 确保回调函数在重连后仍然有效

### 方案 5：使用 Promise 确保时序

**实现**：
1. `listenOrderBook` 返回 Promise，确保在监听器注册完成后再继续
2. `start()` 方法等待所有监听器注册完成后再连接 WebSocket

## 推荐实施方案

**组合方案**：
1. **方案 1 + 方案 3**：确保监听器先注册，并使用数据缓存
2. **方案 4**：改进重连逻辑
3. **添加重试机制**：如果数据为空，主动重试获取

这样可以最大程度地保证数据的稳定性和可靠性。

