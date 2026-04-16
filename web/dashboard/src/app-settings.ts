import { atom } from 'jotai';
import { focusAtom } from 'jotai-optics';
import type { Layouts } from 'react-grid-layout';
import { OrderSide } from '@/types/trading-types';
import { loadAppSettings, saveAppSettings } from '@/services/storage-service';

export enum AppBlock {
  Chart = 'chart',
  Positions = 'positions',
  Orders = 'orders',
  Account = 'account',
  Trade = 'trade',
  Tickers = 'tickers',
  TickerInfo = 'ticker-info',
  News = 'news',
  Logs = 'logs',
  OrderBook = 'order-book',
}

export enum TradeComponentType {
  Modern = 'modern',
  AllInOne = 'all_in_one',
  Simple = 'simple',
  ScaleInRisk = 'scale_in_risk',
  ScaleInSize = 'scale_in_size',
  Twap = 'twap',
  Chase = 'chase',
}

export type AppSettings = typeof defaultSettings;

export const defaultSettings = Object.freeze({
  layouts: {
    lg: [
      { h: 10, i: AppBlock.Chart, w: 7, x: 4, y: 0 },
      { h: 6, i: AppBlock.Positions, w: 11, x: 4, y: 14 },
      { h: 6, i: AppBlock.Orders, w: 4, x: 11, y: 8 },
      { h: 10, i: AppBlock.Trade, w: 5, x: 15, y: 0 },
      { h: 8, i: AppBlock.OrderBook, w: 4, x: 11, y: 0 },
    ],
    xs: [
      { h: 7, i: AppBlock.Chart, w: 9, x: 5, y: 0 },
      { h: 5, i: AppBlock.Positions, w: 14, x: 0, y: 14 },
      { h: 7, i: AppBlock.Orders, w: 4, x: 10, y: 7 },
      { h: 10, i: AppBlock.Trade, w: 6, x: 14, y: 0 },
      { h: 7, i: AppBlock.OrderBook, w: 5, x: 5, y: 7 },
    ],
  } as Layouts,

  global: {
    privacy: false,
    sound: true,
    preview: false,
    utc: true,
    hiddenBlocks: [] as AppBlock[],
  },

  trading: {
    selectedSymbol: '',
    selectedComponent: TradeComponentType.Modern,
    maxRisk: 25,
    priceScaleRatio: 2,
    scaledOrdersCount: 10,
    side: OrderSide.Buy,
    maxMarketSlippage: 0,
    fatFingerProtection: '',
    buyInto: 'ask' as 'ask' | 'bid' | 'last',
    sellInto: 'bid' as 'ask' | 'bid' | 'last',
    // 平台订单规则
    minOrderValueUSD: 1.2, // 每次下单的最小金额（USD）
    minLimitOrderSize: 5, // 挂单（限价单）的最小 size
    minMarketOrderValueUSD: 1.0, // 吃单（市价单）的最小金额（USD）
    // 普通模式买入价格偏移（美分）
    normalBuyPriceOffset: 5, // 普通模式买入时，当前价+此偏移值买入
  },

  scaleByRisk: {
    risk: 1,
    quantityScaled: 0.5,
  },

  twap: {
    length: 90,
    lotsCount: 10,
    randomness: 0.1,
  },

  chase: {
    percentLimit: 0.25,
    infinite: false,
    stalk: false,
    defaultDuration: 60, // 默认持续时间（秒），60秒 = 1分钟
  },

  // 新增设置项
  general: {
    defaultBuySize: 1000, // 默认买入数量（USD）
  },

  scaleSizeSell: {
    // 按数量分批卖出配置
    priceOffset: 3, // 从当前价格向上偏移的点数（美分）
    priceRange: 10, // 价格区间范围（美分）
    defaultOrders: 10, // 默认订单数量
    defaultDistribution: 'uniform' as 'uniform' | 'linear' | 'increasing' | 'decreasing', // 默认分布模式
  },

  shortcuts: {
    // General shortcuts
    toggleSettings: [','] as string[],
    togglePrivacy: ['h'] as string[],
    toggleSound: ['m'] as string[],
    togglePreview: ['p'] as string[],
    toggleFavorite: ['f'] as string[],
    // Chart shortcuts
    cycleTimeframes: ['l'] as string[],
    // Tickers shortcuts
    searchFocus: ['/'] as string[],
    // Positions shortcuts
    nextPosition: ['j'] as string[],
    previousPosition: ['k'] as string[],
    // Trade shortcuts
    allInOneFocus: ['F1'] as string[],
    simpleTrade: ['F2'] as string[],
    scaleByRiskFocus: ['F3'] as string[],
    scaleBySizeFocus: ['F4'] as string[],
    twapTrade: ['F5'] as string[],
    chaseTrade: ['F6'] as string[],
    // News shortcuts
    nextNews: ['ArrowUp'] as string[],
    previousNews: ['ArrowDown'] as string[],
    selectFirstNews: ['PageUp'] as string[],
    buyNews: ['b'] as string[],
    sellNews: ['s'] as string[],
  },

  newsTrading: {
    // Order type for news trading
    orderType: 'market' as 'market' | 'limit' | 'twap' | 'chase',
    // Size presets for news trading and all-in-one trade form
    sizePresets: [1000, 2500, 5000, 10000], // USD values, 0 means disabled
    // Shortcut buy/sell sizing for news feed
    shortcutBuySellSize: 1000, // USD
  },
});

// 从 localStorage 加载保存的设置，如果没有则使用默认设置
const getInitialSettings = (): AppSettings => {
  const saved = loadAppSettings();
  if (saved) {
    // 合并保存的设置和默认设置，确保新增的字段有默认值
    return {
      ...defaultSettings,
      ...saved,
      layouts: saved.layouts || defaultSettings.layouts,
      global: { ...defaultSettings.global, ...saved.global },
      trading: { ...defaultSettings.trading, ...saved.trading },
      scaleByRisk: { ...defaultSettings.scaleByRisk, ...saved.scaleByRisk },
      twap: { ...defaultSettings.twap, ...saved.twap },
      chase: { ...defaultSettings.chase, ...saved.chase },
      general: { ...defaultSettings.general, ...(saved.general || {}) },
      shortcuts: { ...defaultSettings.shortcuts, ...(saved.shortcuts || {}) },
      newsTrading: { ...defaultSettings.newsTrading, ...(saved.newsTrading || {}) },
    };
  }
  return { ...defaultSettings };
};

export const appSettingsAtom = atom<AppSettings>(getInitialSettings());

// 监听设置变化并自动保存
if (typeof window !== 'undefined') {
  // 创建一个订阅来监听设置变化
  let unsubscribe: (() => void) | null = null;
  
  // 在浏览器环境中设置自动保存
  if (typeof window !== 'undefined') {
    // 使用 setTimeout 确保在 atom 初始化后设置监听
    setTimeout(() => {
      // 注意：这里我们需要在组件中使用 useEffect 来监听变化
      // 因为 Jotai 的 atom 本身不支持直接订阅
    }, 0);
  }
}

export const layoutsAtom = focusAtom(appSettingsAtom, (o) => o.prop('layouts'));
export const hiddenBlocksAtom = focusAtom(appSettingsAtom, (o) => o.prop('global').prop('hiddenBlocks'));

// 导出保存设置的函数，供组件使用
export function saveSettings(settings: AppSettings): void {
  saveAppSettings(settings);
}
