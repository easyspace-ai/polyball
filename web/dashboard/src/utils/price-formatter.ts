// 价格格式化工具函数

/**
 * 将价格格式化为美分显示
 * @param price 价格（0-1之间的值，例如 0.99）
 * @returns 美分字符串，例如 "99"
 */
export function formatPriceAsCents(price: number): string {
  return Math.round(price * 100).toString();
}

/**
 * 将价格格式化为美分显示（带符号）
 * @param price 价格（0-1之间的值，例如 0.99）
 * @returns 美分字符串，例如 "99¢"
 */
export function formatPriceAsCentsWithSymbol(price: number): string {
  return `${Math.round(price * 100)}¢`;
}

