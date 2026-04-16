import { useState, useEffect } from 'react';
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
import type { TokenPrice } from '@/types/polymarket-types';
import { balanceAtom } from '@/app-state';
import { soundAtom } from '@/atoms/app.atoms';
import { playErrorSound } from '@/utils/sounds';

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
  const [yesPrice, setYesPrice] = useState<TokenPrice | null>(null);
  const [noPrice, setNoPrice] = useState<TokenPrice | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  const { marketInfo } = useMarketConfigContext();
  const { positions } = usePolymarketPositions();
  const balance = useAtomValue(balanceAtom);
  const soundEnabled = useAtomValue(soundAtom);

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
      setLimitPrice(formatPriceAsCents(currentPrice));
    }
  }, [orderType, tradeSide, direction, currentPrice, shouldAutoUpdatePrice]);

  // 当用户手动修改价格时，停止自动更新
  const handleLimitPriceChange = (value: string) => {
    setLimitPrice(value);
    setShouldAutoUpdatePrice(false);
  };

  // 切换买卖方向或订单类型时，重新启用自动更新
  useEffect(() => {
    setShouldAutoUpdatePrice(true);
  }, [tradeSide, orderType, direction]);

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

  // 调整数量
  const adjustShares = (delta: number) => {
    const current = parseFloat(shares || '0');
    const newShares = Math.max(0, current + delta);
    setShares(newShares.toFixed(2));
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
      const orderPrice = orderType === 'MARKET' 
        ? (getCurrentPrice() || 0)
        : parseFloat(limitPrice || '0') / 100;

      // 确定订单类型
      const clobOrderType = orderType === 'MARKET' 
        ? OrderType.FAK  // 市价单使用 FAK
        : OrderType.GTC; // 限价单使用 GTC（挂单）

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
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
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
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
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
              <span className="text-[10px] text-muted-foreground">Balance ${(balance.total || 0).toFixed(2)}</span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-6 w-6"
              onClick={() => adjustLimitPrice(-1)}
            >
              <Minus className="w-3 h-3" />
            </Button>
            <Input
              type="number"
              value={limitPrice}
              onChange={(e) => handleLimitPriceChange(e.target.value)}
              className="flex-1 text-center font-mono font-semibold text-xs h-6"
              placeholder="0"
              min="0"
              max="100"
            />
            <Button
              variant="outline"
              size="icon"
              className="h-6 w-6"
              onClick={() => adjustLimitPrice(1)}
            >
              <Plus className="w-3 h-3" />
            </Button>
          </div>
          <div className="text-[10px] text-muted-foreground text-center">¢</div>
        </div>
      )}

      {/* Shares 输入 */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Shares</span>
          <button
            onClick={() => {
              // 计算最大可买数量（如果有余额）
              if (balance && balance.total && price > 0) {
                const maxShares = Math.floor((balance.total / price) * 100) / 100;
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
        <div className="grid grid-cols-4 gap-0.5">
          <Button
            variant="outline"
            size="sm"
            className="h-6 text-[10px] px-1"
            onClick={() => adjustShares(-100)}
          >
            -100
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-6 text-[10px] px-1"
            onClick={() => adjustShares(-10)}
          >
            -10
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-6 text-[10px] px-1"
            onClick={() => adjustShares(10)}
          >
            +10
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-6 text-[10px] px-1"
            onClick={() => adjustShares(100)}
          >
            +100
          </Button>
        </div>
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
    </div>
  );
};

