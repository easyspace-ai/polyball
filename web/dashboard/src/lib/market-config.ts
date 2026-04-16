// 市场配置类型定义

export type CryptoSymbol = 'BTC' | 'ETH' | 'SOL' | 'XRP';
export type PeriodVariant = '5m' | '15m' | '1h';

export interface MarketConfig {
  symbol: CryptoSymbol;
  period: PeriodVariant;
  customSlug?: string; // 自定义市场 slug（可选）
}

export const PERIOD_CONFIG: Record<PeriodVariant, { seconds: number; label: string; variant: string }> = {
  '5m': {
    seconds: 5 * 60, // 300 seconds
    label: '5 分钟',
    variant: 'five',
  },
  '15m': {
    seconds: 15 * 60, // 900 seconds
    label: '15 分钟',
    variant: 'fifteen',
  },
  '1h': {
    seconds: 60 * 60, // 3600 seconds
    label: '1 小时',
    variant: 'hour',
  },
};

export const CRYPTO_SYMBOLS: Array<{ value: CryptoSymbol; label: string }> = [
  { value: 'BTC', label: 'Bitcoin (BTC)' },
  { value: 'ETH', label: 'Ethereum (ETH)' },
  { value: 'SOL', label: 'Solana (SOL)' },
  { value: 'XRP', label: 'Ripple (XRP)' },
];

export const PERIOD_OPTIONS: Array<{ value: PeriodVariant; label: string }> = [
  { value: '5m', label: '5 分钟' },
  { value: '15m', label: '15 分钟' },
  { value: '1h', label: '1 小时' },
];

// 默认配置
export const DEFAULT_CONFIG: MarketConfig = {
  symbol: 'BTC',
  period: '5m',
};

