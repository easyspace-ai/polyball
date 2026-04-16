# 追价买入策略执行示例

## 📋 场景设置

假设当前市场情况：
- **交易对**: Polymarket 上的某个预测市场
- **当前买价 (Bid)**: $0.67 (67美分)
- **当前卖价 (Ask)**: $0.68 (68美分)
- **用户设置数量**: 15 UP tokens
- **方向**: 买入 (Buy)
- **标的**: 上涨 (YES/UP)
- **距离限制**: 1.31%
- **跟踪模式**: 关闭
- **无限追价**: 关闭
- **持续时间**: 60秒

---

## 🚀 执行流程

### 第一步：用户提交订单

用户点击"追价 买入 (15 UP)"按钮后：

#### 1.1 验证订单参数

```typescript
// 系统首先验证订单
const testOrder = {
  symbol: "market-slug",
  side: OrderSide.Buy,
  type: OrderType.Limit,
  price: 0.67,  // 当前买价
  amount: 15,   // 用户设置的数量
  tokenId: "yes-asset-id"
};

// 验证规则检查：
// ✅ 订单金额 = 0.67 × 15 = $10.05 > $1.2 (最小金额) ✓
// ✅ 限价单数量 = 15 > 5 (最小size) ✓
// ✅ 价格有效 ✓
// ✅ 所有验证通过！
```

#### 1.2 计算初始订单价格

```typescript
// ChaseManager 计算价格
const market = { precision: { price: 0.01 } };
const ticker = { bid: 0.67, ask: 0.68 };

// 普通模式（非 STALK）
const pPrice = 0.01;  // 价格精度
const minTicksDistance = 1;  // 初始tick距离

// 买入价格计算
const sidePrice = ticker.bid;  // 0.67
const orderPrice = sidePrice - (pPrice * minTicksDistance);
// = 0.67 - (0.01 * 1)
// = 0.66

// 调整到价格精度
const finalPrice = adjust(0.66, 0.01) = 0.66;
```

#### 1.3 计算价格范围

```typescript
// 距离限制 = 1.31%
const limit = 1.31;
const price = 0.67;

// 最低价格
const min = adjust(price - (price * limit) / 100, 0.01);
// = adjust(0.67 - (0.67 * 1.31) / 100, 0.01)
// = adjust(0.67 - 0.008777, 0.01)
// = adjust(0.661223, 0.01)
// = 0.66

// 最高价格
const max = adjust(price + (price * limit) / 100, 0.01);
// = adjust(0.67 + 0.008777, 0.01)
// = adjust(0.678777, 0.01)
// = 0.68

// 价格范围: $0.66 - $0.68
```

#### 1.4 提交初始订单

```typescript
// 提交限价单（Post-Only模式）
const order = {
  symbol: "market-slug",
  side: OrderSide.Buy,
  type: OrderType.Limit,
  price: 0.66,      // 略低于买价
  amount: 15,
  timeInForce: OrderTimeInForce.PostOnly,
  tokenId: "yes-asset-id"
};

// 订单提交成功
// 订单ID: "order-12345"
// 状态: Open
// 价格: $0.66
// 数量: 15
```

---

### 第二步：监控市场价格变化

系统开始监听价格变化，每500ms检查一次。

#### 场景A：价格上涨（需要调整订单）

**时间**: T+5秒
**价格变化**: 
- 买价从 $0.67 → $0.68
- 卖价从 $0.68 → $0.69

```typescript
// 系统检测到价格变化
const lastOrderPrice = 0.66;  // 上次订单价格
const tickerPrice = 0.68;     // 新的买价 - tick距离
// = 0.68 - (0.01 * 1) = 0.67

// 检查是否需要调整
// 买入场景：价格上涨 → 需要调整（价格更不利）
if (tickerPrice > lastOrderPrice) {
  // tickerPrice (0.67) > lastOrderPrice (0.66) ✓
  
  // 检查是否在允许范围内
  if (tickerPrice > min && tickerPrice < max) {
    // 0.67 > 0.66 && 0.67 < 0.68 ✓
    
    // 取消旧订单
    await exchange.cancelOrders([oldOrder]);
    
    // 重新下单
    const newOrder = {
      price: 0.67,  // 新价格
      amount: 15,
      // ... 其他参数
    };
    
    await exchange.placeOrder(newOrder);
    // 新订单ID: "order-12346"
  }
}
```

**结果**: 
- ✅ 旧订单已取消
- ✅ 新订单已提交：$0.67 × 15 = $10.05

---

#### 场景B：价格下跌（不调整，价格更有利）

**时间**: T+10秒
**价格变化**:
- 买价从 $0.68 → $0.66
- 卖价从 $0.69 → $0.67

```typescript
const lastOrderPrice = 0.67;
const tickerPrice = 0.66 - 0.01 = 0.65;  // 新买价 - tick距离

// 买入场景：价格下跌 → 不调整（价格更有利）
if (tickerPrice < lastOrderPrice) {
  // 0.65 < 0.67 ✓
  // 不调整订单，保持原订单
  return;  // 订单保持在 $0.67，等待更好的成交机会
}
```

**结果**: 
- ✅ 订单保持不变：$0.67
- ✅ 如果价格继续下跌，订单可能以更好的价格成交

---

#### 场景C：价格超出范围（停止追价）

**时间**: T+15秒
**价格变化**:
- 买价从 $0.66 → $0.70（超出1.31%限制）

```typescript
const lastOrderPrice = 0.67;
const tickerPrice = 0.70 - 0.01 = 0.69;

// 检查是否在允许范围内
if (tickerPrice > max) {
  // 0.69 > 0.68 (max) ✓
  // 价格超出距离限制，停止追价
  // 保持当前订单，不再调整
  return;
}
```

**结果**: 
- ⚠️ 价格超出距离限制（1.31%）
- ✅ 订单保持在 $0.67，不再追价
- ✅ 如果价格回到范围内，会继续追价

---

### 第三步：订单成交

**时间**: T+20秒
**价格变化**:
- 买价从 $0.67 → $0.66
- 卖价从 $0.68 → $0.67

```typescript
// 订单 $0.67 与卖价 $0.67 匹配
// 订单成交！

// 系统检测到订单状态变化
const order = {
  id: "order-12346",
  status: OrderStatus.Filled,
  filled: 15,
  remaining: 0,
  price: 0.67
};

// 追价策略完成
chase.handleChaseFinished();
// - 从活跃列表移除
// - 清理定时器
// - 记录日志
```

**成交结果**:
- ✅ 成交价格: $0.67
- ✅ 成交数量: 15 UP tokens
- ✅ 总金额: $10.05
- ✅ 平均价格: $0.67

---

### 第四步：时间限制到期

**场景**: 如果订单在60秒内未成交

**时间**: T+60秒

```typescript
// 持续时间定时器触发
if (durationTimer) {
  clearTimeout(durationTimer);
  
  // 取消未成交订单
  await exchange.cancelOrders([pendingOrder]);
  
  // 结束追价策略
  chase.handleChaseFinished();
}
```

**结果**:
- ⏰ 60秒时间到期
- ✅ 未成交订单已取消
- ✅ 追价策略结束

---

## 📊 完整执行时间线

```
T+0s   用户提交订单
        ├─ 验证订单参数 ✓
        ├─ 计算初始价格: $0.66
        └─ 提交订单: $0.66 × 15

T+5s   价格变化: $0.67 → $0.68
        ├─ 检测到价格上涨
        ├─ 取消旧订单 ($0.66)
        └─ 提交新订单 ($0.67)

T+10s  价格变化: $0.68 → $0.66
        └─ 价格下跌，不调整（更有利）

T+15s  价格变化: $0.66 → $0.70
        └─ 超出范围，停止追价

T+20s  价格回到: $0.70 → $0.67
        ├─ 订单 $0.67 成交
        └─ 策略完成 ✓

总耗时: 20秒
成交价格: $0.67
成交数量: 15 UP tokens
```

---

## 🔍 验证规则示例

### 示例1：订单金额过小

```typescript
// 用户设置
const size = 1;  // 数量太小
const price = 0.67;

// 验证
const orderValue = 0.67 * 1 = $0.67;
if (orderValue < 1.2) {
  // ❌ 错误: "订单金额 0.67 USD 小于最小金额 1.2 USD"
  toast.error("订单金额 0.67 USD 小于最小金额 1.2 USD");
  return;
}
```

### 示例2：限价单数量过小

```typescript
// 用户设置
const size = 3;  // 数量小于5
const price = 0.50;  // 价格足够高，总金额 > $1.2

// 验证
const orderValue = 0.50 * 3 = $1.50;  // > $1.2 ✓
if (order.type === OrderType.Limit && order.amount < 5) {
  // ❌ 错误: "限价单数量 3 小于最小数量 5"
  toast.error("限价单数量 3 小于最小数量 5");
  return;
}
```

### 示例3：拆分订单自动调整

```typescript
// TWAP策略：将100个token分成10份
const totalSize = 100;
const lotsCount = 10;
const lotSize = 100 / 10 = 10;  // 每份10个
const price = 0.10;  // 价格较低

// 验证每个lot
for (let i = 0; i < lotsCount; i++) {
  const lotValue = 0.10 * 10 = $1.00;
  
  if (lotValue < 1.2) {
    // 自动调整数量
    const adjustedAmount = Math.ceil(1.2 / 0.10) = 12;
    console.warn(`订单 ${i+1}: 金额 $1.00 小于最小金额 $1.2，已调整为 12`);
    lotSize = adjustedAmount;
  }
}

// 结果：每个lot从10调整为12
// 总数量从100调整为120
```

---

## 💡 关键特性说明

### 1. **价格跟踪逻辑**
- **买入时**: 价格下跌不调整（更有利），价格上涨才调整
- **卖出时**: 价格上涨不调整（更有利），价格下跌才调整

### 2. **距离限制**
- 订单价格必须在 `当前价格 ± 1.31%` 范围内
- 超出范围后停止追价，保持当前订单

### 3. **Post-Only模式**
- 所有订单都是限价单，不会立即成交
- 确保订单作为maker，获得更好的手续费

### 4. **自动重试机制**
- 如果订单提交失败（价格已变化），自动增加tick距离重试
- 最多重试10次

### 5. **时间限制**
- 60秒后自动取消未成交订单
- 防止订单长时间挂单

---

## 🎯 实际使用建议

1. **选择合适的距离限制**
   - 波动大的市场：使用较大的距离（1-2%）
   - 波动小的市场：使用较小的距离（0.5-1%）

2. **设置合理的持续时间**
   - 快速成交：30-60秒
   - 耐心等待：120-300秒

3. **监控订单状态**
   - 查看订单列表，了解当前订单价格
   - 如果价格快速变化，考虑手动取消

4. **使用跟踪模式**
   - 启用"跟踪模式"可以保持固定距离跟踪
   - 适合想要持续跟踪价格的情况

