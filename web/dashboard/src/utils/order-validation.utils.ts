import type { PlaceOrderOpts } from '@/types/trading-types';
import { OrderType } from '@/types/trading-types';

/**
 * 验证单个订单是否符合平台规则
 * @param order 订单选项
 * @param minOrderValueUSD 最小订单金额（USD），默认 1.2
 * @param minLimitOrderSize 限价单最小数量，默认 5
 * @param minMarketOrderValueUSD 市价单最小金额（USD），默认 1.0
 * @returns 验证结果，如果通过返回 null，否则返回错误消息
 */
export function validateOrder(
  order: PlaceOrderOpts,
  minOrderValueUSD: number = 1.2,
  minLimitOrderSize: number = 5,
  minMarketOrderValueUSD: number = 1.0
): string | null {
  // 使用传入的配置值或默认值
  const minValue = minOrderValueUSD;
  const minLimitSize = minLimitOrderSize;
  const minMarketValue = minMarketOrderValueUSD;

  // 确保价格和数量有效
  if (!order.price || order.price <= 0) {
    return '订单价格无效';
  }

  if (!order.amount || order.amount <= 0) {
    return '订单数量无效';
  }

  // 计算订单总金额（USD）
  const orderValueUSD = order.price * order.amount;

  // 规则1: 每次下单的总金额不能小于配置的最小金额
  if (orderValueUSD < minValue) {
    return `订单金额 ${orderValueUSD.toFixed(2)} USD 小于最小金额 ${minValue} USD`;
  }

  // 规则2: 挂单（限价单）时，size 不能小于配置的最小值
  if (order.type === OrderType.Limit) {
    if (order.amount < minLimitSize) {
      return `限价单数量 ${order.amount} 小于最小数量 ${minLimitSize}`;
    }
  }

  // 规则3: 吃单（市价单）时，金额不能小于配置的最小值
  if (order.type === OrderType.Market) {
    if (orderValueUSD < minMarketValue) {
      return `市价单金额 ${orderValueUSD.toFixed(2)} USD 小于最小金额 ${minMarketValue} USD`;
    }
  }

  return null;
}

/**
 * 验证批量订单是否符合平台规则
 * @param orders 订单列表
 * @param minOrderValueUSD 最小订单金额（USD），默认从配置读取
 * @returns 验证结果，如果通过返回 null，否则返回错误消息数组
 */
export function validateOrders(
  orders: PlaceOrderOpts[],
  minOrderValueUSD?: number,
  minLimitOrderSize?: number,
  minMarketOrderValueUSD?: number
): string[] {
  const errors: string[] = [];

  for (let i = 0; i < orders.length; i++) {
    const order = orders[i];
    const error = validateOrder(order, minOrderValueUSD, minLimitOrderSize, minMarketOrderValueUSD);
    if (error) {
      errors.push(`订单 ${i + 1}: ${error}`);
    }
  }

  return errors;
}

/**
 * 验证拆分订单时，每个子订单是否符合最小金额要求
 * 如果不符合，会调整订单数量以确保每个订单都满足最小金额
 * @param orders 订单列表
 * @param minOrderValueUSD 最小订单金额（USD），默认 1.2
 * @returns 调整后的订单列表和警告消息
 */
export function validateAndAdjustSplitOrders(
  orders: PlaceOrderOpts[],
  minOrderValueUSD: number = 1.2
): { orders: PlaceOrderOpts[]; warnings: string[] } {
  const minValue = minOrderValueUSD;
  const warnings: string[] = [];
  const adjustedOrders: PlaceOrderOpts[] = [];

  for (let i = 0; i < orders.length; i++) {
    const order = { ...orders[i] };

    if (!order.price || order.price <= 0) {
      warnings.push(`订单 ${i + 1}: 价格无效，已跳过`);
      continue;
    }

    // 计算当前订单金额
    const orderValueUSD = order.price * order.amount;

    // 如果订单金额小于最小值，调整数量
    if (orderValueUSD < minValue) {
      const adjustedAmount = Math.ceil(minValue / order.price);
      warnings.push(
        `订单 ${i + 1}: 金额 ${orderValueUSD.toFixed(2)} USD 小于最小金额 ${minValue} USD，已调整为 ${adjustedAmount}`
      );
      order.amount = adjustedAmount;
    }

    adjustedOrders.push(order);
  }

  return { orders: adjustedOrders, warnings };
}

