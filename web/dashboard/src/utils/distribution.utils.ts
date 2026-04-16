/**
 * 分布模式工具函数
 * 用于计算价格区间内的订单分布
 */

export enum DistributionMode {
  Uniform = 'uniform',      // 均匀分布
  Linear = 'linear',         // 线性分布（递增）
  Decreasing = 'decreasing', // 递减分布
  Increasing = 'increasing', // 递增分布
}

/**
 * 生成价格分布
 * @param from 起始价格（美分）
 * @param to 结束价格（美分）
 * @param count 订单数量
 * @param mode 分布模式
 * @returns 价格数组（美分）
 */
export function generatePriceDistribution(
  from: number,
  to: number,
  count: number,
  mode: DistributionMode = DistributionMode.Uniform
): number[] {
  if (count <= 1) {
    return [from];
  }

  const prices: number[] = [];
  const minPrice = Math.min(from, to);
  const maxPrice = Math.max(from, to);
  const range = maxPrice - minPrice;

  switch (mode) {
    case DistributionMode.Uniform:
      // 均匀分布：价格均匀分布在区间内
      for (let i = 0; i < count; i++) {
        const price = minPrice + (range * i) / (count - 1);
        prices.push(price);
      }
      break;

    case DistributionMode.Linear:
      // 线性分布（递增）：从低到高，数量递增
      // 价格均匀分布，但数量递增
      for (let i = 0; i < count; i++) {
        const price = minPrice + (range * i) / (count - 1);
        prices.push(price);
      }
      break;

    case DistributionMode.Increasing:
      // 递增分布：价格越高，订单数量越多
      // 价格集中在高价位
      const totalWeight = (count * (count + 1)) / 2; // 1+2+3+...+n
      for (let i = 0; i < count; i++) {
        const weight = i + 1;
        const ratio = weight / totalWeight;
        const cumulativeRatio = (i * (i + 1)) / (2 * totalWeight);
        const price = minPrice + range * cumulativeRatio;
        prices.push(price);
      }
      // 重新映射到均匀价格，但权重递增
      const increasingPrices: number[] = [];
      for (let i = 0; i < count; i++) {
        const ratio = i / (count - 1);
        // 使用平方函数使价格更集中在高价位
        const adjustedRatio = ratio * ratio;
        const price = minPrice + range * adjustedRatio;
        increasingPrices.push(price);
      }
      return increasingPrices;

    case DistributionMode.Decreasing:
      // 递减分布：价格越高，订单数量越少
      // 价格集中在低价位
      const decreasingPrices: number[] = [];
      for (let i = 0; i < count; i++) {
        const ratio = i / (count - 1);
        // 使用平方函数使价格更集中在低价位
        const adjustedRatio = 1 - (1 - ratio) * (1 - ratio);
        const price = minPrice + range * adjustedRatio;
        decreasingPrices.push(price);
      }
      return decreasingPrices;

    default:
      // 默认均匀分布
      for (let i = 0; i < count; i++) {
        const price = minPrice + (range * i) / (count - 1);
        prices.push(price);
      }
  }

  return prices;
}

/**
 * 生成数量分布
 * @param totalSize 总数量
 * @param count 订单数量
 * @param mode 分布模式
 * @returns 数量数组
 */
export function generateSizeDistribution(
  totalSize: number,
  count: number,
  mode: DistributionMode = DistributionMode.Uniform
): number[] {
  if (count <= 1) {
    return [totalSize];
  }

  const sizes: number[] = [];

  switch (mode) {
    case DistributionMode.Uniform:
      // 均匀分布：每个订单数量相同
      const uniformSize = totalSize / count;
      for (let i = 0; i < count; i++) {
        sizes.push(uniformSize);
      }
      break;

    case DistributionMode.Linear:
    case DistributionMode.Increasing:
      // 递增分布：订单数量递增（从低到高）
      const totalWeight = (count * (count + 1)) / 2; // 1+2+3+...+n
      for (let i = 0; i < count; i++) {
        const weight = i + 1;
        const size = (totalSize * weight) / totalWeight;
        sizes.push(size);
      }
      break;

    case DistributionMode.Decreasing:
      // 递减分布：订单数量递减（从高到低）
      const decreasingTotalWeight = (count * (count + 1)) / 2;
      for (let i = 0; i < count; i++) {
        const weight = count - i; // 反向权重
        const size = (totalSize * weight) / decreasingTotalWeight;
        sizes.push(size);
      }
      break;

    default:
      // 默认均匀分布
      const defaultSize = totalSize / count;
      for (let i = 0; i < count; i++) {
        sizes.push(defaultSize);
      }
  }

  return sizes;
}

