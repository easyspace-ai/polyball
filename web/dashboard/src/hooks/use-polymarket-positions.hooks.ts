// 持仓管理 Hook - 直接调用 polymarketClient，支持 WebSocket 实时更新

import { useState, useEffect, useCallback, useRef } from 'react';
import { polymarketClient } from '@/services/polymarket-client';
import { positionsWebSocketService } from '@/services/positions-websocket-service';
import type { Position } from '@/types/polymarket-types';

export interface UsePolymarketPositionsReturn {
  positions: Position[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function usePolymarketPositions(): UsePolymarketPositionsReturn {
  const [positions, setPositions] = useState<Position[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // 请求锁，防止并发请求
  const isRefreshingRef = useRef(false);
  // AbortController 用于取消请求
  const abortControllerRef = useRef<AbortController | null>(null);
  // 记录上次刷新时间，避免频繁刷新
  const lastRefreshTimeRef = useRef<number>(0);
  const MIN_REFRESH_INTERVAL = 5000; // 最小刷新间隔 5 秒

  /**
   * 刷新持仓
   */
  const refresh = useCallback(async () => {
    // 如果正在刷新，跳过
    if (isRefreshingRef.current) {
      console.log('⏭️ usePolymarketPositions: Already refreshing, skipping...');
      return;
    }

    // 检查刷新间隔
    const now = Date.now();
    if (now - lastRefreshTimeRef.current < MIN_REFRESH_INTERVAL) {
      console.log('⏭️ usePolymarketPositions: Too soon to refresh, skipping...');
      return;
    }

    if (!polymarketClient.isReady()) {
      console.warn('⚠️ usePolymarketPositions: Client not ready');
      setError(null);
      setPositions([]);
      return;
    }

    // 取消之前的请求
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // 创建新的 AbortController
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    isRefreshingRef.current = true;
    lastRefreshTimeRef.current = now;

    try {
      setIsLoading(true);
      setError(null);

      console.log('🔄 usePolymarketPositions: Refreshing positions...');
      const rawPositions = await polymarketClient.getPositions(abortController.signal);
      
      // 检查是否已取消
      if (abortController.signal.aborted) {
        console.log('⏭️ usePolymarketPositions: Request was aborted');
        return;
      }
      
      console.log('📦 usePolymarketPositions: Raw positions received:', rawPositions);
      
      if (!Array.isArray(rawPositions)) {
        console.warn('⚠️ usePolymarketPositions: Raw positions is not an array:', typeof rawPositions);
        setPositions([]);
        setError(null);
        return;
      }

      if (rawPositions.length === 0) {
        console.log('ℹ️ usePolymarketPositions: No positions found');
        setPositions([]);
        setError(null);
        return;
      }

      // 转换格式
      const formattedPositions: Position[] = rawPositions.map((pos: any, index: number) => {
        // 尝试多种字段名来获取 tokenId
        const tokenId = pos.asset || pos.token_id || pos.asset_id || pos.tokenId || pos.assetId || pos.token || '';
        const marketId = pos.conditionId || pos.condition_id || pos.market_id || pos.marketId || '';
        const size = parseFloat(pos.size || pos.quantity || pos.amount || '0');
        const price = parseFloat(pos.avgPrice || pos.avg_price || pos.price || pos.entry_price || pos.entryPrice || pos.curPrice || pos.currentPrice || '0');
        
        // 调试日志：打印原始数据的前几个字段
        if (index < 3) {
          console.log(`📦 Position ${index} raw data:`, {
            keys: Object.keys(pos),
            asset: pos.asset,
            token_id: pos.token_id,
            asset_id: pos.asset_id,
            tokenId: pos.tokenId,
            extractedTokenId: tokenId?.substring(0, 20) + '...',
            conditionId: pos.conditionId,
            condition_id: pos.condition_id,
            market_id: pos.market_id,
            outcome: pos.outcome,
            side: pos.side,
          });
        }
        
        return {
          id: pos.id || `${marketId}-${tokenId}` || `pos-${index}`,
          marketId: marketId || '',
          tokenId: tokenId || '',
          outcome: pos.outcome || pos.side || '',
          entryPrice: price,
          size: size,
          timestamp: new Date(pos.timestamp || pos.created_at || pos.createdAt || Date.now()),
          status: (pos.status || 'OPEN') as any,
          currentValue: parseFloat(pos.currentValue || pos.current_value || '0'),
          cashPnl: parseFloat(pos.cashPnl || pos.cash_pnl || pos.pnl || '0'),
          percentPnl: parseFloat(pos.percentPnl || pos.percent_pnl || pos.pnl_percent || '0'),
        };
      });

      console.log('✅ usePolymarketPositions: Formatted positions:', formattedPositions.length);
      setPositions(formattedPositions);
    } catch (err) {
      // 如果请求被取消，不更新错误状态
      if (abortController.signal.aborted) {
        console.log('⏭️ usePolymarketPositions: Request was aborted');
        return;
      }
      
      console.error('❌ Error fetching positions:', err);
      if (err instanceof Error) {
        // 网络错误不显示给用户，只记录日志
        if (err.message.includes('ERR_INSUFFICIENT_RESOURCES') || err.message.includes('Failed to fetch')) {
          console.warn('⚠️ Network error, will retry later');
          setError(null);
        } else {
          setError(err.message);
        }
      } else {
        setError('获取持仓失败');
      }
      setPositions([]);
    } finally {
      setIsLoading(false);
      isRefreshingRef.current = false;
    }
  }, []);

  /**
   * 初始加载和自动刷新（支持 WebSocket 实时更新）
   */
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    let checkInterval: NodeJS.Timeout | null = null;
    let wsConnected = false;
    
    // WebSocket 仓位更新回调
    const handlePositionsUpdate = (newPositions: Position[]) => {
      console.log('📦 WebSocket positions update received:', newPositions.length);
      
      // 转换格式（与服务端返回的格式一致）
      const formattedPositions: Position[] = newPositions.map((pos: any, index: number) => {
        const tokenId = pos.asset || pos.token_id || pos.asset_id || pos.tokenId || pos.assetId || pos.token || '';
        const marketId = pos.conditionId || pos.condition_id || pos.market_id || pos.marketId || '';
        const size = parseFloat(pos.size || pos.quantity || pos.amount || '0');
        const price = parseFloat(pos.avgPrice || pos.avg_price || pos.price || pos.entry_price || pos.entryPrice || pos.curPrice || pos.currentPrice || '0');
        
        return {
          id: pos.id || `${marketId}-${tokenId}` || `pos-${index}`,
          marketId: marketId || '',
          tokenId: tokenId || '',
          outcome: pos.outcome || pos.side || '',
          entryPrice: price,
          size: size,
          timestamp: new Date(pos.timestamp || pos.created_at || pos.createdAt || Date.now()),
          status: (pos.status || 'OPEN') as any,
          currentValue: parseFloat(pos.currentValue || pos.current_value || '0'),
          cashPnl: parseFloat(pos.cashPnl || pos.cash_pnl || pos.pnl || '0'),
          percentPnl: parseFloat(pos.percentPnl || pos.percent_pnl || pos.pnl_percent || '0'),
        };
      });
      
      setPositions(formattedPositions);
      setIsLoading(false);
      setError(null);
    };
    
    // 连接 WebSocket（如果客户端已就绪）
    const connectWebSocket = async () => {
      if (!polymarketClient.isReady()) {
        return;
      }
      
      try {
        await positionsWebSocketService.connect({
          onPositionsUpdate: handlePositionsUpdate,
          onConnected: () => {
            console.log('✅ Positions WebSocket connected');
            wsConnected = true;
            setIsLoading(false);
            setError(null);
          },
          onDisconnected: () => {
            console.log('⚠️ Positions WebSocket disconnected');
            wsConnected = false;
          },
          onError: (error) => {
            console.error('❌ Positions WebSocket error:', error);
            wsConnected = false;
            // WebSocket 错误时，回退到 HTTP 轮询
            setError(null); // 不显示错误，因为会回退到 HTTP
          },
        });
      } catch (error) {
        console.warn('⚠️ Failed to connect Positions WebSocket, falling back to HTTP polling:', error);
        wsConnected = false;
        // WebSocket 连接失败时，回退到 HTTP 轮询
      }
    };
    
    // 初始加载（延迟一下，确保客户端已初始化）
    const initialTimeout = setTimeout(() => {
      if (polymarketClient.isReady()) {
        // 优先尝试 WebSocket 连接
        connectWebSocket().then(() => {
          // 如果 WebSocket 连接失败，回退到 HTTP 刷新
          if (!wsConnected) {
            refresh();
          }
        });
      }
    }, 1000);
    
    // 监听客户端初始化事件
    const handleClientReady = () => {
      console.log('🔄 usePolymarketPositions: Client ready, refreshing positions...');
      // 延迟刷新，避免立即触发
      setTimeout(() => {
        if (polymarketClient.isReady()) {
          refresh();
        }
      }, 500);
    };
    
    window.addEventListener('accountConfigUpdated', handleClientReady);
    
    // 监听订单成交事件，立即刷新仓位
    const handleOrderFilled = () => {
      console.log('🔄 usePolymarketPositions: Order filled, refreshing positions...');
      if (wsConnected) {
        // WebSocket 已连接，通过 WebSocket 请求立即刷新
        positionsWebSocketService.requestRefresh();
      } else {
        // WebSocket 未连接，使用 HTTP 刷新
        setTimeout(() => {
          if (polymarketClient.isReady() && !isRefreshingRef.current) {
            refresh();
          }
        }, 1000);
      }
    };
    
    // 监听订单提交事件，延迟刷新仓位（订单可能立即成交）
    const handleOrderPlaced = () => {
      console.log('🔄 usePolymarketPositions: Order placed, will refresh positions...');
      if (wsConnected) {
        // WebSocket 已连接，延迟后通过 WebSocket 请求刷新
        setTimeout(() => {
          positionsWebSocketService.requestRefresh();
        }, 2000);
      } else {
        // WebSocket 未连接，使用 HTTP 刷新
        setTimeout(() => {
          if (polymarketClient.isReady() && !isRefreshingRef.current) {
            refresh();
          }
        }, 2000);
      }
    };
    
    // 监听订单列表刷新事件（订单可能已成交）
    const handleOrdersRefreshed = () => {
      console.log('🔄 usePolymarketPositions: Orders refreshed, will refresh positions...');
      if (wsConnected) {
        // WebSocket 已连接，延迟后通过 WebSocket 请求刷新
        setTimeout(() => {
          positionsWebSocketService.requestRefresh();
        }, 1500);
      } else {
        // WebSocket 未连接，使用 HTTP 刷新
        setTimeout(() => {
          if (polymarketClient.isReady() && !isRefreshingRef.current) {
            refresh();
          }
        }, 1500);
      }
    };
    
    window.addEventListener('orderFilled', handleOrderFilled);
    window.addEventListener('orderPlaced', handleOrderPlaced);
    window.addEventListener('ordersRefreshed', handleOrdersRefreshed);
    
    // 每10秒刷新一次（仅在客户端就绪且 WebSocket 未连接时）- WebSocket 连接时不需要 HTTP 轮询
    interval = setInterval(() => {
      if (polymarketClient.isReady() && !isRefreshingRef.current && !wsConnected) {
        refresh();
      }
    }, 10000);
    
    // 定期检查客户端状态（每10秒检查一次，避免太频繁）
    checkInterval = setInterval(() => {
      if (polymarketClient.isReady() && !isRefreshingRef.current && positions.length === 0 && !isLoading) {
        // 只有在距离上次刷新超过 10 秒时才刷新
        const now = Date.now();
        if (now - lastRefreshTimeRef.current > 10000) {
          refresh();
        }
      }
    }, 10000);
    
    return () => {
      clearTimeout(initialTimeout);
      if (interval) clearInterval(interval);
      if (checkInterval) clearInterval(checkInterval);
      window.removeEventListener('accountConfigUpdated', handleClientReady);
      window.removeEventListener('orderFilled', handleOrderFilled);
      window.removeEventListener('orderPlaced', handleOrderPlaced);
      window.removeEventListener('ordersRefreshed', handleOrdersRefreshed);
      // 断开 WebSocket 连接
      positionsWebSocketService.disconnect();
      // 取消进行中的请求
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [refresh]); // 移除 positions.length 和 isLoading 依赖，避免频繁重建

  return {
    positions,
    isLoading,
    error,
    refresh,
  };
}

