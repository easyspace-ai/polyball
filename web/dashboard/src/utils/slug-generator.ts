/**
 * Generate market slugs for different cryptocurrencies and periods
 * 支持多种币种和时间周期
 */

import { CryptoSymbol, PeriodVariant, PERIOD_CONFIG } from '@/lib/market-config';

/**
 * Generate market slug from timestamp, symbol, and period
 * For 1h period, use date format: {crypto}-up-or-down-{month}-{day}-{hour}{am/pm}-et
 * For 5m and 15m period, use timestamp format: {crypto}-updown-{period}-{timestamp}
 */
export function generateMarketSlug(
  timestamp: number,
  symbol: CryptoSymbol = 'BTC',
  period: PeriodVariant = '5m'
): string {
  const cryptoShort = symbol.toLowerCase();
  
  if (period === '1h') {
    // 1小时周期：使用日期格式
    // 格式：bitcoin-up-or-down-december-24-12pm-et
    const date = new Date(timestamp * 1000);
    
    // 转换为 ET 时区（UTC-5 或 UTC-4，取决于夏令时）
    // 简化处理：使用 UTC-5（EST）
    const etDate = new Date(date.getTime() - 5 * 60 * 60 * 1000);
    
    const months = [
      'january', 'february', 'march', 'april', 'may', 'june',
      'july', 'august', 'september', 'october', 'november', 'december'
    ];
    
    const month = months[etDate.getUTCMonth()];
    const day = etDate.getUTCDate();
    let hour = etDate.getUTCHours();
    const ampm = hour >= 12 ? 'pm' : 'am';
    
    // 转换为12小时制
    if (hour === 0) hour = 12;
    else if (hour > 12) hour = hour - 12;
    
    // 1小时周期的币种名称映射
    const cryptoName = symbol === 'BTC' ? 'bitcoin' : symbol === 'ETH' ? 'ethereum' : symbol === 'SOL' ? 'solana' : symbol === 'XRP' ? 'xrp' : symbol.toLowerCase();
    const slug = `${cryptoName}-up-or-down-${month}-${day}-${hour}${ampm}-et`;
    return slug;
  } else {
    // 5分钟和15分钟周期：使用时间戳格式
    const slug = `${cryptoShort}-updown-${period}-${timestamp}`;
    return slug;
  }
}

/**
 * Get current period timestamp (in seconds) based on period variant
 */
export function getCurrentPeriodTimestamp(period: PeriodVariant = '5m'): number {
  const now = new Date();
  const config = PERIOD_CONFIG[period];
  
  let periodStart: Date;
  
  if (period === '5m') {
    // 5分钟周期：按5分钟对齐
    const minutes = now.getMinutes();
    const roundedMinutes = Math.floor(minutes / 5) * 5;
    periodStart = new Date(now);
    periodStart.setMinutes(roundedMinutes, 0, 0);
  } else if (period === '15m') {
    // 15分钟周期：按15分钟对齐
    const minutes = now.getMinutes();
    const roundedMinutes = Math.floor(minutes / 15) * 15;
    periodStart = new Date(now);
    periodStart.setMinutes(roundedMinutes, 0, 0);
  } else if (period === '1h') {
    // 1小时周期：按小时对齐
    periodStart = new Date(now);
    periodStart.setMinutes(0, 0, 0);
  } else {
    // 默认使用当前时间
    periodStart = new Date(now);
  }
  
  return Math.floor(periodStart.getTime() / 1000);
}

/**
 * Get next period timestamp
 */
export function getNextPeriodTimestamp(
  currentTimestamp: number,
  period: PeriodVariant = '5m'
): number {
  const config = PERIOD_CONFIG[period];
  return currentTimestamp + config.seconds;
}

/**
 * Get previous period timestamp
 */
export function getPreviousPeriodTimestamp(
  currentTimestamp: number,
  period: PeriodVariant = '5m'
): number {
  const config = PERIOD_CONFIG[period];
  return currentTimestamp - config.seconds;
}

/**
 * Check if a timestamp is within the current period
 */
export function isCurrentPeriod(
  timestamp: number,
  period: PeriodVariant = '5m'
): boolean {
  const currentTimestamp = getCurrentPeriodTimestamp(period);
  return timestamp === currentTimestamp;
}

