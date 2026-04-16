// 挂单管理 Hook - 直接调用 polymarketClient

import { useState, useEffect, useCallback, useRef } from 'react';
import { polymarketClient } from '@/services/polymarket-client';
import { toast } from '@/hooks/use-toast';

export interface OpenOrder {
  id: string;
  status: string;
  owner: string;
  maker_address: string;
  market: string;
  asset_id: string;
  side: string;
  original_size: string;
  size_matched: string;
  price: string;
  associate_trades: string[];
  outcome: string;
  created_at: number;
  expiration: string;
  order_type: string;
}

export interface UsePolymarketOrdersReturn {
  orders: OpenOrder[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  cancelOrder: (orderId: string) => Promise<boolean>;
  cancelAllOrders: () => Promise<boolean>;
}

export function usePolymarketOrders(): UsePolymarketOrdersReturn {
  const [orders, setOrders] = useState<OpenOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // 请求锁，防止并发请求
  const isRefreshingRef = useRef(false);
  // 记录上次刷新时间
  const lastRefreshTimeRef = useRef<number>(0);
  const MIN_REFRESH_INTERVAL = 5000; // 最小刷新间隔 5 秒

  /**
   * 刷新挂单
   */
  const refresh = useCallback(async () => {
    // 如果正在刷新，跳过
    if (isRefreshingRef.current) {
      console.log('⏭️ usePolymarketOrders: Already refreshing, skipping...');
      return;
    }

    // 检查刷新间隔
    const now = Date.now();
    if (now - lastRefreshTimeRef.current < MIN_REFRESH_INTERVAL) {
      console.log('⏭️ usePolymarketOrders: Too soon to refresh, skipping...');
      return;
    }

    if (!polymarketClient.isReady()) {
      console.warn('⚠️ usePolymarketOrders: Client not ready');
      setError(null);
      setOrders([]);
      return;
    }

    isRefreshingRef.current = true;
    lastRefreshTimeRef.current = now;

    try {
      setIsLoading(true);
      setError(null);

      console.log('🔄 usePolymarketOrders: Refreshing open orders...');
      const rawOrders = await polymarketClient.getOpenOrders();
      console.log('📦 usePolymarketOrders: Raw orders received:', rawOrders);
      
      if (!Array.isArray(rawOrders)) {
        console.warn('⚠️ usePolymarketOrders: Raw orders is not an array:', typeof rawOrders);
        setOrders([]);
        return;
      }

      // 调试日志：打印前几个订单的详细信息
      if (rawOrders.length > 0) {
        console.log('📋 First few orders details:');
        rawOrders.slice(0, 3).forEach((order: any, index: number) => {
          console.log(`  Order ${index}:`, {
            keys: Object.keys(order),
            id: order.id,
            asset_id: order.asset_id,
            token_id: order.token_id,
            asset: order.asset,
            side: order.side,
            outcome: order.outcome,
            market: order.market,
          });
        });
      }

      console.log('✅ usePolymarketOrders: Formatted orders:', rawOrders.length);
      setOrders(rawOrders);
      
      // 订单列表更新后，触发仓位刷新事件（订单可能已成交）
      window.dispatchEvent(new CustomEvent('ordersRefreshed'));
    } catch (err) {
      console.error('❌ Error fetching open orders:', err);
      if (err instanceof Error) {
        // 网络错误不显示给用户
        if (err.message.includes('ERR_INSUFFICIENT_RESOURCES') || err.message.includes('Failed to fetch')) {
          console.warn('⚠️ Network error, will retry later');
          setError(null);
        } else {
          setError(err.message);
        }
      } else {
        setError('获取挂单失败');
      }
      setOrders([]);
    } finally {
      setIsLoading(false);
      isRefreshingRef.current = false;
    }
  }, []);

  /**
   * 取消单个订单
   */
  const cancelOrder = useCallback(async (orderId: string): Promise<boolean> => {
    if (!polymarketClient.isReady()) {
      console.warn('⚠️ usePolymarketOrders: Client not ready');
      toast({
        variant: 'destructive',
        title: '取消失败',
        description: '客户端未初始化，请先配置账号',
      });
      return false;
    }

    if (!orderId || orderId.trim() === '') {
      console.error('❌ usePolymarketOrders: OrderId is empty');
      toast({
        variant: 'destructive',
        title: '取消失败',
        description: '订单ID无效',
      });
      return false;
    }

    try {
      const success = await polymarketClient.cancelOrder(orderId);
      if (success) {
        toast({
          title: '取消成功',
          description: '订单已成功取消',
        });
        // 刷新列表
        await refresh();
      } else {
        toast({
          variant: 'destructive',
          title: '取消失败',
          description: '无法取消订单，请稍后重试',
        });
      }
      return success;
    } catch (err) {
      console.error('❌ Error canceling order:', err);
      toast({
        variant: 'destructive',
        title: '取消失败',
        description: err instanceof Error ? err.message : '取消订单时发生错误',
      });
      return false;
    }
  }, [refresh]);

  /**
   * 取消全部订单
   */
  const cancelAllOrders = useCallback(async (): Promise<boolean> => {
    if (!polymarketClient.isReady()) {
      console.warn('⚠️ usePolymarketOrders: Client not ready');
      toast({
        variant: 'destructive',
        title: '取消失败',
        description: '客户端未初始化，请先配置账号',
      });
      return false;
    }

    if (orders.length === 0) {
      toast({
        title: '提示',
        description: '没有需要取消的订单',
      });
      return true;
    }

    try {
      // 取消所有订单
      const cancelPromises = orders.map(order => polymarketClient.cancelOrder(order.id));
      const results = await Promise.all(cancelPromises);
      const successCount = results.filter(result => result === true).length;
      const allSuccess = results.every(result => result === true);
      
      if (allSuccess) {
        toast({
          title: '取消成功',
          description: `已成功取消 ${successCount} 个订单`,
        });
        // 刷新列表
        await refresh();
      } else {
        toast({
          variant: 'destructive',
          title: '部分取消失败',
          description: `成功取消 ${successCount}/${orders.length} 个订单`,
        });
        // 即使部分失败也刷新列表
        await refresh();
      }
      return allSuccess;
    } catch (err) {
      console.error('❌ Error canceling all orders:', err);
      toast({
        variant: 'destructive',
        title: '取消失败',
        description: err instanceof Error ? err.message : '取消订单时发生错误',
      });
      return false;
    }
  }, [orders, refresh]);

  /**
   * 初始加载和自动刷新
   */
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    
    // 初始加载（延迟一下，确保客户端已初始化）
    const initialTimeout = setTimeout(() => {
      if (polymarketClient.isReady()) {
        refresh();
      }
    }, 1500);
    
    // 监听客户端初始化事件
    const handleClientReady = () => {
      console.log('🔄 usePolymarketOrders: Client ready, refreshing orders...');
      setTimeout(() => {
        if (polymarketClient.isReady()) {
          refresh();
        }
      }, 500);
    };
    
    window.addEventListener('accountConfigUpdated', handleClientReady);
    
    // 每30秒刷新一次（仅在客户端就绪时）
    interval = setInterval(() => {
      if (polymarketClient.isReady() && !isRefreshingRef.current) {
        refresh();
      }
    }, 30000);
    
    return () => {
      clearTimeout(initialTimeout);
      if (interval) clearInterval(interval);
      window.removeEventListener('accountConfigUpdated', handleClientReady);
    };
  }, [refresh]);

  return {
    orders,
    isLoading,
    error,
    refresh,
    cancelOrder,
    cancelAllOrders,
  };
}

