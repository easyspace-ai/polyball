/**
 * 追价买入策略执行模拟
 * 
 * 这个文件演示了追价策略的完整执行过程，包括：
 * 1. 订单验证
 * 2. 价格计算
 * 3. 订单提交
 * 4. 价格变化监控
 * 5. 订单调整逻辑
 */

import { OrderSide, OrderType, OrderTimeInForce } from '@/types/trading-types';
import { validateOrder } from '@/utils/order-validation.utils';
import { adjust } from '@/utils/safe-math.utils';

// ==================== 模拟数据 ====================

interface MarketData {
  bid: number;      // 买价
  ask: number;      // 卖价
  timestamp: number;
}

interface Order {
  id: string;
  price: number;
  amount: number;
  status: 'open' | 'filled' | 'canceled';
  createdAt: number;
}

interface ChaseConfig {
  symbol: string;
  size: number;
  side: OrderSide;
  min: number;
  max: number;
  distance: number;
  duration: number;
  stalk: boolean;
}

// ==================== 模拟执行 ====================

class ChaseStrategySimulation {
  private config: ChaseConfig;
  private currentOrder: Order | null = null;
  private priceHistory: MarketData[] = [];
  private minTicksDistance = 1;
  private startTime: number;

  constructor(config: ChaseConfig) {
    this.config = config;
    this.startTime = Date.now();
  }

  // 步骤1: 验证订单
  validateInitialOrder(price: number): { valid: boolean; error?: string } {
    const testOrder = {
      symbol: this.config.symbol,
      side: this.config.side,
      type: OrderType.Limit,
      price: price,
      amount: this.config.size,
      tokenId: 'yes-asset-id',
    };

    const error = validateOrder(testOrder);
    if (error) {
      return { valid: false, error };
    }

    return { valid: true };
  }

  // 步骤2: 计算订单价格
  calculateOrderPrice(ticker: MarketData): number {
    const pPrice = 0.01; // 价格精度
    const sidePrice = ticker.bid; // 买入时使用买价

    if (!this.config.stalk) {
      // 普通模式：买价 - tick距离
      return adjust(
        sidePrice - pPrice * this.minTicksDistance,
        pPrice
      );
    } else {
      // STALK模式：固定距离百分比
      const distanceInUsd = (sidePrice * this.config.distance) / 100;
      return adjust(sidePrice - distanceInUsd, pPrice);
    }
  }

  // 步骤3: 提交订单
  placeOrder(price: number): Order {
    const order: Order = {
      id: `order-${Date.now()}`,
      price: price,
      amount: this.config.size,
      status: 'open',
      createdAt: Date.now(),
    };

    this.currentOrder = order;
    console.log(`📝 [${this.getElapsedTime()}s] 提交订单:`, {
      id: order.id,
      price: `$${order.price.toFixed(2)}`,
      amount: order.amount,
      totalValue: `$${(order.price * order.amount).toFixed(2)}`,
    });

    return order;
  }

  // 步骤4: 检查是否需要调整订单
  shouldAdjustOrder(ticker: MarketData): boolean {
    if (!this.currentOrder) return false;

    const lastOrderPrice = this.currentOrder.price;
    const tickerPrice = this.calculateOrderPrice(ticker);

    // 买入场景：价格下跌不调整（更有利），价格上涨才调整
    if (!this.config.stalk) {
      if (this.config.side === OrderSide.Buy && tickerPrice < lastOrderPrice) {
        return false; // 价格更有利，不调整
      }
    }

    // 检查是否在允许范围内
    if (tickerPrice <= this.config.min || tickerPrice >= this.config.max) {
      return false; // 超出范围，不调整
    }

    // 价格变化且需要调整
    return tickerPrice !== lastOrderPrice;
  }

  // 步骤5: 调整订单
  adjustOrder(ticker: MarketData): void {
    if (!this.currentOrder) return;

    const newPrice = this.calculateOrderPrice(ticker);

    console.log(`🔄 [${this.getElapsedTime()}s] 调整订单:`, {
      oldPrice: `$${this.currentOrder.price.toFixed(2)}`,
      newPrice: `$${newPrice.toFixed(2)}`,
      priceChange: `${((newPrice - this.currentOrder.price) / this.currentOrder.price * 100).toFixed(2)}%`,
    });

    // 取消旧订单
    this.currentOrder.status = 'canceled';
    console.log(`❌ [${this.getElapsedTime()}s] 取消旧订单:`, this.currentOrder.id);

    // 提交新订单
    this.placeOrder(newPrice);
  }

  // 步骤6: 检查订单是否成交
  checkOrderFilled(ticker: MarketData): boolean {
    if (!this.currentOrder || this.currentOrder.status !== 'open') {
      return false;
    }

    // 买入订单：当卖价 <= 订单价格时成交
    if (this.config.side === OrderSide.Buy) {
      if (ticker.ask <= this.currentOrder.price) {
        this.currentOrder.status = 'filled';
        console.log(`✅ [${this.getElapsedTime()}s] 订单成交!`, {
          orderId: this.currentOrder.id,
          price: `$${this.currentOrder.price.toFixed(2)}`,
          amount: this.currentOrder.amount,
          totalValue: `$${(this.currentOrder.price * this.currentOrder.amount).toFixed(2)}`,
        });
        return true;
      }
    }

    return false;
  }

  // 步骤7: 检查时间限制
  isTimeExpired(): boolean {
    const elapsed = (Date.now() - this.startTime) / 1000;
    return elapsed >= this.config.duration;
  }

  // 辅助方法
  private getElapsedTime(): number {
    return Math.floor((Date.now() - this.startTime) / 1000);
  }

  // 模拟价格变化
  simulatePriceChange(): MarketData {
    // 模拟价格波动：±2%
    const basePrice = 0.67;
    const volatility = 0.02;
    const change = (Math.random() - 0.5) * 2 * volatility;
    const newPrice = basePrice + change;

    return {
      bid: adjust(newPrice - 0.01, 0.01), // 买价
      ask: adjust(newPrice + 0.01, 0.01), // 卖价
      timestamp: Date.now(),
    };
  }
}

// ==================== 执行示例 ====================

export function simulateChaseStrategy() {
  console.log('🚀 开始追价买入策略模拟\n');

  // 配置策略参数
  const config: ChaseConfig = {
    symbol: 'market-slug',
    size: 15,
    side: OrderSide.Buy,
    min: 0.66,  // 最低价格
    max: 0.68,  // 最高价格
    distance: 1.31, // 距离限制 1.31%
    duration: 60, // 持续时间 60秒
    stalk: false, // 非跟踪模式
  };

  const strategy = new ChaseStrategySimulation(config);

  // 初始市场价格
  let currentMarket: MarketData = {
    bid: 0.67,
    ask: 0.68,
    timestamp: Date.now(),
  };

  console.log('📊 初始市场状态:', {
    bid: `$${currentMarket.bid.toFixed(2)}`,
    ask: `$${currentMarket.ask.toFixed(2)}`,
    spread: `$${(currentMarket.ask - currentMarket.bid).toFixed(2)}`,
  });
  console.log('');

  // 步骤1: 验证订单
  const initialPrice = strategy.calculateOrderPrice(currentMarket);
  const validation = strategy.validateInitialOrder(initialPrice);

  if (!validation.valid) {
    console.error('❌ 订单验证失败:', validation.error);
    return;
  }

  console.log('✅ 订单验证通过');
  console.log('');

  // 步骤2: 提交初始订单
  strategy.placeOrder(initialPrice);
  console.log('');

  // 步骤3: 模拟价格变化和订单调整
  let iteration = 0;
  const maxIterations = 20; // 最多模拟20次价格变化

  while (iteration < maxIterations) {
    // 模拟价格变化
    currentMarket = strategy.simulatePriceChange();
    strategy.priceHistory.push(currentMarket);

    // 检查订单是否成交
    if (strategy.checkOrderFilled(currentMarket)) {
      console.log('\n🎉 策略执行完成：订单已成交');
      break;
    }

    // 检查时间限制
    if (strategy.isTimeExpired()) {
      console.log('\n⏰ 策略执行完成：时间限制到期');
      if (strategy.currentOrder) {
        strategy.currentOrder.status = 'canceled';
        console.log('❌ 取消未成交订单:', strategy.currentOrder.id);
      }
      break;
    }

    // 检查是否需要调整订单
    if (strategy.shouldAdjustOrder(currentMarket)) {
      strategy.adjustOrder(currentMarket);
      console.log('');
    } else {
      // 显示当前状态
      const elapsed = Math.floor((Date.now() - strategy.startTime) / 1000);
      if (iteration % 3 === 0) { // 每3次显示一次状态
        console.log(`📈 [${elapsed}s] 市场价格:`, {
          bid: `$${currentMarket.bid.toFixed(2)}`,
          ask: `$${currentMarket.ask.toFixed(2)}`,
          orderPrice: strategy.currentOrder
            ? `$${strategy.currentOrder.price.toFixed(2)}`
            : 'N/A',
        });
      }
    }

    iteration++;

    // 模拟时间流逝（每次迭代代表5秒）
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  console.log('\n📊 策略执行总结:');
  console.log('- 总执行时间:', Math.floor((Date.now() - strategy.startTime) / 1000), '秒');
  console.log('- 价格变化次数:', strategy.priceHistory.length);
  console.log('- 最终订单状态:', strategy.currentOrder?.status || 'N/A');
}

// ==================== 实际运行示例 ====================

/**
 * 运行这个函数可以看到完整的执行过程
 * 
 * 示例输出：
 * 
 * 🚀 开始追价买入策略模拟
 * 
 * 📊 初始市场状态: { bid: '$0.67', ask: '$0.68', spread: '$0.01' }
 * 
 * ✅ 订单验证通过
 * 
 * 📝 [0s] 提交订单: {
 *   id: 'order-1234567890',
 *   price: '$0.66',
 *   amount: 15,
 *   totalValue: '$9.90'
 * }
 * 
 * 📈 [5s] 市场价格: { bid: '$0.68', ask: '$0.69', orderPrice: '$0.66' }
 * 
 * 🔄 [10s] 调整订单: {
 *   oldPrice: '$0.66',
 *   newPrice: '$0.67',
 *   priceChange: '1.52%'
 * }
 * ❌ [10s] 取消旧订单: order-1234567890
 * 📝 [10s] 提交订单: {
 *   id: 'order-1234567891',
 *   price: '$0.67',
 *   amount: 15,
 *   totalValue: '$10.05'
 * }
 * 
 * ✅ [20s] 订单成交! {
 *   orderId: 'order-1234567891',
 *   price: '$0.67',
 *   amount: 15,
 *   totalValue: '$10.05'
 * }
 * 
 * 🎉 策略执行完成：订单已成交
 * 
 * 📊 策略执行总结:
 * - 总执行时间: 20 秒
 * - 价格变化次数: 4
 * - 最终订单状态: filled
 */

