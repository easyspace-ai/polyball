// 通用市场周期管理 Hook
// 支持多种币种和时间周期

import { useState, useEffect, useCallback, useRef } from 'react';
import { getCurrentPeriodTimestamp, generateMarketSlug, getNextPeriodTimestamp } from '@/utils/slug-generator';
import { marketDataFetcher } from '@/services/market-data-fetcher';
import { MarketInfo } from '@/types/polymarket-types';
import { MarketConfig, PERIOD_CONFIG, DEFAULT_CONFIG } from '@/lib/market-config';
import { loadMarketConfig, saveMarketConfig } from '@/services/storage-service';

const CHECK_INTERVAL = 1000; // 每秒检查一次

export interface CycleInfo {
  timestamp: number;
  slug: string;
  startTime: Date;
  endTime: Date;
  timeRemaining: number; // 秒
}

export interface UseMarketCycleReturn {
  currentCycle: CycleInfo | null;
  nextCycle: CycleInfo | null;
  marketInfo: MarketInfo | null;
  isLoading: boolean;
  error: string | null;
  refreshMarket: () => Promise<void>;
  config: MarketConfig;
  setConfig: (config: MarketConfig) => void;
}

export function useMarketCycle(initialConfig?: MarketConfig): UseMarketCycleReturn {
  // 优先使用传入的配置，其次从 localStorage 加载，最后使用默认配置
  const getInitialConfig = useCallback((): MarketConfig => {
    if (initialConfig) {
      return initialConfig;
    }
    const savedConfig = loadMarketConfig();
    if (savedConfig) {
      return savedConfig;
    }
    // 如果没有保存的配置，使用默认配置并自动保存
    saveMarketConfig(DEFAULT_CONFIG);
    return DEFAULT_CONFIG;
  }, [initialConfig]);

  const [config, setConfigState] = useState<MarketConfig>(getInitialConfig);
  const [currentCycle, setCurrentCycle] = useState<CycleInfo | null>(null);
  const [nextCycle, setNextCycle] = useState<CycleInfo | null>(null);
  const [marketInfo, setMarketInfo] = useState<MarketInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const currentTimestampRef = useRef<number>(0);
  const checkIntervalRef = useRef<number | null>(null);
  const retryCountRef = useRef<number>(0);
  const maxRetries = 10;

  /**
   * 计算周期信息
   */
  const calculateCycleInfo = useCallback((timestamp: number): CycleInfo => {
    const periodConfig = PERIOD_CONFIG[config.period];
    const startTime = new Date(timestamp * 1000);
    const endTime = new Date((timestamp + periodConfig.seconds) * 1000);
    const now = Date.now();
    const timeRemaining = Math.max(0, endTime.getTime() - now);

    return {
      timestamp,
      slug: config.customSlug || generateMarketSlug(timestamp, config.symbol, config.period),
      startTime,
      endTime,
      timeRemaining: Math.floor(timeRemaining / 1000), // 转换为秒
    };
  }, [config]);

  /**
   * 获取市场信息
   */
  const fetchMarketInfo = useCallback(async (slug: string, isRetry = false): Promise<MarketInfo | null> => {
    try {
      setIsLoading(true);
      setError(null);
      
      const info = await marketDataFetcher.fetchMarketInfo(slug);
      
      if (info) {
        setMarketInfo(info);
        retryCountRef.current = 0;
        setIsLoading(false);
        return info;
      } else {
        // 市场可能还未创建，重试
        if (!isRetry && retryCountRef.current < maxRetries) {
          retryCountRef.current++;
          console.log(`⏳ Market not found, retrying (${retryCountRef.current}/${maxRetries})...`);
          await new Promise(resolve => setTimeout(resolve, 3000)); // 等待3秒后重试
          return fetchMarketInfo(slug, true);
        } else {
          // 即使市场不存在，也设置错误但继续运行（允许手动刷新）
          setError(`Market not found: ${slug}. The market may not exist yet or the API is unavailable.`);
          setIsLoading(false);
          return null;
        }
      }
    } catch (err) {
      console.error('❌ Error fetching market info:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch market info');
      setIsLoading(false);
      return null;
    }
  }, []);

  /**
   * 检查周期切换
   */
  const checkCycleChange = useCallback(async () => {
    // 如果使用自定义 slug，不检查周期切换
    if (config.customSlug) {
      return;
    }

    const nowTimestamp = getCurrentPeriodTimestamp(config.period);
    
    // 如果周期改变了
    if (nowTimestamp !== currentTimestampRef.current) {
      console.log(`🔄 Period changed: ${currentTimestampRef.current} -> ${nowTimestamp}`);
      currentTimestampRef.current = nowTimestamp;
      
      // 更新当前周期
      const cycle = calculateCycleInfo(nowTimestamp);
      setCurrentCycle(cycle);
      
      // 更新下一个周期
      const nextTimestamp = getNextPeriodTimestamp(nowTimestamp, config.period);
      const nextCycleInfo = calculateCycleInfo(nextTimestamp);
      setNextCycle(nextCycleInfo);
      
      // 获取新周期的市场信息
      await fetchMarketInfo(cycle.slug);
    } else {
      // 更新剩余时间
      const cycle = calculateCycleInfo(nowTimestamp);
      setCurrentCycle(cycle);
      
      const nextTimestamp = getNextPeriodTimestamp(nowTimestamp, config.period);
      const nextCycleInfo = calculateCycleInfo(nextTimestamp);
      setNextCycle(nextCycleInfo);
    }
  }, [config, calculateCycleInfo, fetchMarketInfo]);

  /**
   * 刷新市场信息
   */
  const refreshMarket = useCallback(async () => {
    if (currentCycle) {
      await fetchMarketInfo(currentCycle.slug);
    }
  }, [currentCycle, fetchMarketInfo]);

  /**
   * 设置配置（会重置周期）
   */
  const setConfig = useCallback((newConfig: MarketConfig) => {
    console.log('🔄 Market config changed:', newConfig);
    console.log('🔄 Clearing all state and reinitializing...');
    
    // 保存配置到 localStorage
    saveMarketConfig(newConfig);
    
    // 停止当前的定时检查
    if (checkIntervalRef.current) {
      clearInterval(checkIntervalRef.current);
      checkIntervalRef.current = null;
    }
    
    // 重置状态
    setConfigState(newConfig);
    currentTimestampRef.current = 0;
    retryCountRef.current = 0;
    setMarketInfo(null);
    setCurrentCycle(null);
    setNextCycle(null);
    setError(null);
    setIsLoading(true);
    
    // 状态会在 useEffect 中重新初始化
  }, []);

  /**
   * 初始化
   */
  useEffect(() => {
    const initialize = async () => {
      // 如果使用自定义 slug，直接加载
      if (config.customSlug) {
        const cycle: CycleInfo = {
          timestamp: Math.floor(Date.now() / 1000),
          slug: config.customSlug,
          startTime: new Date(),
          endTime: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24小时后
          timeRemaining: 24 * 60 * 60,
        };
        setCurrentCycle(cycle);
        await fetchMarketInfo(config.customSlug);
        return;
      }

      const timestamp = getCurrentPeriodTimestamp(config.period);
      currentTimestampRef.current = timestamp;
      
      const cycle = calculateCycleInfo(timestamp);
      setCurrentCycle(cycle);
      
      const nextTimestamp = getNextPeriodTimestamp(timestamp, config.period);
      const nextCycleInfo = calculateCycleInfo(nextTimestamp);
      setNextCycle(nextCycleInfo);
      
      await fetchMarketInfo(cycle.slug);
    };

    initialize();

    // 设置定时检查
    checkIntervalRef.current = window.setInterval(checkCycleChange, CHECK_INTERVAL);

    return () => {
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
      }
    };
  }, [config, checkCycleChange, calculateCycleInfo, fetchMarketInfo]);

  return {
    currentCycle,
    nextCycle,
    marketInfo,
    isLoading,
    error,
    refreshMarket,
    config,
    setConfig,
  };
}

