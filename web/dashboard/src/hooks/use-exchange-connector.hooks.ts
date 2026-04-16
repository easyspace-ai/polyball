import { useAtomValue, useSetAtom } from 'jotai';
import { throttle } from 'lodash';
import { createContext, useEffect, useMemo, useRef, useState } from 'react';
import type { OrderFillEvent, StoreData } from '@/types/trading-types';
import { OrderSide } from '@/types/trading-types';
import { clone } from '@/lib/store.base';
import { appStateAtom } from '../app-state';
import { LogSeverity, logsAtom } from './use-logs.hooks';
import { PolymarketExchange } from '../lib/polymarket-exchange';
import { useMarketConfigContext } from '../contexts/MarketConfigContext';
import { polymarketClient } from '../services/polymarket-client';
import { loadAccountConfig } from '../services/storage-service';
import { toast } from 'react-toastify';
import { soundAtom } from '@/atoms/app.atoms';
import { playOrderFilledSound, playErrorSound } from '@/utils/sounds';

export const ConnectorContext = createContext<PolymarketExchange | null>(null);

export const useExchangeConnector = () => {
  const [connector, setConnector] = useState<PolymarketExchange | null>(null);
  const { marketInfo, currentCycle } = useMarketConfigContext();
  const setAppState = useSetAtom(appStateAtom);
  const log = useSetAtom(logsAtom);
  const soundEnabled = useAtomValue(soundAtom);

  const throttledSetAppState = useMemo(
    () => throttle((d: StoreData) => setAppState(clone(d)), 250, { trailing: true }),
    [] // 移除 setAppState 依赖，避免频繁重新创建
  );

  useEffect(() => {
    let _connector: PolymarketExchange | null = null;
    let isMounted = true;

    // 只要有市场信息就可以创建exchange（用于查看数据）
    // 账户配置只在需要下单时才需要
    if (marketInfo) {
      const marketSlug = currentCycle?.slug || marketInfo.slug;
      log(`[EXCHANGE] Initializing Polymarket connection for market: ${marketSlug}`);

      try {
        // 检查是否有账户配置
        // 注意：这里不传 config，让 initialize 内部使用 loadDecryptedAccountConfig
        // 这样可以确保私钥被正确解密
        const accountConfig = loadAccountConfig();
        
        // 如果有账户配置，先初始化客户端；如果没有，直接创建exchange（只能查看，不能下单）
        const initPromise = accountConfig && accountConfig.privateKey
          ? polymarketClient.initialize() // 不传 config，让内部自动加载并解密
          : Promise.resolve();

        initPromise.then(() => {
          if (!isMounted) return; // Component unmounted, skip

          // 创建交易所实例（即使没有账户配置也可以创建，用于查看数据）
          _connector = new PolymarketExchange(marketInfo);

          // 监听更新事件
          _connector.on('update', (data: StoreData) => {
            if (isMounted) {
              throttledSetAppState(data);
            }
          });

          // 监听订单成交事件
          _connector.on('fill', (order: OrderFillEvent) => {
            if (isMounted) {
              // 播放成交声音
              if (soundEnabled) {
                playOrderFilledSound();
              }
              toast.success(
                `${order.side === OrderSide.Buy ? '买入' : '卖出'} ${order.amount} @ ${order.price}`
              );
              log(
                `[EXCHANGE] ${order.side === OrderSide.Buy ? '买入' : '卖出'} ${
                  order.amount
                } ${order.symbol} @ ${order.price}`
              );
            }
          });

          // 监听错误事件
          _connector.on('error', (error: string) => {
            if (!isMounted) return;
            // Only show toast for critical errors, not WebSocket reconnection attempts
            if (!error.includes('WebSocket') || error.includes('Max reconnection')) {
              toast.error(error);
              // 播放错误声音
              if (soundEnabled) {
                playErrorSound();
              }
            }
            log(`[EXCHANGE] ${error}`, LogSeverity.Error);
          });

          // 监听日志事件
          _connector.on('log', (message: string, severity: LogSeverity) => {
            if (isMounted) {
              log(`[EXCHANGE] ${message}`, severity);
            }
          });

          // 启动连接（即使没有账户配置也可以启动，用于获取市场数据）
          _connector.start().catch((startError) => {
            if (!isMounted) return;
            // If start fails, still set connector but log the error
            console.error('❌ Exchange start failed:', startError);
            log(`[EXCHANGE] Start failed: ${startError instanceof Error ? startError.message : 'Unknown error'}`, LogSeverity.Error);
            // Still set connector so UI can work with partial functionality
            if (isMounted) {
              setConnector(_connector);
            }
          });

          if (isMounted) {
            setConnector(_connector);
          }
        }).catch((error) => {
          if (!isMounted) return;
          // 即使初始化失败，也创建exchange（用于查看数据）
          console.warn('⚠️ Client initialization failed, creating exchange in read-only mode:', error);
          _connector = new PolymarketExchange(marketInfo);
          if (isMounted) {
            setConnector(_connector);
            // 尝试启动（可能失败，但不影响UI显示）
            _connector.start().catch(() => {
              // Ignore start errors in read-only mode
            });
          }
        });
      } catch (error) {
        if (!isMounted) return;
        console.error('❌ Failed to create exchange:', error);
        log(`[EXCHANGE] Failed to create exchange: ${error}`, LogSeverity.Error);
      }
    } else {
      log('[EXCHANGE] No market info available');
    }

    return () => {
      isMounted = false;
      throttledSetAppState.cancel();
      throttledSetAppState({ balance: { total: 0, available: 0, used: 0 }, markets: [], tickers: [], orders: [], positions: [] });

      if (_connector) {
        const marketSlug = marketInfo?.slug || 'unknown';
        log(`[EXCHANGE] 清理 Exchange 连接: ${marketSlug}`);
        _connector.dispose();
        _connector = null;
      }
    };
  }, [marketInfo?.yesAssetId, marketInfo?.noAssetId, log, throttledSetAppState]); // 使用 assetId 而不是 slug，确保市场真正变化时才重建

  return connector;
};

