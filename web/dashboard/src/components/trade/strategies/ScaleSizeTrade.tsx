import { useAtom, useAtomValue } from 'jotai';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Range } from 'react-range';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { adjust } from '@/utils/safe-math.utils';
import { selectedMarketAtom } from '@/app-state';
import { appSettingsAtom } from '@/app-settings';
import { useAtomValue } from 'jotai';
import {
  nbOrdersAtom,
  selectedSymbolAtom,
  scaleFromAtom,
  scaleToAtom,
} from '@/atoms/trade.atoms';
import { usePolymarketPositions } from '@/hooks/use-polymarket-positions.hooks';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { pFloat } from '@/utils/parse-float.utils';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'react-toastify';
import { DistributionMode, generatePriceDistribution, generateSizeDistribution } from '@/utils/distribution.utils';
import { polymarketClient } from '@/services/polymarket-client';
import { Side, OrderType } from '@/types/polymarket-types';
import { websocketService } from '@/services/websocket-service';
import type { TokenPrice } from '@/types/polymarket-types';
import { formatPriceAsCents } from '@/utils/price-formatter';
import { OrderSide, OrderType as TradingOrderType } from '@/types/trading-types';
import { validateAndAdjustSplitOrders } from '@/utils/order-validation.utils';

// 辅助函数：将小数价格转换为美分显示
const priceToCentsDisplay = (price: number): string => {
  // 如果价格大于1，假设已经是美分，直接返回
  if (price > 1) {
    return Math.round(price).toString();
  }
  // 否则假设是小数价格（0-1），转换为美分
  return Math.round(price * 100).toString();
};

type Direction = 'yes' | 'no';

export const ScaleSizeTradeComponent = () => {
  const selectedSymbol = useAtomValue(selectedSymbolAtom);
  const market = useAtomValue(selectedMarketAtom);
  const { marketInfo } = useMarketConfigContext();
  const { positions, refresh: refreshPositions } = usePolymarketPositions();
  const settings = useAtomValue(appSettingsAtom);

  const [loading, setLoading] = useState(false);
  const [direction, setDirection] = useState<Direction>('yes');
  const [fromPrice, setFromPrice] = useAtom(scaleFromAtom);
  const [toPrice, setToPrice] = useAtom(scaleToAtom);
  const [nbOrders, setNbOrders] = useAtom(nbOrdersAtom);
  const [distributionMode, setDistributionMode] = useState<DistributionMode>(DistributionMode.Uniform);
  const [yesPrice, setYesPrice] = useState<TokenPrice | null>(null);
  const [noPrice, setNoPrice] = useState<TokenPrice | null>(null);
  const [autoFilled, setAutoFilled] = useState(false);
  const [autoFillEnabled, setAutoFillEnabled] = useState(true); // 是否启用自动填充

  const currSymbol = useRef(selectedSymbol);
  const pPrice = market?.precision?.price ?? 0.01;

  // 获取当前选中币种的持仓
  const currentPosition = useMemo(() => {
    if (!marketInfo) return null;
    
    const targetTokenId = direction === 'yes' ? marketInfo.yesAssetId : marketInfo.noAssetId;
    return positions.find(p => p.tokenId === targetTokenId) || null;
  }, [positions, marketInfo, direction]);

  // 自动填充持仓信息
  useEffect(() => {
    if (currentPosition && currentPosition.size > 0) {
      // 如果有持仓，可以自动填充一些信息
      // 但价格区间需要用户手动设置
    }
  }, [currentPosition]);

  // 从 websocketService 获取实时价格
  useEffect(() => {
    if (!marketInfo) return;

    // 获取初始价格
    const updatePrices = () => {
      const prices = websocketService.getPrices();
      if (prices.yesPrice) setYesPrice(prices.yesPrice);
      if (prices.noPrice) setNoPrice(prices.noPrice);
    };

    // 立即获取一次
    updatePrices();

    // 定期更新价格（WebSocket 由 exchange 管理，这里只读取）
    const interval = setInterval(updatePrices, 500);

    return () => {
      clearInterval(interval);
    };
  }, [marketInfo]);

  // 当切换币种时，重置价格区间
  useEffect(() => {
    if (selectedSymbol !== currSymbol.current) {
      setFromPrice('');
      setToPrice('');
      currSymbol.current = selectedSymbol;
    }
  }, [selectedSymbol, setFromPrice, setToPrice]);

  // 获取价格显示（卖出时显示买价 bestBid）
  const getYesPriceDisplay = () => {
    return yesPrice?.bestBid ? formatPriceAsCents(yesPrice.bestBid) : null;
  };

  const getNoPriceDisplay = () => {
    return noPrice?.bestBid ? formatPriceAsCents(noPrice.bestBid) : null;
  };

  // 获取当前价格（美分）
  const getCurrentPriceCents = () => {
    if (direction === 'yes') {
      return yesPrice?.bestBid ? Math.round(yesPrice.bestBid * 100) : null;
    } else {
      return noPrice?.bestBid ? Math.round(noPrice.bestBid * 100) : null;
    }
  };

  // 计算并填充价格区间
  const calculateAndFillPriceRange = (enableAutoFill: boolean = false) => {
    const currentPriceCents = getCurrentPriceCents();
    if (!currentPriceCents) {
      return false;
    }

    const priceOffset = settings.scaleSizeSell.priceOffset;
    const priceRange = settings.scaleSizeSell.priceRange;

    const from = currentPriceCents + priceOffset;
    const to = from + priceRange;

    setFromPrice(from.toString());
    setToPrice(to.toString());
    
    if (enableAutoFill) {
      setNbOrders(settings.scaleSizeSell.defaultOrders);
      setDistributionMode(settings.scaleSizeSell.defaultDistribution as DistributionMode);
      setAutoFilled(true);
      setAutoFillEnabled(true);
    }
    
    return true;
  };

  // 自动填充价格区间（手动点击）
  const autoFillPriceRange = () => {
    if (!calculateAndFillPriceRange(true)) {
      toast.warning('无法获取当前价格，请稍后再试');
    } else {
      toast.success('价格区间已自动填充');
    }
  };

  // 当切换方向时，自动填充价格区间
  useEffect(() => {
    if (autoFillEnabled) {
      calculateAndFillPriceRange(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction]);

  // 当价格更新时，如果启用了自动填充，则实时更新价格区间
  useEffect(() => {
    if (autoFillEnabled && (yesPrice || noPrice)) {
      const currentPriceCents = getCurrentPriceCents();
      if (currentPriceCents) {
        calculateAndFillPriceRange(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yesPrice, noPrice, autoFillEnabled, settings.scaleSizeSell.priceOffset, settings.scaleSizeSell.priceRange]);

  // 当用户手动修改价格时，取消自动填充
  useEffect(() => {
    if (fromPrice && toPrice && autoFillEnabled) {
      // 检查是否与自动填充的值不同
      const currentPriceCents = getCurrentPriceCents();
      if (currentPriceCents) {
        const expectedFrom = currentPriceCents + settings.scaleSizeSell.priceOffset;
        const expectedTo = expectedFrom + settings.scaleSizeSell.priceRange;
        const fromDiff = Math.abs(pFloat(fromPrice) - expectedFrom);
        const toDiff = Math.abs(pFloat(toPrice) - expectedTo);
        // 如果差值超过 0.5 美分，认为是手动修改，取消自动填充
        if (fromDiff > 0.5 || toDiff > 0.5) {
          setAutoFillEnabled(false);
          setAutoFilled(false);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromPrice, toPrice]);

  // 计算订单预览
  const orderPreview = useMemo(() => {
    const from = pFloat(fromPrice);
    const to = pFloat(toPrice);
    const totalSize = currentPosition?.size || 0;
    const orderCount = nbOrders || 1;

    if (!from || !to || !totalSize || !orderCount) {
      return null;
    }

    // 生成价格分布（美分）
    const pricesCents = generatePriceDistribution(from, to, orderCount, distributionMode);
    
    // 生成数量分布
    const sizes = generateSizeDistribution(totalSize, orderCount, distributionMode);

    // 转换为小数价格（0-1之间）并调整精度
    const prices = pricesCents.map(p => adjust(p / 100, pPrice));
    const adjustedSizes = sizes.map(s => adjust(s, market?.precision?.amount ?? 0.01));

    return {
      prices,
      sizes: adjustedSizes,
      pricesCents, // 保留美分价格用于显示
      totalSize,
      avgPrice: pricesCents.reduce((sum, p) => sum + p, 0) / pricesCents.length / 100,
    };
  }, [fromPrice, toPrice, currentPosition, nbOrders, distributionMode, pPrice, market]);

  const disabled = 
    !currentPosition || 
    currentPosition.size <= 0 ||
    !pFloat(fromPrice) ||
    !pFloat(toPrice) ||
    !nbOrders ||
    loading;

  const handlePlaceOrders = async () => {
    if (!currentPosition || !orderPreview || !marketInfo) {
      toast.error('请先选择币种并设置价格区间');
      return;
    }

    setLoading(true);

    try {
      const tokenId = direction === 'yes' ? marketInfo.yesAssetId : marketInfo.noAssetId;
      
      // 构建订单选项并验证
      const orderOpts = orderPreview.prices.map((price, index) => ({
        symbol: selectedSymbol,
        side: OrderSide.Sell,
        type: TradingOrderType.Limit,
        price: price,
        amount: orderPreview.sizes[index],
        tokenId: tokenId,
      }));

      // 验证并调整拆分订单（使用配置值）
      const { orders: validatedOrders, warnings } = validateAndAdjustSplitOrders(
        orderOpts,
        appSettings.trading.minOrderValueUSD ?? 1.2
      );
      if (warnings.length > 0) {
        console.warn('Scale Size 订单调整警告:', warnings);
        toast.warning(`部分订单已调整: ${warnings.join('; ')}`);
      }

      // 批量下单
      const orderPromises = validatedOrders.map((order) => {
        return polymarketClient.placeOrder({
          tokenId: order.tokenId!,
          side: Side.SELL,
          price: order.price!,
          size: order.amount,
          orderType: OrderType.GTC,
        });
      });

      const results = await Promise.all(orderPromises);
      const successCount = results.filter(r => r.success).length;
      const failCount = results.length - successCount;

      if (failCount > 0) {
        const errorMessages = results
          .filter(r => !r.success)
          .map(r => r.errorMsg)
          .join('; ');
        throw new Error(`${successCount} 个订单成功，${failCount} 个失败: ${errorMessages}`);
      }

      toast.success(`成功创建 ${results.length} 个卖单`);
      
      // 刷新持仓
      setTimeout(() => {
        refreshPositions();
      }, 1000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '下单失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="px-2 py-3 text-sm h-full space-y-2">
      {/* 持仓信息显示 */}
      {currentPosition && currentPosition.size > 0 ? (
        <div className="bg-green-500/10 border border-green-500/50 rounded-md p-2 mb-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-green-600 dark:text-green-400">
              {direction === 'yes' ? '上涨' : '下跌'} 持仓
            </span>
            <span className="font-mono">
              {currentPosition.size.toFixed(2)} 份 @ {priceToCentsDisplay(currentPosition.entryPrice)}¢
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-yellow-500/10 border border-yellow-500/50 rounded-md p-2 mb-2">
          <div className="text-xs text-yellow-600 dark:text-yellow-400">
            当前没有 {direction === 'yes' ? '上涨' : '下跌'} 持仓
          </div>
        </div>
      )}

      {/* Up/Down 选择 */}
      <div className="grid grid-cols-2 gap-1">
        <button
          onClick={() => setDirection('yes')}
          className={`px-2 py-1.5 rounded text-xs font-bold transition-all ${
            direction === 'yes'
              ? 'bg-green-500 text-white'
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300'
          }`}
        >
          <div className="flex items-center justify-center gap-1">
            <TrendingUp className="w-3 h-3" />
            <span>上涨</span>
            {getYesPriceDisplay() && (
              <span className="text-[10px] opacity-90">
                {getYesPriceDisplay()}¢
              </span>
            )}
          </div>
        </button>
        <button
          onClick={() => setDirection('no')}
          className={`px-2 py-1.5 rounded text-xs font-bold transition-all ${
            direction === 'no'
              ? 'bg-green-500 text-white'
              : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300'
          }`}
        >
          <div className="flex items-center justify-center gap-1">
            <TrendingDown className="w-3 h-3" />
            <span>下跌</span>
            {getNoPriceDisplay() && (
              <span className="text-[10px] opacity-90">
                {getNoPriceDisplay()}¢
              </span>
            )}
          </div>
        </button>
      </div>

      {/* 价格区间设置 */}
      <div className="space-y-2">
        <div className="flex items-center">
          <div className="mr-4 text-right font-bold w-1/4 text-xs">价格区间</div>
          <div className="flex flex-1 gap-2">
            <div className="flex-1">
              <div className="text-[10px] text-muted-foreground mb-1">从 (美分)</div>
              <input
                type="text"
                value={fromPrice}
                placeholder="40"
                className="text-right w-full bg-muted font-semibold font-mono border-2 border-border rounded-md px-2 py-1 text-xs"
                onChange={(e) => {
                  setFromPrice(e.target.value);
                  setAutoFillEnabled(false);
                  setAutoFilled(false);
                }}
              />
            </div>
            <div className="flex-1">
              <div className="text-[10px] text-muted-foreground mb-1">到 (美分)</div>
              <input
                type="text"
                value={toPrice}
                placeholder="50"
                className="text-right w-full bg-muted font-semibold font-mono border-2 border-border rounded-md px-2 py-1 text-xs"
                onChange={(e) => {
                  setToPrice(e.target.value);
                  setAutoFillEnabled(false);
                  setAutoFilled(false);
                }}
              />
            </div>
            <div className="flex items-end">
              <Button
                onClick={autoFillPriceRange}
                variant="outline"
                size="sm"
                className="h-[32px] text-xs"
                disabled={!getCurrentPriceCents()}
              >
                一键填充
              </Button>
            </div>
          </div>
        </div>
        {autoFillEnabled && (
          <div className="text-[10px] text-muted-foreground ml-[25%]">
            {autoFilled ? '已使用默认模板' : '自动填充'}：当前价 +{settings.scaleSizeSell.priceOffset}¢ 到 +{settings.scaleSizeSell.priceOffset + settings.scaleSizeSell.priceRange}¢
            {getCurrentPriceCents() && (
              <span className="ml-2 text-green-500">
                (实时更新中)
              </span>
            )}
          </div>
        )}
      </div>

      {/* 分布模式选择 */}
      <div className="flex items-center">
        <div className="mr-4 text-right font-bold w-1/4 text-xs">分布模式</div>
        <div className="flex-1">
          <Select
            value={distributionMode}
            onValueChange={(value) => setDistributionMode(value as DistributionMode)}
          >
            <SelectTrigger className="w-full h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={DistributionMode.Uniform}>均匀分布</SelectItem>
              <SelectItem value={DistributionMode.Linear}>线性分布</SelectItem>
              <SelectItem value={DistributionMode.Increasing}>递增分布</SelectItem>
              <SelectItem value={DistributionMode.Decreasing}>递减分布</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 订单数量 */}
      <div className="flex items-center">
        <div className="mr-4 text-right font-bold w-1/4 text-xs">订单数量</div>
        <div className="flex flex-1 w-3/4">
          <Range
            step={1}
            min={2}
            max={20}
            values={[nbOrders]}
            renderTrack={({ props, children }) => (
              <div
                {...props}
                className="bg-border/50 w-full h-[3px] rounded-lg"
              >
                {children}
              </div>
            )}
            renderThumb={({ props }) => (
              <div
                {...props}
                className="bg-border w-4 h-4 rounded-full"
              />
            )}
            onChange={(values) => setNbOrders(values[0])}
          />
        </div>
        <div className="ml-4 w-[40px] font-mono text-xs text-muted-foreground text-center border border-border rounded">
          {nbOrders}
        </div>
      </div>

      {/* 订单预览 */}
      {orderPreview && (
        <div className="bg-muted/30 rounded-md p-2 space-y-1">
          <div className="text-xs font-semibold mb-1">订单预览</div>
          <div className="text-[10px] space-y-0.5 max-h-32 overflow-y-auto">
            {orderPreview.prices.map((price, index) => (
              <div key={index} className="flex items-center justify-between font-mono text-[10px]">
                <span className="text-muted-foreground">
                  #{index + 1}
                </span>
                <span>
                  {orderPreview.sizes[index].toFixed(2)} @ {orderPreview.pricesCents[index].toFixed(2)}¢
                </span>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between text-xs pt-1 border-t border-border/50 mt-1">
            <span>平均价格:</span>
            <span className="font-mono">{priceToCentsDisplay(orderPreview.avgPrice)}¢</span>
          </div>
        </div>
      )}

      {/* 下单按钮 */}
      <div className="flex mt-2 w-full">
        <Button
          className="w-full bg-green-500 hover:bg-green-600 text-white"
          disabled={disabled}
          onClick={handlePlaceOrders}
        >
          {loading ? '下单中...' : `卖出 ${currentPosition?.size.toFixed(2) || 0} 份`}
        </Button>
      </div>
    </div>
  );
};
