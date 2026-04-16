import cx from 'clsx';
import { useAtom, useAtomValue } from 'jotai';
import React, { useState, useEffect } from 'react';
import { Range } from 'react-range';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { OrderSide } from '@/types/trading-types';
import { adjust, afterDecimal } from '@/utils/safe-math.utils';
import { selectedMarketAtom } from '@/app-state';
import {
  chaseInfiniteAtom,
  chasePercentLimitAtom,
  chaseStalkAtom,
  selectedSymbolAtom,
  tradeReduceOnlyAtom,
  tradeSideAtom,
  tradeSizeAtom,
  tradeSizeUSDAtom,
} from '@/atoms/trade.atoms';
import { useChaseTrade } from '@/hooks/trade/use-chase.hooks';
import { useSizeUSD } from '@/hooks/use-size-usd.hooks';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { websocketService } from '@/services/websocket-service';
import type { TokenPrice } from '@/types/polymarket-types';
import { formatPriceAsCents } from '@/utils/price-formatter';
import { pFloat } from '@/utils/parse-float.utils';
import { Button } from '@/components/ui/button';
import { ToggleInputComponent } from '@/components/ui/ToggleInput';
import { ChaseRow } from './ChaseRow';
import { toast } from 'react-toastify';
import { appSettingsAtom } from '@/app-settings';
import { validateOrder } from '@/utils/order-validation.utils';
import { OrderType } from '@/types/trading-types';

type Direction = 'yes' | 'no';

export const ChaseTradeComponent = () => {
  const { startChase, chases } = useChaseTrade();

  const symbol = useAtomValue(selectedSymbolAtom);
  const market = useAtomValue(selectedMarketAtom);
  const { marketInfo } = useMarketConfigContext();

  const { size, sizeUSD, handleChangeSize, handleChangeSizeUSD } = useSizeUSD({
    sizeAtom: tradeSizeAtom,
    sizeUSDAtom: tradeSizeUSDAtom,
  });

  const settings = useAtomValue(appSettingsAtom);
  const [loading, setLoading] = useState(false);
  const [direction, setDirection] = useState<Direction>('yes');
  const [limit, setLimit] = useAtom(chasePercentLimitAtom);
  const [sideRaw, setSideRaw] = useAtom(tradeSideAtom);
  // 确保 side 始终有有效值
  const side = sideRaw || OrderSide.Buy;
  const setSide = (newSide: OrderSide) => setSideRaw(newSide);
  const [reduceOnly, setReduceOnly] = useAtom(tradeReduceOnlyAtom);
  const [infinite, setInfinite] = useAtom(chaseInfiniteAtom);
  const [stalk, setStalk] = useAtom(chaseStalkAtom);
  const [duration, setDuration] = useState(settings.chase.defaultDuration || 60);
  const [yesPrice, setYesPrice] = useState<TokenPrice | null>(null);
  const [noPrice, setNoPrice] = useState<TokenPrice | null>(null);

  // 从 websocketService 获取实时价格
  useEffect(() => {
    if (!marketInfo) return;

    const updatePrices = () => {
      const prices = websocketService.getPrices();
      if (prices.yesPrice) setYesPrice(prices.yesPrice);
      if (prices.noPrice) setNoPrice(prices.noPrice);
    };

    updatePrices();
    const interval = setInterval(updatePrices, 500);

    return () => {
      clearInterval(interval);
    };
  }, [marketInfo]);

  // 同步默认时间设置
  useEffect(() => {
    if (settings.chase.defaultDuration !== undefined) {
      setDuration(settings.chase.defaultDuration);
    }
  }, [settings.chase.defaultDuration]);

  // 获取当前价格
  const getCurrentPrice = () => {
    if (direction === 'yes') {
      return side === OrderSide.Buy ? yesPrice?.bestBid : yesPrice?.bestAsk;
    } else {
      return side === OrderSide.Buy ? noPrice?.bestBid : noPrice?.bestAsk;
    }
  };

  const price = getCurrentPrice() || 0;
  const pPrice = market?.precision?.price ?? 0.01;
  const dCount = afterDecimal(pPrice);

  const min = adjust(price - (price * limit) / 100, pPrice).toFixed(dCount);
  const max = adjust(price + (price * limit) / 100, pPrice).toFixed(dCount);

  const disabled = !size || !price;

  // 获取价格显示
  const getYesPriceDisplay = () => {
    if (side === OrderSide.Buy) {
      return yesPrice?.bestBid ? formatPriceAsCents(yesPrice.bestBid) : null;
    } else {
      return yesPrice?.bestAsk ? formatPriceAsCents(yesPrice.bestAsk) : null;
    }
  };

  const getNoPriceDisplay = () => {
    if (side === OrderSide.Buy) {
      return noPrice?.bestBid ? formatPriceAsCents(noPrice.bestBid) : null;
    } else {
      return noPrice?.bestAsk ? formatPriceAsCents(noPrice.bestAsk) : null;
    }
  };

  const opts = {
    symbol,
    size: pFloat(size),
    side,
    reduceOnly,
    min: infinite || stalk ? 0 : pFloat(min),
    max: infinite || stalk ? Infinity : pFloat(max),
    stalk,
    distance: limit,
    duration: duration > 0 ? duration : undefined,
    tokenId: direction === 'yes' ? marketInfo?.yesAssetId : marketInfo?.noAssetId,
  };

  const handleSubmit = async () => {
    if (!loading) {
      // 验证必需字段
      if (!side) {
        toast.error('请选择买入或卖出方向');
        return;
      }
      if (!size || pFloat(size) <= 0) {
        toast.error('请输入有效的数量');
        return;
      }
      if (!price || price <= 0) {
        toast.error('无法获取当前价格，请稍候重试');
        return;
      }
      if (!marketInfo?.yesAssetId || !marketInfo?.noAssetId) {
        toast.error('市场信息不完整，请稍候重试');
        return;
      }

      setLoading(true);
      try {
        // 构建订单选项进行验证（使用当前价格）
        const testOrder = {
          symbol,
          side,
          type: OrderType.Limit,
          price: price,
          amount: pFloat(size),
          tokenId: direction === 'yes' ? marketInfo?.yesAssetId : marketInfo?.noAssetId,
        };

        // 验证订单（传递配置值）
        const validationError = validateOrder(
          testOrder,
          settings.trading.minOrderValueUSD ?? 1.2,
          settings.trading.minLimitOrderSize ?? 5,
          settings.trading.minMarketOrderValueUSD ?? 1.0
        );
        if (validationError) {
          toast.error(validationError);
          setLoading(false);
          return;
        }

        await startChase(opts);
        toast.success('追价订单已启动');
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : '启动追价失败';
        console.error('追价订单启动失败:', error);
        toast.error(errorMessage);
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div className="px-2 py-3 text-sm h-full space-y-2">
      {chases.length === 0 && (
        <p className="text-blue-500 border-2 border-blue-500 rounded-md p-1.5 bg-blue-500/10 font-bold mb-3 text-xs">
          您需要保持此标签页打开并连接到账户，但可以切换标的并继续正常交易。
        </p>
      )}
      {chases.length > 0 && (
        <div className="mb-3 border-2 border-muted rounded-md p-1.5 bg-muted/20">
          {chases.map(({ id, chase }) => (
            <ChaseRow key={id} chase={chase} />
          ))}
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

      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4 text-xs">数量</div>
        <div className="flex flex-1 w-3/4">
          <input
            type="text"
            value={size}
            className="text-right w-full bg-muted font-semibold font-mono border-2 border-border rounded-md px-2 py-1 text-xs"
            onChange={(e) => handleChangeSize(e.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4 text-xs">USD 数量</div>
        <div className="flex flex-1 w-3/4">
          <input
            type="text"
            value={sizeUSD}
            className="text-right w-full bg-muted font-semibold font-mono border-2 border-border rounded-md px-2 py-1 text-xs"
            onChange={(e) => handleChangeSizeUSD(e.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4 text-xs">方向</div>
        <div className="flex w-3/4">
          <div className="w-1/2 mr-1">
            <button
              onClick={() => setSide(OrderSide.Buy)}
              className={`w-full px-2 py-1.5 rounded text-xs font-bold transition-all ${
                side === OrderSide.Buy
                  ? 'bg-green-500 text-white'
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300'
              }`}
            >
              买入
            </button>
          </div>
          <div className="w-1/2 ml-1">
            <button
              onClick={() => setSide(OrderSide.Sell)}
              className={`w-full px-2 py-1.5 rounded text-xs font-bold transition-all ${
                side === OrderSide.Sell
                  ? 'bg-green-500 text-white'
                  : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300'
              }`}
            >
              卖出
            </button>
          </div>
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4 text-xs">持续时间（秒）</div>
        <div className="flex flex-1 w-3/4">
          <input
            type="number"
            value={duration}
            min="0"
            step="1"
            className="text-right w-full bg-muted font-semibold font-mono border-2 border-border rounded-md px-2 py-1 text-xs"
            onChange={(e) => {
              const value = parseInt(e.target.value) || 0;
              setDuration(value);
            }}
          />
        </div>
        <div className="ml-2 text-xs text-muted-foreground">
          {duration > 0 ? `${duration}秒` : '无限制'}
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4 text-xs" />
        <div className="flex w-3/4">
          <ToggleInputComponent
            label="仅平仓"
            oneButton={true}
            value={reduceOnly}
            onChange={setReduceOnly}
          />
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4 text-xs" />
        <div className="flex w-3/4">
          <ToggleInputComponent
            label="无限追价"
            oneButton={true}
            value={infinite}
            onChange={setInfinite}
          />
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4 text-xs" />
        <div className="flex w-3/4">
          <ToggleInputComponent
            label="跟踪模式"
            oneButton={true}
            value={stalk}
            onChange={setStalk}
          />
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div
          className={cx('mr-4 text-right font-bold w-1/4 text-xs', {
            'opacity-20': infinite,
          })}
        >
          {stalk ? '跟踪距离' : '距离限制'}
        </div>
        <div
          className={cx('flex flex-1 w-3/4', {
            'opacity-20': infinite,
          })}
        >
          <Range
            step={0.01}
            min={0.01}
            max={2}
            values={[limit]}
            disabled={infinite}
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
            onChange={(values) => setLimit(values[0])}
          />
        </div>
        <div className="ml-4 w-[60px] font-mono text-xs text-muted-foreground text-center border border-border rounded">
          {infinite ? `∞` : `${limit}%`}
        </div>
      </div>
      <div className="flex items-center my-4">
        <div className="mr-4 text-right font-bold w-1/4 text-xs" />
        <div className="flex-1 w-3/4 pr-1 text-muted-foreground">
          <div className="flex items-center">
            <div className="font-semibold text-xs">最低价格</div>
            <div className="ml-auto font-mono text-xs">
              {infinite || stalk ? `∞` : `$${min}`}
            </div>
          </div>
          <div className="flex items-center">
            <div className="font-semibold text-xs">最高价格</div>
            <div className="ml-auto font-mono text-xs">
              {infinite || stalk ? `∞` : `$${max}`}
            </div>
          </div>
        </div>
      </div>
      <div className="flex mt-2 w-full">
        <Button
          className="w-full bg-green-500 hover:bg-green-600 text-white"
          disabled={disabled}
          onClick={handleSubmit}
        >
          {loading ? '启动中...' : `追价 ${side === OrderSide.Buy ? '买入' : '卖出'}`}
          {pFloat(size) > 0 && (
            <span className="font-mono text-xs ml-1">
              ({size} {direction === 'yes' ? 'UP' : 'DOWN'})
            </span>
          )}
        </Button>
      </div>
    </div>
  );
};
