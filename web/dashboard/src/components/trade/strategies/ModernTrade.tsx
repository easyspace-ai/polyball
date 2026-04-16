import { useState, useEffect, useRef } from 'react';
import { useAtomValue } from 'jotai';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TrendingUp, TrendingDown, Plus, Minus } from 'lucide-react';
import { toast } from 'react-toastify';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { websocketService } from '@/services/websocket-service';
import { polymarketClient } from '@/services/polymarket-client';
import { OrderType, Side } from '@/types/polymarket-types';
import { loadAccountConfig } from '@/services/storage-service';
import { formatPriceAsCents } from '@/utils/price-formatter';
import { usePolymarketPositions } from '@/hooks/use-polymarket-positions.hooks';
import { usePolymarketOrders } from '@/hooks/use-polymarket-orders.hooks';
import type { TokenPrice } from '@/types/polymarket-types';
import { balanceAtom } from '@/app-state';
import { appSettingsAtom } from '@/app-settings';
import { soundAtom } from '@/atoms/app.atoms';
import { playErrorSound, playAlertSound } from '@/utils/sounds';
import { validateOrder } from '@/utils/order-validation.utils';
import { OrderSide as TradingOrderSide, OrderType as TradingOrderType } from '@/types/trading-types';
import { aioTradesSizesAtom } from '@/hooks/trade/use-aio-trade.hooks';

type TradeSide = 'BUY' | 'SELL';
type Direction = 'yes' | 'no';
type OrderTypeOption = 'LIMIT' | 'MARKET';

export const ModernTradeComponent = () => {
  const [tradeSide, setTradeSide] = useState<TradeSide>('BUY');
  const [direction, setDirection] = useState<Direction>('yes');
  const [orderType, setOrderType] = useState<OrderTypeOption>('LIMIT');
  const [limitPrice, setLimitPrice] = useState<string>('');
  const [shares, setShares] = useState<string>('0');
  const [setExpiration, setSetExpiration] = useState(false);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [isClientReady, setIsClientReady] = useState(false);
  // 进度条状态：key 为订单标识，value 为进度百分比 (0-100)
  const [orderProgress, setOrderProgress] = useState<Record<string, number>>({});
  const [yesPrice, setYesPrice] = useState<TokenPrice | null>(null);
  const [noPrice, setNoPrice] = useState<TokenPrice | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  const { marketInfo, currentCycle } = useMarketConfigContext();
  const { positions, refresh: refreshPositions } = usePolymarketPositions();
  const { orders, cancelOrder } = usePolymarketOrders();
  const balance = useAtomValue(balanceAtom);
  const soundEnabled = useAtomValue(soundAtom);
  const settings = useAtomValue(appSettingsAtom);
  const aioTradesSizes = useAtomValue(aioTradesSizesAtom);
  
  // 用于防止重复播放声音
  const lastAlertTimeRef = useRef<number>(0);
  const ALERT_COOLDOWN = 3000; // 3秒内不重复播放

  // 检查客户端是否已初始化
  useEffect(() => {
    const checkClientStatus = () => {
      const config = loadAccountConfig();
      const isReady = config && polymarketClient.isReady();
      setIsClientReady(isReady);
      return isReady;
    };

    const tryAutoInit = async () => {
      if (checkClientStatus()) return;

      const config = loadAccountConfig();
      if (config && config.privateKey && config.funderAddress) {
        try {
          // 不传 config，让 initialize 内部使用 loadDecryptedAccountConfig 自动解密
          await polymarketClient.initialize();
          setIsClientReady(polymarketClient.isReady());
        } catch (error) {
          console.warn('⚠️ 自动初始化失败:', error);
          setIsClientReady(false);
        }
      }
    };

    checkClientStatus();
    const initTimer = setTimeout(tryAutoInit, 500);
    const interval = setInterval(() => {
      if (!checkClientStatus()) {
        tryAutoInit();
      }
    }, 2000);

    const handleCustomStorageChange = () => {
      checkClientStatus();
      tryAutoInit();
    };
    window.addEventListener('accountConfigUpdated', handleCustomStorageChange);

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      window.removeEventListener('accountConfigUpdated', handleCustomStorageChange);
    };
  }, []);

  // 从 websocketService 获取实时价格（不管理连接，由 exchange 统一管理）
  useEffect(() => {
    if (!marketInfo) return;

    // 获取初始价格
    const updatePrices = () => {
      const prices = websocketService.getPrices();
      if (prices.yesPrice) setYesPrice(prices.yesPrice);
      if (prices.noPrice) setNoPrice(prices.noPrice);
      setIsConnected(websocketService.isConnected());
    };

    // 立即获取一次
    updatePrices();

    // 定期更新价格（WebSocket 由 exchange 管理，这里只读取）
    const interval = setInterval(updatePrices, 500);

    // 注意：这里不调用 disconnect，因为 WebSocket 由 exchange 统一管理
    // 如果组件卸载，只停止轮询，不断开连接
    return () => {
      clearInterval(interval);
    };
  }, [marketInfo]);

  // 获取当前价格（根据买卖方向选择合适的价格）
  const getCurrentPrice = () => {
    if (tradeSide === 'BUY') {
      // 买入：使用卖价（bestAsk）
      return direction === 'yes' ? yesPrice?.bestAsk : noPrice?.bestAsk;
    } else {
      // 卖出：使用买价（bestBid）
      return direction === 'yes' ? yesPrice?.bestBid : noPrice?.bestBid;
    }
  };
  const currentPrice = getCurrentPrice();

  // 初始化限价价格
  const [shouldAutoUpdatePrice, setShouldAutoUpdatePrice] = useState(true);
  
  useEffect(() => {
    if (orderType === 'LIMIT' && currentPrice && shouldAutoUpdatePrice) {
      // 如果是买入，应用价格偏移
      let priceToUse = currentPrice;
      if (tradeSide === 'BUY') {
        const offset = (settings.trading.normalBuyPriceOffset ?? 5) / 100;
        priceToUse = Math.min(0.99, currentPrice + offset); // 确保不超过99美分（0.99）
      }
      setLimitPrice(formatPriceAsCents(priceToUse));
    }
  }, [orderType, tradeSide, direction, currentPrice, shouldAutoUpdatePrice, settings.trading.normalBuyPriceOffset]);

  // 当用户手动修改价格时，停止自动更新
  const handleLimitPriceChange = (value: string) => {
    // 如果是买入，限制最大值为99美分
    if (tradeSide === 'BUY' && value) {
      const numValue = parseFloat(value);
      if (!isNaN(numValue) && numValue > 99) {
        value = '99';
      }
    }
    setLimitPrice(value);
    setShouldAutoUpdatePrice(false);
  };

  // 切换买卖方向或订单类型时，重新启用自动更新
  useEffect(() => {
    setShouldAutoUpdatePrice(true);
  }, [tradeSide, orderType, direction]);

  // 价格提醒：当周期倒计时 <= 5分钟且价格在 75-90 之间时播放声音
  // 定期检查价格提醒（每秒检查一次，确保倒计时实时更新）
  useEffect(() => {
    if (!soundEnabled || !currentCycle) return;

    const interval = setInterval(() => {
      // 实时计算倒计时（秒）
      const now = Date.now();
      const endTime = currentCycle.endTime.getTime();
      const timeRemaining = Math.max(0, Math.floor((endTime - now) / 1000));
      
      // 检查倒计时是否 <= 5分钟（300秒）
      const isLastFiveMinutes = timeRemaining > 0 && timeRemaining <= 300;
      
      if (!isLastFiveMinutes) return;

      // 检查价格是否在 75-90 之间（0.75-0.90）
      const checkPrice = (price: number | undefined): boolean => {
        if (!price) return false;
        return price >= 0.75 && price <= 0.90;
      };

      // 检查 yes 和 no 的价格
      const yesPriceInRange = checkPrice(yesPrice?.bestAsk) || checkPrice(yesPrice?.bestBid);
      const noPriceInRange = checkPrice(noPrice?.bestAsk) || checkPrice(noPrice?.bestBid);

      if (yesPriceInRange || noPriceInRange) {
        // 防止重复播放（3秒内只播放一次）
        if (Date.now() - lastAlertTimeRef.current >= ALERT_COOLDOWN) {
          lastAlertTimeRef.current = Date.now();
          playAlertSound();
          console.log(`🔔 价格提醒: 周期倒计时 ${timeRemaining}秒, 价格在 75-90 区间`);
        }
      }
    }, 1000); // 每秒检查一次

    return () => clearInterval(interval);
  }, [soundEnabled, currentCycle?.endTime, yesPrice?.bestAsk, yesPrice?.bestBid, noPrice?.bestAsk, noPrice?.bestBid]);

  // 计算总成本和预期收益
  const price = orderType === 'MARKET' ? (currentPrice || 0) : parseFloat(limitPrice || '0') / 100;
  const sharesNum = parseFloat(shares || '0');
  
  const totalCost = price * sharesNum;
  const toWin = tradeSide === 'BUY' 
    ? (1 - price) * sharesNum  // 买入：如果价格涨到1，收益
    : price * sharesNum;       // 卖出：直接获得的价格 × 数量

  // 调整限价价格
  const adjustLimitPrice = (delta: number) => {
    const current = parseFloat(limitPrice || '0');
    const newPrice = Math.max(0, Math.min(100, current + delta));
    setLimitPrice(newPrice.toFixed(0));
    setShouldAutoUpdatePrice(false);
  };

  // 快速买入函数：根据 size 和方向直接买入
  const handleQuickBuy = (size: number, buyDirection: 'yes' | 'no') => {
    if (!marketInfo) {
      toast.error('市场信息未加载，请稍候重试');
      return;
    }

    if (!isClientReady) {
      toast.error('请先在账号设置中配置并初始化客户端');
      return;
    }

    // 获取当前价格
    const currentPrice = buyDirection === 'yes' 
      ? (yesPrice?.bestAsk || 0)
      : (noPrice?.bestAsk || 0);

    if (!currentPrice || currentPrice <= 0) {
      toast.error('卖价数据未就绪，请等待价格更新');
      return;
    }

    // 计算买入价格（当前价 + 偏移值）
    const offset = (settings.trading.normalBuyPriceOffset ?? 5) / 100;
    const orderPrice = Math.min(0.99, currentPrice + offset);

    // 直接使用配置的 size，不做任何计算
    if (size <= 0) {
      toast.error('数量无效');
      return;
    }

    // 创建订单唯一标识（使用方向和size，这样同一个按钮的多次点击会更新同一个进度条）
    const orderId = `${buyDirection === 'yes' ? 'yes' : 'no'}-${size}`;
    
    // 初始化进度
    setOrderProgress(prev => ({ ...prev, [orderId]: 0 }));

    // 异步执行，不阻塞界面
    (async () => {
      try {
        const tokenId = buyDirection === 'yes' ? marketInfo.yesAssetId : marketInfo.noAssetId;
        const tokenName = buyDirection === 'yes' ? 'Up' : 'Down';
        
        // 更新进度：验证中
        setOrderProgress(prev => ({ ...prev, [orderId]: 30 }));

        // 构建订单
        const testOrder = {
          symbol: marketInfo.slug,
          side: TradingOrderSide.Buy,
          type: TradingOrderType.Limit,
          price: orderPrice,
          amount: size, // 直接使用配置的 size
          tokenId: tokenId,
        };

        // 验证订单：快速买入不受最小size和最小金额限制
        const validationError = validateOrder(
          testOrder,
          0, // 不受最小金额限制
          0, // 不受最小size限制
          0  // 不受市价单最小金额限制
        );
        if (validationError) {
          toast.error(validationError);
          setOrderProgress(prev => {
            const newProgress = { ...prev };
            delete newProgress[orderId];
            return newProgress;
          });
          return;
        }

        // 更新进度：提交中
        setOrderProgress(prev => ({ ...prev, [orderId]: 60 }));

        // 下单：直接使用配置的 size
        const result = await polymarketClient.placeOrder({
          tokenId,
          price: orderPrice,
          size: size, // 直接使用配置的 size，不做任何调整
          side: Side.BUY,
          orderType: OrderType.GTC, // 限价单使用 GTC
        });

        if (result.success) {
          // 更新进度：完成
          setOrderProgress(prev => ({ ...prev, [orderId]: 100 }));
          // 1秒后清除进度条
          setTimeout(() => {
            setOrderProgress(prev => {
              const newProgress = { ...prev };
              delete newProgress[orderId];
              return newProgress;
            });
          }, 1000);
        } else {
          toast.error(`❌ 订单失败: ${result.errorMsg || '未知错误'}`);
          if (soundEnabled) {
            playErrorSound();
          }
          setOrderProgress(prev => {
            const newProgress = { ...prev };
            delete newProgress[orderId];
            return newProgress;
          });
        }
      } catch (error) {
        console.error('❌ 下单异常', error);
        toast.error(error instanceof Error ? error.message : '未知错误，请稍后重试');
        if (soundEnabled) {
          playErrorSound();
        }
        setOrderProgress(prev => {
          const newProgress = { ...prev };
          delete newProgress[orderId];
          return newProgress;
        });
      }
    })();
  };

  // 一键平仓函数：取消挂单并市价卖出仓位
  const handleClosePosition = async (direction: 'yes' | 'no') => {
    if (!marketInfo) {
      toast.error('市场信息未加载，请稍候重试');
      return;
    }

    if (!isClientReady) {
      toast.error('请先在账号设置中配置并初始化客户端');
      return;
    }

    const tokenId = direction === 'yes' ? marketInfo.yesAssetId : marketInfo.noAssetId;
    const tokenName = direction === 'yes' ? 'Up' : 'Down';
    
    // 创建订单唯一标识
    const orderId = `close-${direction}`;
    
    // 初始化进度
    setOrderProgress(prev => ({ ...prev, [orderId]: 0 }));

    // 异步执行，不阻塞界面
    (async () => {
      try {
        // 更新进度：获取仓位和订单
        setOrderProgress(prev => ({ ...prev, [orderId]: 10 }));

        // 先刷新仓位数据，确保获取最新数据
        await refreshPositions();

        // 获取当前币种的仓位
        // 调试日志：打印匹配信息
        console.log('🔍 平仓调试信息:', {
          direction,
          tokenId,
          tokenIdLength: tokenId?.length,
          positionsCount: positions.length,
          allPositionTokenIds: positions.map(p => ({
            tokenId: p.tokenId,
            tokenIdLength: p.tokenId?.length,
            size: p.size,
            outcome: p.outcome,
          })),
        });

        // 尝试多种匹配方式
        let position = positions.find(p => p.tokenId === tokenId);
        
        // 如果直接匹配失败，尝试不区分大小写匹配
        if (!position) {
          position = positions.find(p => 
            p.tokenId?.toLowerCase() === tokenId?.toLowerCase()
          );
        }
        
        // 如果还是失败，尝试通过 outcome 匹配（yes/no）
        if (!position && positions.length > 0) {
          const expectedOutcome = direction === 'yes' ? 'yes' : 'no';
          position = positions.find(p => 
            p.outcome?.toLowerCase() === expectedOutcome ||
            p.outcome?.toLowerCase() === direction
          );
        }

        const positionSize = position?.size || 0;

        // 获取当前币种的所有挂单
        const symbolOrders = orders.filter(order => {
          const orderAssetId = order.asset_id || '';
          return orderAssetId === tokenId || 
                 orderAssetId?.toLowerCase() === tokenId?.toLowerCase();
        });

        console.log('🔍 平仓匹配结果:', {
          positionFound: !!position,
          positionSize,
          positionTokenId: position?.tokenId,
          ordersCount: symbolOrders.length,
          orderAssetIds: symbolOrders.map(o => o.asset_id),
        });

        // 如果没有仓位也没有挂单，直接返回
        if (positionSize <= 0 && symbolOrders.length === 0) {
          toast.error(`当前没有 ${tokenName} 持仓和挂单`);
          setOrderProgress(prev => {
            const newProgress = { ...prev };
            delete newProgress[orderId];
            return newProgress;
          });
          return;
        }

        // 更新进度：取消挂单
        setOrderProgress(prev => ({ ...prev, [orderId]: 30 }));

        // 取消所有对应币种的挂单
        if (symbolOrders.length > 0) {
          const cancelPromises = symbolOrders.map(order => cancelOrder(order.id));
          const cancelResults = await Promise.all(cancelPromises);
          const successCount = cancelResults.filter(result => result === true).length;
          
          if (successCount < symbolOrders.length) {
            console.warn(`部分订单取消失败: ${successCount}/${symbolOrders.length}`);
          }
        }

        // 更新进度：准备卖出
        setOrderProgress(prev => ({ ...prev, [orderId]: 60 }));

        // 如果有仓位，市价卖出
        if (positionSize > 0) {
          // 获取当前买价（卖出时使用买价）
          const currentPrice = direction === 'yes' 
            ? (yesPrice?.bestBid || 0)
            : (noPrice?.bestBid || 0);

          if (!currentPrice || currentPrice <= 0) {
            toast.error('买价数据未就绪，请等待价格更新');
            setOrderProgress(prev => {
              const newProgress = { ...prev };
              delete newProgress[orderId];
              return newProgress;
            });
            return;
          }

          // 市价卖出（使用 FAK 订单类型）
          const result = await polymarketClient.placeOrder({
            tokenId,
            price: currentPrice,
            size: positionSize,
            side: Side.SELL,
            orderType: OrderType.FAK, // 市价单
          });

          if (result.success) {
            // 更新进度：完成
            setOrderProgress(prev => ({ ...prev, [orderId]: 100 }));
            // 1秒后清除进度条
            setTimeout(() => {
              setOrderProgress(prev => {
                const newProgress = { ...prev };
                delete newProgress[orderId];
                return newProgress;
              });
            }, 1000);
          } else {
            toast.error(`❌ 平仓失败: ${result.errorMsg || '未知错误'}`);
            if (soundEnabled) {
              playErrorSound();
            }
            setOrderProgress(prev => {
              const newProgress = { ...prev };
              delete newProgress[orderId];
              return newProgress;
            });
          }
        } else {
          // 只有挂单，没有仓位，取消挂单后完成
          setOrderProgress(prev => ({ ...prev, [orderId]: 100 }));
          setTimeout(() => {
            setOrderProgress(prev => {
              const newProgress = { ...prev };
              delete newProgress[orderId];
              return newProgress;
            });
          }, 1000);
        }
      } catch (error) {
        console.error('❌ 平仓异常', error);
        toast.error(error instanceof Error ? error.message : '未知错误，请稍后重试');
        if (soundEnabled) {
          playErrorSound();
        }
        setOrderProgress(prev => {
          const newProgress = { ...prev };
          delete newProgress[orderId];
          return newProgress;
        });
      }
    })();
  };

  // 下单
  const handlePlaceOrder = async () => {
    if (!marketInfo) {
      toast.error('市场信息未加载，请稍候重试');
      return;
    }

    if (!isClientReady) {
      toast.error('请先在账号设置中配置并初始化客户端');
      return;
    }

    if (orderType === 'LIMIT' && (!limitPrice || parseFloat(limitPrice) <= 0)) {
      toast.error('请输入有效的限价');
      return;
    }

    if (!shares || parseFloat(shares) <= 0) {
      toast.error('请输入有效的数量（大于0）');
      return;
    }

    const sharesNum = parseFloat(shares || '0');

    // 卖出前检查持仓余额
    if (tradeSide === 'SELL') {
      const tokenId = direction === 'yes' ? marketInfo.yesAssetId : marketInfo.noAssetId;
      const position = positions.find(p => p.tokenId === tokenId);
      const availableShares = position?.size || 0;
      
      if (availableShares < sharesNum) {
        toast.error(`您当前持有 ${availableShares.toFixed(2)} 份，无法卖出 ${sharesNum.toFixed(2)} 份`);
        return;
      }

      if (availableShares === 0) {
        toast.error(`您当前没有 ${direction === 'yes' ? '看涨' : '看跌'} 持仓，无法卖出`);
        return;
      }
    }

    if (orderType === 'MARKET') {
      const marketPrice = getCurrentPrice();
      if (!marketPrice || marketPrice <= 0) {
        const priceType = tradeSide === 'BUY' ? '卖价' : '买价';
        toast.error(`${priceType}数据未就绪，请等待价格更新`);
        return;
      }
    }

    setIsPlacingOrder(true);

    try {
      const tokenId = direction === 'yes' ? marketInfo.yesAssetId : marketInfo.noAssetId;
      const tokenName = direction === 'yes' ? 'Up' : 'Down';
      
      // 确定订单价格
      // 普通交易模式：限价单默认使用当前卖一/买一价格（可以理解成市价）
      // 如果用户手动修改了限价，则使用用户输入的价格
      let orderPrice: number;
      if (orderType === 'MARKET') {
        orderPrice = getCurrentPrice() || 0;
      } else {
        // 限价单：优先使用用户输入的限价，如果无效则使用当前价格
        const userLimitPrice = parseFloat(limitPrice || '0') / 100;
        if (limitPrice && userLimitPrice > 0 && userLimitPrice <= 1) {
          // 用户手动输入了限价，使用用户输入的价格
          // 如果是买入，限制最大为99美分（0.99）
          if (tradeSide === 'BUY') {
            orderPrice = Math.min(0.99, userLimitPrice);
          } else {
            orderPrice = userLimitPrice;
          }
        } else {
          // 使用当前价格，如果是买入则加上配置的偏移值
          const currentPrice = getCurrentPrice() || 0;
          if (tradeSide === 'BUY' && currentPrice > 0) {
            // 买入时：当前价 + 偏移值（美分转成小数）
            const offset = (settings.trading.normalBuyPriceOffset ?? 5) / 100;
            orderPrice = Math.min(0.99, currentPrice + offset); // 确保不超过99美分（0.99）
          } else {
            orderPrice = currentPrice;
          }
        }
      }

      // 确定订单类型
      const clobOrderType = orderType === 'MARKET' 
        ? OrderType.FAK  // 市价单使用 FAK
        : OrderType.GTC; // 限价单使用 GTC（挂单）

      // 验证订单（构建订单选项进行验证）
      const testOrder = {
        symbol: marketInfo.slug,
        side: tradeSide === 'BUY' ? TradingOrderSide.Buy : TradingOrderSide.Sell,
        type: orderType === 'MARKET' ? TradingOrderType.Market : TradingOrderType.Limit,
        price: orderPrice,
        amount: sharesNum,
        tokenId: tokenId,
      };

      // 普通交易模式验证：不受最小size 5的限制，只要总金额不小于 1.2 即可下单
      // 将 minLimitOrderSize 设置为 0，以移除最小数量限制
      // 市价单不受任何金额限制，将 minOrderValueUSD 和 minMarketOrderValueUSD 都设置为 0
      const validationError = validateOrder(
        testOrder,
        orderType === 'MARKET' ? 0 : (settings.trading.minOrderValueUSD ?? 1.2), // 市价单不受1.2 USD限制
        0, // 普通交易模式不受最小size限制
        orderType === 'MARKET' ? 0 : (settings.trading.minMarketOrderValueUSD ?? 1.0) // 市价单不受1美金限制
      );
      if (validationError) {
        toast.error(validationError);
        setIsPlacingOrder(false);
        return;
      }

      const result = await polymarketClient.placeOrder({
        tokenId,
        price: orderPrice,
        size: sharesNum,
        side: tradeSide === 'BUY' ? Side.BUY : Side.SELL,
        orderType: clobOrderType,
      });

      if (result.success) {
        toast.success(`✅ ${tokenName} ${tradeSide === 'BUY' ? '买入' : '卖出'}订单已成功提交`);
        
        // 清空输入
        setShares('0');
        if (orderType === 'LIMIT') {
          setLimitPrice('');
        }
      } else {
        toast.error(`❌ 订单失败: ${result.errorMsg || '未知错误'}`);
        if (soundEnabled) {
          playErrorSound();
        }
      }
    } catch (error) {
      console.error('❌ 下单异常', error);
      toast.error(error instanceof Error ? error.message : '未知错误，请稍后重试');
      if (soundEnabled) {
        playErrorSound();
      }
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const canPlaceOrder = isClientReady && 
    (orderType === 'MARKET' ? getCurrentPrice() : limitPrice) && 
    shares && 
    parseFloat(shares) > 0 &&
    isConnected;

  // 获取当前方向的价格显示（用于限价输入等）
  const getDirectionPrice = () => {
    if (direction === 'yes' && yesPrice) {
      return tradeSide === 'BUY' 
        ? formatPriceAsCents(yesPrice.bestAsk) 
        : formatPriceAsCents(yesPrice.bestBid);
    } else if (direction === 'no' && noPrice) {
      return tradeSide === 'BUY' 
        ? formatPriceAsCents(noPrice.bestAsk) 
        : formatPriceAsCents(noPrice.bestBid);
    }
    return '--';
  };

  // 获取 Up (YES) 的价格显示
  const getYesPrice = () => {
    if (!yesPrice) return '--';
    return tradeSide === 'BUY' 
      ? formatPriceAsCents(yesPrice.bestAsk) 
      : formatPriceAsCents(yesPrice.bestBid);
  };

  // 获取 Down (NO) 的价格显示
  const getNoPrice = () => {
    if (!noPrice) return '--';
    return tradeSide === 'BUY' 
      ? formatPriceAsCents(noPrice.bestAsk) 
      : formatPriceAsCents(noPrice.bestBid);
  };

  // 格式化余额显示（转换为 M/K/B 单位或千位分隔符）
  const formatBalance = (amount: number): string => {
    if (amount === 0) return '$0';
    
    // 大于等于 10 亿
    if (amount >= 1_000_000_000) {
      return `$${(amount / 1_000_000_000).toFixed(2)}B`;
    }
    
    // 大于等于 100 万
    if (amount >= 1_000_000) {
      return `$${(amount / 1_000_000).toFixed(2)}M`;
    }
    
    // 大于等于 1 千
    if (amount >= 1_000) {
      return `$${(amount / 1_000).toFixed(2)}K`;
    }
    
    // 小于 1 千，使用千位分隔符
    return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  return (
    <div className="px-2 py-2 text-xs h-full flex flex-col space-y-1.5">
      {/* Buy/Sell 标签页 */}
      <div className="flex items-center gap-1 border-b border-border pb-1">
        <button
          onClick={() => setTradeSide('BUY')}
          className={`flex-1 py-1 text-xs font-medium transition-all border-b-2 ${
            tradeSide === 'BUY'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          买入
        </button>
        <button
          onClick={() => setTradeSide('SELL')}
          className={`flex-1 py-1 text-xs font-medium transition-all border-b-2 ${
            tradeSide === 'SELL'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          卖出
        </button>
        <div className="ml-auto">
          <Select value={orderType} onValueChange={(value) => setOrderType(value as OrderTypeOption)}>
            <SelectTrigger className="w-16 h-6 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="LIMIT">限价</SelectItem>
              <SelectItem value="MARKET">市价</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Up/Down 选择 */}
      <div className="grid grid-cols-2 gap-1">
        <button
          onClick={() => setDirection('yes')}
          className={`px-2 py-1.5 rounded text-xs font-bold transition-all ${
            direction === 'yes'
              ? 'bg-green-500 text-white'
              : 'bg-black text-white/70 hover:text-white'
          }`}
        >
          <div className="flex items-center justify-center gap-1">
            <TrendingUp className="w-3 h-3" />
            <span>Up</span>
            {yesPrice && (
              <span className="text-[10px]">
                {getYesPrice()}¢
              </span>
            )}
          </div>
        </button>
        <button
          onClick={() => setDirection('no')}
          className={`px-2 py-1.5 rounded text-xs font-bold transition-all ${
            direction === 'no'
              ? 'bg-green-500 text-white'
              : 'bg-black text-white/70 hover:text-white'
          }`}
        >
          <div className="flex items-center justify-center gap-1">
            <TrendingDown className="w-3 h-3" />
            <span>Down</span>
            {noPrice && (
              <span className="text-[10px]">
                {getNoPrice()}¢
              </span>
            )}
          </div>
        </button>
      </div>

      {/* Limit Price 输入（限价单时显示） */}
      {orderType === 'LIMIT' && (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">Limit Price</span>
            {balance && (
              <span className="text-[10px] text-muted-foreground">Balance {formatBalance(balance.total || 0)}</span>
            )}
          </div>
          <Input
            type="number"
            value={limitPrice}
            onChange={(e) => handleLimitPriceChange(e.target.value)}
            className="w-full text-center font-mono font-semibold text-xs h-6 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [-moz-appearance:textfield]"
            placeholder="0"
            min="0"
            max={tradeSide === 'BUY' ? '99' : '100'}
          />
          <div className="text-[10px] text-muted-foreground text-center">¢</div>
        </div>
      )}

      {/* Shares 输入 */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Shares</span>
          <button
            onClick={() => {
              // 计算最大可买数量：当前余额转换为USD后除以当前价格，向下取整
              if (balance && balance.total && price > 0) {
                // 余额单位转换为USD（除以1,000,000）
                const balanceUSD = balance.total / 1_000_000;
                // 向下取整：余额USD除以当前价格
                const maxShares = Math.floor(balanceUSD / price);
                setShares(maxShares.toString());
              }
            }}
            className="text-[10px] text-muted-foreground hover:text-foreground"
          >
            Max
          </button>
        </div>
        <Input
          type="number"
          value={shares}
          onChange={(e) => setShares(e.target.value)}
          className="font-mono text-xs h-6"
          placeholder="0"
          min="0"
          step="0.01"
        />
      </div>

      {/* Set Expiration */}
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">Set Expiration</span>
        <Switch
          checked={setExpiration}
          onCheckedChange={setSetExpiration}
          size="xs"
        />
      </div>

      {/* Total 和 To Win */}
      <div className="space-y-1 pt-1 border-t border-border">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Total</span>
          <span className="text-xs font-bold text-foreground underline decoration-dotted">
            ${totalCost.toFixed(2)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <span>To Win</span>
            <span className="text-[10px]">💰</span>
          </span>
          <span className="text-xs font-bold text-success">
            ${toWin.toFixed(2)}
          </span>
        </div>
      </div>

      {/* 主要操作按钮 */}
      <Button
        onClick={handlePlaceOrder}
        disabled={!canPlaceOrder || isPlacingOrder}
        className={`w-full h-7 text-xs font-semibold rounded ${
          tradeSide === 'BUY'
            ? 'bg-primary hover:bg-primary/90 text-primary-foreground'
            : 'bg-destructive hover:bg-destructive/90 text-destructive-foreground'
        }`}
      >
        {isPlacingOrder ? (
          <div className="flex items-center gap-1">
            <div className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
            <span>下单中...</span>
          </div>
        ) : (
          <span>
            {tradeSide === 'BUY' ? 'Buy' : 'Sell'} {direction === 'yes' ? 'Up' : 'Down'}
          </span>
        )}
      </Button>

      {/* 快速买入按钮区域 */}
      <div className="pt-2 border-t border-border">
        {/* 一键平仓按钮（在快速买入按钮上方） */}
        <div className="space-y-1 mb-2">
          <div className="grid grid-cols-2 gap-1">
            <div className="space-y-0.5">
              <Button
                onClick={() => handleClosePosition('yes')}
                disabled={!isClientReady || !isConnected}
                className="w-full h-7 text-[10px] font-semibold bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-50"
              >
                平仓 Up
              </Button>
              {/* 进度条 */}
              {orderProgress[`close-yes`] !== undefined && (
                <div className="w-full h-0.5 bg-gray-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-orange-500 transition-all duration-300 ease-out"
                    style={{ width: `${orderProgress[`close-yes`] || 0}%` }}
                  />
                </div>
              )}
            </div>
            <div className="space-y-0.5">
              <Button
                onClick={() => handleClosePosition('no')}
                disabled={!isClientReady || !isConnected}
                className="w-full h-7 text-[10px] font-semibold bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-50"
              >
                平仓 Down
              </Button>
              {/* 进度条 */}
              {orderProgress[`close-no`] !== undefined && (
                <div className="w-full h-0.5 bg-gray-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-orange-500 transition-all duration-300 ease-out"
                    style={{ width: `${orderProgress[`close-no`] || 0}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
        {/* 两列布局：左边一列是 4 个 Up，右边一列是 4 个 Down */}
        {/* 使用配置中的四个值（从 aioTradesSizes 读取），每个值都同时用于 Up 和 Down */}
        <div className="grid grid-cols-2 gap-1">
          {/* 左边一列：买入 Up（使用配置中的四个值） */}
          <div className="space-y-[9px]">
            {aioTradesSizes.map((size, index) => {
              const preset = typeof size.value === 'number' ? size.value : parseFloat(String(size.value)) || 0;
              const displayText = preset >= 1000 
                ? `${(preset / 1000).toFixed(0)}K`
                : preset.toString();
              return (
                  <div key={`buy-yes-${index}`} className="space-y-0.5">
                    <Button
                      onClick={() => handleQuickBuy(preset, 'yes')}
                      disabled={!isClientReady || !isConnected || preset <= 0}
                      className="w-full h-7 text-[10px] font-semibold bg-green-600 hover:bg-green-700 text-white disabled:opacity-50"
                    >
                      Up {displayText}
                    </Button>
                    {/* 进度条 */}
                    {orderProgress[`yes-${preset}`] !== undefined && (
                      <div className="w-full h-0.5 bg-gray-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-green-500 transition-all duration-300 ease-out"
                          style={{ width: `${orderProgress[`yes-${preset}`]}%` }}
                        />
                      </div>
                    )}
                  </div>
              );
            })}
          </div>
          {/* 右边一列：买入 Down（使用配置中的四个值） */}
          <div className="space-y-[9px]">
            {aioTradesSizes.map((size, index) => {
              const sizeValue = typeof size.value === 'number' ? size.value : parseFloat(String(size.value)) || 0;
              const displayText = sizeValue >= 1000 
                ? `${(sizeValue / 1000).toFixed(0)}K`
                : sizeValue.toString();
              return (
                <div key={`buy-no-${index}`} className="space-y-0.5">
                  <Button
                    onClick={() => handleQuickBuy(sizeValue, 'no')}
                    disabled={!isClientReady || !isConnected || sizeValue <= 0}
                    className="w-full h-7 text-[10px] font-semibold bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
                  >
                    Down {displayText}
                  </Button>
                  {/* 进度条 */}
                  {orderProgress[`no-${sizeValue}`] !== undefined && (
                    <div className="w-full h-0.5 bg-gray-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-red-500 transition-all duration-300 ease-out"
                        style={{ width: `${orderProgress[`no-${sizeValue}`] || 0}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

