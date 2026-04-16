import { useAtomValue, useSetAtom } from 'jotai';
import { throttle } from 'lodash';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { OrderBook } from '@/types/trading-types';
import { clone } from '@/lib/store.base';
import { yesOrderBookAtom, noOrderBookAtom } from '../atoms/orderbook.atoms';
import { useTradingContext } from '../contexts/TradingContext';
import { useMarketConfigContext } from '../contexts/MarketConfigContext';
import { websocketService } from '@/services/websocket-service';
import { logsAtom, LogSeverity } from './use-logs.hooks';

// 重试配置
const RETRY_CONFIG = {
  maxRetries: 3, // 最大重试次数
  retryDelay: 2000, // 重试延迟（毫秒）
  checkInterval: 3000, // 检查间隔（毫秒）
  dataTimeout: 5000, // 数据超时时间（毫秒）- 如果超过这个时间没有数据，触发重试
};

export const useOrderBook = () => {
  const { exchange } = useTradingContext();
  const { marketInfo } = useMarketConfigContext();
  const setYesOrderBook = useSetAtom(yesOrderBookAtom);
  const setNoOrderBook = useSetAtom(noOrderBookAtom);
  const log = useSetAtom(logsAtom);
  
  const yesOrderBook = useAtomValue(yesOrderBookAtom);
  const noOrderBook = useAtomValue(noOrderBookAtom);
  
  // 重试状态
  const [retryCount, setRetryCount] = useState(0);
  const lastDataTimeRef = useRef<{ yes: number; no: number }>({ yes: 0, no: 0 });
  const retryTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const checkIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const previousMarketRef = useRef<{ yesAssetId?: string; noAssetId?: string } | null>(null);
  // 关键修复：使用 ref 跟踪当前市场，避免闭包中的旧值
  const currentMarketRef = useRef<{ yesAssetId?: string; noAssetId?: string; slug?: string } | null>(null);
  // 关键修复：跟踪当前 Exchange 实例 ID，确保只处理当前实例的数据
  const currentExchangeInstanceIdRef = useRef<string | null>(null);

  const throttledSetYesOrderBook = useMemo(
    () => throttle((d: OrderBook) => {
      setYesOrderBook(clone(d));
      // 更新最后收到数据的时间
      if (d.bids.length > 0 || d.asks.length > 0) {
        lastDataTimeRef.current.yes = Date.now();
        setRetryCount(0); // 重置重试计数
      }
    }, 100, { trailing: true }),
    [setYesOrderBook]
  );

  const throttledSetNoOrderBook = useMemo(
    () => throttle((d: OrderBook) => {
      setNoOrderBook(clone(d));
      // 更新最后收到数据的时间
      if (d.bids.length > 0 || d.asks.length > 0) {
        lastDataTimeRef.current.no = Date.now();
        setRetryCount(0); // 重置重试计数
      }
    }, 100, { trailing: true }),
    [setNoOrderBook]
  );

  // 检查订单簿数据并触发重试
  const checkAndRetry = (reason: string = '定期检查') => {
    if (!exchange || !marketInfo) {
      return;
    }

    const now = Date.now();
    const yesHasData = yesOrderBook.bids.length > 0 || yesOrderBook.asks.length > 0;
    const noHasData = noOrderBook.bids.length > 0 || noOrderBook.asks.length > 0;
    
    // 检查是否有数据超时
    const yesTimeout = !yesHasData && lastDataTimeRef.current.yes > 0 && (now - lastDataTimeRef.current.yes) > RETRY_CONFIG.dataTimeout;
    const noTimeout = !noHasData && lastDataTimeRef.current.no > 0 && (now - lastDataTimeRef.current.no) > RETRY_CONFIG.dataTimeout;
    
    // 如果两个都没有数据，或者有超时，且重试次数未达到上限
    if ((!yesHasData || !noHasData) && retryCount < RETRY_CONFIG.maxRetries) {
      const shouldRetry = (!yesHasData && !noHasData) || yesTimeout || noTimeout;
      
      if (shouldRetry) {
        const retryAttempt = retryCount + 1;
        const logMessage = `[ORDERBOOK] ${reason}: 订单簿数据缺失，开始重试 (${retryAttempt}/${RETRY_CONFIG.maxRetries}) - YES: ${yesHasData ? '有数据' : '无数据'}${yesTimeout ? ' (超时)' : ''}, NO: ${noHasData ? '有数据' : '无数据'}${noTimeout ? ' (超时)' : ''}`;
        console.warn(`⚠️ ${logMessage}`);
        log(logMessage, LogSeverity.Warning);
        
        setRetryCount(prev => prev + 1);
        
        // 触发重试
        try {
          let retryMethod = '';
          // 方法1: 重新订阅 WebSocket
          if (websocketService.isConnectedAndSubscribed()) {
            retryMethod = '重新订阅 WebSocket';
            console.log('🔄 Retrying: Resubscribing WebSocket');
            log(`[ORDERBOOK] 重试方法: ${retryMethod}`, LogSeverity.Info);
            websocketService.resubscribe();
          } else {
            // 方法2: 通过 exchange 重试订阅
            if ((exchange as any).retryOrderBookSubscription) {
              retryMethod = '使用 Exchange 重试方法';
              console.log('🔄 Retrying: Using exchange retry method');
              log(`[ORDERBOOK] 重试方法: ${retryMethod}`, LogSeverity.Info);
              (exchange as any).retryOrderBookSubscription();
            } else {
              // 方法3: 重新启动 exchange
              retryMethod = '重新启动 Exchange';
              console.log('🔄 Retrying: Restarting exchange');
              log(`[ORDERBOOK] 重试方法: ${retryMethod}`, LogSeverity.Info);
              (exchange as any).start().catch((error: Error) => {
                console.error('❌ Failed to restart exchange:', error);
                log(`[ORDERBOOK] 重试失败: ${error.message}`, LogSeverity.Error);
              });
            }
          }
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : '未知错误';
          console.error('❌ Retry failed:', error);
          log(`[ORDERBOOK] 重试异常: ${errorMessage}`, LogSeverity.Error);
        }
      }
    } else if (yesHasData && noHasData) {
      // 如果两个都有数据，重置重试计数
      if (retryCount > 0) {
        log(`[ORDERBOOK] 订单簿数据已恢复，重置重试计数`, LogSeverity.Info);
        setRetryCount(0);
      }
    }
  };

  useEffect(() => {
    let dispose: (() => void) | undefined;

    // 检测市场是否切换
    const marketChanged = previousMarketRef.current && marketInfo && (
      previousMarketRef.current.yesAssetId !== marketInfo.yesAssetId ||
      previousMarketRef.current.noAssetId !== marketInfo.noAssetId
    );

    if (marketChanged) {
      log(`[ORDERBOOK] 检测到市场切换: ${marketInfo.slug}，清空订单簿并重新拉取`, LogSeverity.Info);
      // 关键修复：立即取消所有 throttle 的 pending 调用，防止旧数据被重新设置
      throttledSetYesOrderBook.cancel();
      throttledSetNoOrderBook.cancel();
      // 重置状态
      setRetryCount(0);
      lastDataTimeRef.current = { yes: 0, no: 0 };
      // 立即清空订单簿（同步操作，不使用 throttle），等待从 WebSocket 重新拉取
      setYesOrderBook({ asks: [], bids: [] });
      setNoOrderBook({ asks: [], bids: [] });
      console.log(`📚 [useOrderBook] Market changed, orderbook cleared, waiting for fresh data from WebSocket`);
    }

    console.log(`📚 useOrderBook hook: exchange=${exchange ? 'exists' : 'null'}, marketInfo=${marketInfo ? 'exists' : 'null'}`, {
      exchangeInstanceId: (exchange as any)?.instanceId,
      marketChanged,
    });

    if (exchange && marketInfo) {
      log(`[ORDERBOOK] 设置订单簿监听器: ${marketInfo.slug}`, LogSeverity.Info);
      console.log(`📚 Setting up orderbook listener for market: ${marketInfo.slug}`, {
        exchangeType: exchange.constructor.name,
        exchangeName: exchange.name,
        yesAssetId: marketInfo.yesAssetId?.substring(0, 20) + '...',
        noAssetId: marketInfo.noAssetId?.substring(0, 20) + '...',
        exchangeInstanceId: (exchange as any)?.instanceId,
      });
      
      // 监听订单簿事件，根据 assetId 分发到对应的 atom
      // 关键修复：更新 ref 以跟踪当前市场和 Exchange 实例
      const exchangeInstanceId = (exchange as any)?.instanceId || null;
      currentMarketRef.current = {
        yesAssetId: marketInfo.yesAssetId,
        noAssetId: marketInfo.noAssetId,
        slug: marketInfo.slug,
      };
      currentExchangeInstanceIdRef.current = exchangeInstanceId;
      
      console.log(`📚 [useOrderBook] About to call exchange.listenOrderBook`, {
        marketSlug: marketInfo.slug,
        exchangeInstanceId,
      });
      dispose = exchange.listenOrderBook(marketInfo.slug, (data: any) => {
        // 关键修复：验证 Exchange 实例是否匹配，防止处理旧实例的数据
        const currentExchangeInstanceId = currentExchangeInstanceIdRef.current;
        // 如果 ref 被清空（cleanup 时），说明这个监听器已经失效，忽略所有数据
        if (currentExchangeInstanceId === null) {
          console.warn(`⚠️ [useOrderBook] Exchange instance ref cleared (cleanup), ignoring data`, {
            assetId: data.assetId?.substring(0, 20) + '...',
          });
          return;
        }
        
        // 关键修复：从 ref 获取最新的市场信息，避免闭包中的旧值
        const currentMarket = currentMarketRef.current;
        if (!currentMarket) {
          console.warn(`⚠️ [useOrderBook] No current market ref, ignoring data`);
          return;
        }
        
        console.log(`📚 [useOrderBook] Callback invoked!`, {
          dataKeys: Object.keys(data),
          hasOrderBook: !!data.orderBook,
          hasAssetId: !!data.assetId,
        });
        
        // 数据可能包含 orderBook 和 assetId 信息
        const orderBook: OrderBook = data.orderBook || data;
        const assetId = data.assetId;
        
        // 关键修复：使用 ref 中的最新市场信息验证 assetId
        if (assetId && assetId !== currentMarket.yesAssetId && assetId !== currentMarket.noAssetId) {
          // 检查是否是旧市场的残留数据
          const isOldMarketData = previousMarketRef.current && (
            assetId === previousMarketRef.current.yesAssetId ||
            assetId === previousMarketRef.current.noAssetId
          );
          
          if (isOldMarketData) {
            const warningMsg = `收到旧市场的订单簿数据，已忽略: ${assetId?.substring(0, 20)}... (旧市场残留数据)`;
            console.warn(`⚠️ [useOrderBook] ${warningMsg}`, {
              receivedAssetId: assetId,
              currentYesAssetId: currentMarket.yesAssetId,
              currentNoAssetId: currentMarket.noAssetId,
              currentMarketSlug: currentMarket.slug,
              oldYesAssetId: previousMarketRef.current?.yesAssetId,
              oldNoAssetId: previousMarketRef.current?.noAssetId,
            });
            log(`[ORDERBOOK] ${warningMsg}`, LogSeverity.Warning);
            return; // 忽略旧市场的数据
          } else {
            const warningMsg = `收到不属于当前市场的订单簿数据，已忽略: ${assetId?.substring(0, 20)}... (当前市场: ${currentMarket.slug})`;
            console.warn(`⚠️ [useOrderBook] ${warningMsg}`, {
              receivedAssetId: assetId,
              currentYesAssetId: currentMarket.yesAssetId,
              currentNoAssetId: currentMarket.noAssetId,
              currentMarketSlug: currentMarket.slug,
            });
            log(`[ORDERBOOK] ${warningMsg}`, LogSeverity.Warning);
            return; // 忽略不匹配的数据
          }
        }
        
        const isYesToken = data.isYesToken !== undefined ? data.isYesToken : (assetId === currentMarket.yesAssetId);
        const isNoToken = data.isNoToken !== undefined ? data.isNoToken : (assetId === currentMarket.noAssetId);

        console.log(`📚 [useOrderBook] OrderBook data received in hook:`, {
          assetId: assetId?.substring(0, 20) + '...',
          isYesToken,
          isNoToken,
          bids: orderBook?.bids?.length || 0,
          asks: orderBook?.asks?.length || 0,
          expectedYesAssetId: currentMarket.yesAssetId?.substring(0, 20) + '...',
          expectedNoAssetId: currentMarket.noAssetId?.substring(0, 20) + '...',
          currentMarketSlug: currentMarket.slug,
          orderBookType: typeof orderBook,
          orderBookKeys: orderBook ? Object.keys(orderBook) : [],
        });

        // 验证 orderBook 格式
        if (!orderBook || !Array.isArray(orderBook.bids) || !Array.isArray(orderBook.asks)) {
          console.error(`❌ [useOrderBook] Invalid orderBook format:`, orderBook);
          return;
        }

        // 根据 token 类型更新对应的订单簿
        if (isYesToken) {
          const isFirstData = lastDataTimeRef.current.yes === 0;
          console.log(`✅ [useOrderBook] Updating YES order book with ${orderBook.bids.length} bids, ${orderBook.asks.length} asks`);
          throttledSetYesOrderBook(orderBook);
          lastDataTimeRef.current.yes = Date.now();
          if (isFirstData) {
            log(`[ORDERBOOK] YES 订单簿首次收到数据: ${orderBook.bids.length} 买单, ${orderBook.asks.length} 卖单`, LogSeverity.Info);
          }
        } else if (isNoToken) {
          const isFirstData = lastDataTimeRef.current.no === 0;
          console.log(`✅ [useOrderBook] Updating NO order book with ${orderBook.bids.length} bids, ${orderBook.asks.length} asks`);
          throttledSetNoOrderBook(orderBook);
          lastDataTimeRef.current.no = Date.now();
          if (isFirstData) {
            log(`[ORDERBOOK] NO 订单簿首次收到数据: ${orderBook.bids.length} 买单, ${orderBook.asks.length} 卖单`, LogSeverity.Info);
          }
        } else {
          const warningMsg = `未知的 Asset ID: ${assetId?.substring(0, 20)}...`;
          console.warn(`⚠️ ${warningMsg}`, {
            receivedAssetId: assetId,
            expectedYesAssetId: currentMarket.yesAssetId,
            expectedNoAssetId: currentMarket.noAssetId,
            currentMarketSlug: currentMarket.slug,
          });
          log(`[ORDERBOOK] ${warningMsg}`, LogSeverity.Warning);
        }
      });
      console.log(`📚 [useOrderBook] Listener registered, dispose function:`, typeof dispose);
      
      // 更新市场引用（先保存旧的 current 到 previous，然后更新 current）
      if (currentMarketRef.current) {
        previousMarketRef.current = {
          yesAssetId: currentMarketRef.current.yesAssetId,
          noAssetId: currentMarketRef.current.noAssetId,
        };
      }
      // currentMarketRef 已经在上面更新了
      
      // 初始化最后数据时间（如果市场切换了，重置为0）
      if (marketChanged) {
        lastDataTimeRef.current = { yes: 0, no: 0 };
      } else if (lastDataTimeRef.current.yes === 0 && lastDataTimeRef.current.no === 0) {
        // 首次设置，记录当前时间但不标记为已收到数据
        lastDataTimeRef.current = { yes: 0, no: 0 };
      }
      
      // 启动定期检查
      if (!checkIntervalRef.current) {
        checkIntervalRef.current = setInterval(() => {
          checkAndRetry('定期检查');
        }, RETRY_CONFIG.checkInterval);
      }
    } else {
      const warningMsg = `无法设置监听器 - exchange=${exchange ? '存在' : 'null'}, marketInfo=${marketInfo ? '存在' : 'null'}`;
      console.warn(`⚠️ useOrderBook: ${warningMsg}`);
      log(`[ORDERBOOK] ${warningMsg}`, LogSeverity.Warning);
      // 如果没有 exchange，清空订单簿
      setYesOrderBook({ asks: [], bids: [] });
      setNoOrderBook({ asks: [], bids: [] });
    }

    return () => {
      console.log(`📚 Cleaning up orderbook listener`);
      
      // 关键修复：先取消所有 throttle 的 pending 调用，防止旧数据被设置
      throttledSetYesOrderBook.cancel();
      throttledSetNoOrderBook.cancel();
      
      // 清理定时器
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
        checkIntervalRef.current = null;
      }
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current);
        retryTimeoutRef.current = null;
      }
      
      // 先取消监听器，防止新的数据进来
      dispose?.();
      
      // 关键修复：重置 Exchange 实例 ID，防止旧实例的数据被处理
      currentExchangeInstanceIdRef.current = null;
      
      // 然后清空订单簿（同步操作，不使用 throttle）
      setYesOrderBook({ asks: [], bids: [] });
      setNoOrderBook({ asks: [], bids: [] });
      
      // 重置状态
      setRetryCount(0);
      lastDataTimeRef.current = { yes: 0, no: 0 };
    };
  }, [exchange, marketInfo?.yesAssetId, marketInfo?.noAssetId]); // 使用 assetId 而不是 slug，确保市场真正变化时才重新注册监听器
  
  // 独立的检查 effect，在 exchange 和 marketInfo 准备好后开始检查
  useEffect(() => {
    if (!exchange || !marketInfo) {
      return;
    }
    
    // 检测市场切换
    const marketChanged = previousMarketRef.current && (
      previousMarketRef.current.yesAssetId !== marketInfo.yesAssetId ||
      previousMarketRef.current.noAssetId !== marketInfo.noAssetId
    );
    
    if (marketChanged) {
      log(`[ORDERBOOK] 市场切换完成，等待订单簿数据: ${marketInfo.slug}`, LogSeverity.Info);
      // 重置重试计数
      setRetryCount(0);
      lastDataTimeRef.current = { yes: 0, no: 0 };
    }
    
    // 延迟启动检查，给初始数据一些时间
    const initialDelay = setTimeout(() => {
      // 检查是否有数据
      const yesHasData = yesOrderBook.bids.length > 0 || yesOrderBook.asks.length > 0;
      const noHasData = noOrderBook.bids.length > 0 || noOrderBook.asks.length > 0;
      
      if (!yesHasData || !noHasData) {
        const reason = marketChanged ? '市场切换后' : '初始化后';
        log(`[ORDERBOOK] ${reason}检测到订单簿数据缺失，开始检查`, LogSeverity.Warning);
        checkAndRetry(reason);
      } else {
        log(`[ORDERBOOK] 订单簿数据正常`, LogSeverity.Info);
      }
      
      // 启动定期检查（如果还没有启动）
      if (!checkIntervalRef.current) {
        checkIntervalRef.current = setInterval(() => {
          checkAndRetry('定期检查');
        }, RETRY_CONFIG.checkInterval);
      }
    }, RETRY_CONFIG.dataTimeout);
    
    return () => {
      clearTimeout(initialDelay);
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
        checkIntervalRef.current = null;
      }
    };
  }, [exchange, marketInfo?.yesAssetId, marketInfo?.noAssetId]);
};

