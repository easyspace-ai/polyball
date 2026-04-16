import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// 导入翻译文件
import commonZhCN from '../locales/zh-CN/common.json';
import tradingZhCN from '../locales/zh-CN/trading.json';
import positionsZhCN from '../locales/zh-CN/positions.json';
import ordersZhCN from '../locales/zh-CN/orders.json';
import settingsZhCN from '../locales/zh-CN/settings.json';
import orderbookZhCN from '../locales/zh-CN/orderbook.json';
import chartZhCN from '../locales/zh-CN/chart.json';

import commonEn from '../locales/en/common.json';
import tradingEn from '../locales/en/trading.json';
import positionsEn from '../locales/en/positions.json';
import ordersEn from '../locales/en/orders.json';
import settingsEn from '../locales/en/settings.json';
import orderbookEn from '../locales/en/orderbook.json';
import chartEn from '../locales/en/chart.json';

const resources = {
  'zh-CN': {
    common: commonZhCN,
    trading: tradingZhCN,
    positions: positionsZhCN,
    orders: ordersZhCN,
    settings: settingsZhCN,
    orderbook: orderbookZhCN,
    chart: chartZhCN,
  },
  en: {
    common: commonEn,
    trading: tradingEn,
    positions: positionsEn,
    orders: ordersEn,
    settings: settingsEn,
    orderbook: orderbookEn,
    chart: chartEn,
  },
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'zh-CN',
    defaultNS: 'common',
    ns: ['common', 'trading', 'positions', 'orders', 'settings', 'orderbook', 'chart'],
    
    interpolation: {
      escapeValue: false, // React已经转义了
    },
    
    detection: {
      // 检测顺序：localStorage -> navigator -> fallback
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'i18nextLng',
    },
  });

export default i18n;

