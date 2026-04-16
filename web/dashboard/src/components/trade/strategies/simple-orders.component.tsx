import cx from 'clsx';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import React, { useContext, useEffect, useState } from 'react';
import { Range } from 'react-range';
import type { PlaceOrderOpts } from '@/types/trading-types';
import { OrderSide, OrderType } from '@/types/trading-types';
import { adjust } from '@/utils/safe-math.utils';
import { selectedMarketAtom, selectedTickerAtom } from '@/app-state';
import {
  fatFingerValueAtom,
  LastTouchedInput,
  maxMarketSlippageAtom,
  selectedSymbolAtom,
  tradeEntryTouchedAtom,
  tradeLastTouchedAtom,
  tradeSizeAtom,
  tradeSizeUSDAtom,
} from '@/atoms/trade.atoms';
import {
  selectedSimpleTradeAtom,
  simpleTradeEntryAtom,
  simpleTradeReduceOnlyAtom,
  simpleOrdersTradeAtom,
} from '@/hooks/trade/use-simple-orders-trade.hooks';
import { useTradingContext } from '@/contexts/TradingContext';
import { useLogOrder } from '@/hooks/use-log-order.hooks';
import { toast } from 'react-toastify';
import { fatFingerError } from '@/utils/errors.utils';
import { pFloat } from '@/utils/parse-float.utils';
import { Button } from '@/components/ui/button';
import { useAtomValue } from 'jotai';
import { soundAtom } from '@/atoms/app.atoms';
import { playOrderPlacedSound } from '@/utils/sounds';
import { Input } from '@/components/ui/input';
import { ToggleInputComponent } from '@/components/ui/ToggleInput';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';

const types: Array<[OrderType, string]> = [
  [OrderType.Limit, 'Limit'],
  [OrderType.Market, 'Market'],
  [OrderType.StopLoss, 'Stop Loss'],
  [OrderType.TakeProfit, 'Take Profit'],
];

const submitLabels = {
  [OrderSide.Buy]: {
    [OrderType.Limit]: 'buy / long',
    [OrderType.Market]: 'buy / long',
    [OrderType.StopLoss]: 'stop buy',
    [OrderType.TakeProfit]: 'tp buy',
    [OrderType.TrailingStopLoss]: 'trailing stop buy',
  },
  [OrderSide.Sell]: {
    [OrderType.Limit]: 'sell / short',
    [OrderType.Market]: 'sell / short',
    [OrderType.StopLoss]: 'stop sell',
    [OrderType.TakeProfit]: 'tp sell',
    [OrderType.TrailingStopLoss]: 'trailing stop sell',
  },
};

export const TradeSimpleOrdersComponent = () => {
  const { exchange } = useTradingContext();
  const { marketInfo } = useMarketConfigContext();
  const logOrder = useLogOrder();
  const fatFinger = useAtomValue(fatFingerValueAtom);
  const soundEnabled = useAtomValue(soundAtom);

  const [loading, setLoading] = useState(false);
  const [trailing, setTrailing] = useState(false);
  const [direction, setDirection] = useState<'yes' | 'no'>('yes'); // YES or NO token direction

  const [sizeUSDTouched, setSizeUSDTouched] = useState(false);
  const [sizeUSD, setSizeUSD] = useAtom(tradeSizeUSDAtom);

  const [isEntryTouched, setEntryTouched] = useAtom(tradeEntryTouchedAtom);
  const setEntry = useSetAtom(simpleTradeEntryAtom);

  const [type, setSelected] = useAtom(selectedSimpleTradeAtom);
  const [size, setSize] = useAtom(tradeSizeAtom);
  const [reduceOnly, setReduceOnly] = useAtom(simpleTradeReduceOnlyAtom);
  const [lastTouched, setLastTouched] = useAtom(tradeLastTouchedAtom);
  const [maxSlippage, setMaxSlippage] = useAtom(maxMarketSlippageAtom);

  const symbol = useAtomValue(selectedSymbolAtom);
  const ticker = useAtomValue(selectedTickerAtom);
  const market = useAtomValue(selectedMarketAtom);

  const calcSize = (pFloat(size) ?? 0) * (ticker?.last ?? 0);
  const calcSizeOrEmptyString = calcSize > 0 ? calcSize.toFixed(2) : '';
  const displayedSizeInUSD = sizeUSDTouched ? sizeUSD : calcSizeOrEmptyString;

  const { buySize, sellSize, disabledBuy, disabledSell, isTPOrSL, price } =
    useAtomValue(simpleOrdersTradeAtom);

  const disabled = (!isTPOrSL && !size) || !price || loading;

  const handleTypechange = (value: OrderType) => {
    setSelected(value);
    setEntryTouched(false);
    setEntry('');
    setSize('');
    setSizeUSD('');
    setSizeUSDTouched(false);
    setReduceOnly(false);
  };

  const handleChangeQuantity = (value: string) => {
    setSize(value);
    setSizeUSD('');
    setSizeUSDTouched(false);
  };

  const handleChangeSizeInUSD = (value: string) => {
    const amount = adjust(
      pFloat(value) / (ticker?.last || 1),
      market?.precision?.amount ?? 0.01
    );

    setSize(amount.toString());
    setSizeUSD(value);
    setSizeUSDTouched(true);
  };

  const handleSubmit = (side: OrderSide) => async () => {
    if (loading || !exchange || !ticker || !marketInfo) return;

    const amount = pFloat(side === OrderSide.Buy ? buySize : sellSize);

    if (Number.isNaN(amount) || amount <= 0) {
      toast.error('Invalid quantity');
      return;
    }

    if (type !== OrderType.Market && Number.isNaN(pFloat(price))) {
      toast.error('Invalid price');
      return;
    }

    if (
      (type === OrderType.Market || type === OrderType.Limit) &&
      fatFinger &&
      pFloat(displayedSizeInUSD) > fatFinger
    ) {
      fatFingerError();
      return;
    }

    // Determine tokenId based on direction (YES or NO token)
    // In Polymarket, you can buy or sell either YES or NO tokens
    const tokenId = direction === 'yes' 
      ? marketInfo.yesAssetId 
      : marketInfo.noAssetId;

    const orderType =
      type === OrderType.StopLoss && trailing
        ? OrderType.TrailingStopLoss
        : type;

    // Price handling: ensure it's in decimal format (0-1), not cents
    let orderPrice: number | undefined = undefined;
    if (type === OrderType.Market) {
      // Market order: use current best price
      const currentPrice = ticker?.last;
      if (currentPrice) {
        orderPrice = currentPrice; // Already in decimal format
      }
    } else {
      // Limit order: parse price (could be in cents or decimal)
      const rawPrice = pFloat(price);
      if (rawPrice) {
        // If price > 1, assume it's in cents, convert to decimal
        orderPrice = rawPrice > 1 ? rawPrice / 100 : rawPrice;
        // Ensure price is between 0 and 1
        orderPrice = Math.max(0, Math.min(1, orderPrice));
      }
    }

    // For market orders with slippage, convert to limit order
    let finalPrice = orderPrice;
    let finalType = orderType;
    if (type === OrderType.Market && maxSlippage > 0 && orderPrice) {
      const priceDistance = (maxSlippage * orderPrice) / 100;
      finalPrice = side === OrderSide.Buy
        ? orderPrice + priceDistance
        : orderPrice - priceDistance;
      // Ensure price stays within valid range
      finalPrice = Math.max(0, Math.min(1, finalPrice));
      finalType = OrderType.Limit;
    }

    const order: PlaceOrderOpts = {
      symbol,
      side,
      type: finalType,
      reduceOnly,
      amount,
      price: finalPrice,
      tokenId,
    };

    try {
      setLoading(true);
      logOrder(order);

      const orderIds = await exchange.placeOrder(order);

      if (orderIds.length > 0) {
        // 播放下单声音
        if (soundEnabled) {
          playOrderPlacedSound();
        }
        toast.success(`订单已提交: ${orderIds[0]}`);
      } else {
        toast.error('订单提交失败');
      }

      handleTypechange(type);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to place order');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    return () => handleTypechange(types[0][0]);
  }, []);

  return (
    <div className="px-2 py-2 text-sm h-full space-y-2">
      {/* Direction Selection: YES or NO */}
      <div className="flex items-center gap-2">
        <div className="w-1/4 text-right text-xs font-semibold text-muted-foreground">Direction</div>
        <div className="flex flex-1 gap-1">
          <Button
            variant={direction === 'yes' ? 'success' : 'outline'}
            size="sm"
            className={cx('flex-1 uppercase', {
              'bg-success/10 border-success text-success': direction === 'yes',
            })}
            onClick={() => setDirection('yes')}
          >
            YES (UP)
          </Button>
          <Button
            variant={direction === 'no' ? 'destructive' : 'outline'}
            size="sm"
            className={cx('flex-1 uppercase', {
              'bg-destructive/10 border-destructive text-destructive': direction === 'no',
            })}
            onClick={() => setDirection('no')}
          >
            NO (DOWN)
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {types.map(([newType, label]) => (
          <Button
            key={newType}
            variant={newType === type ? 'default' : 'outline'}
            size="sm"
            className="uppercase"
            onClick={() => handleTypechange(newType)}
          >
            {label}
          </Button>
        ))}
      </div>
      {isTPOrSL && disabledBuy && disabledSell && (
        <div className="text-center text-warning border-2 border-warning rounded-md py-2 px-2 text-xs font-semibold bg-warning/10">
          You need to have an open position to use this order type
        </div>
      )}
      <div className="flex items-center gap-2">
        <div className="w-1/4 text-right text-xs font-semibold text-muted-foreground">Price</div>
        <div className="flex flex-1 items-center gap-2">
          <Input
            type="text"
            value={price || ''}
            inputSize="sm"
            className={cx(
              'text-right font-mono',
              {
                'border-primary':
                  lastTouched === LastTouchedInput.Entry && type !== OrderType.Market,
              }
            )}
            disabled={type === OrderType.Market}
            onFocus={() => {
              setLastTouched(LastTouchedInput.Entry);
              setEntryTouched(true);
            }}
            onChange={(e) => {
              setEntry(e.target.value);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!isEntryTouched}
            onClick={() => {
              setEntryTouched(false);
              setEntry('');
            }}
          >
            LAST
          </Button>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-1/4 text-right text-xs font-semibold text-muted-foreground">Quantity</div>
        <div className="flex-1">
          <Input
            type="text"
            value={size}
            inputSize="sm"
            className="text-right font-mono"
            disabled={[OrderType.StopLoss, OrderType.TakeProfit].includes(type)}
            onChange={(e) => handleChangeQuantity(e.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="w-1/4 text-right text-xs font-semibold text-muted-foreground">Size in USD</div>
        <div className="flex-1">
          <Input
            type="text"
            value={displayedSizeInUSD || ''}
            inputSize="sm"
            className="text-right font-mono"
            disabled={[OrderType.StopLoss, OrderType.TakeProfit].includes(type)}
            onChange={(e) => handleChangeSizeInUSD(e.target.value)}
          />
        </div>
      </div>
      {type === OrderType.Market && (
        <div className="flex items-center gap-2">
          <div className="w-1/4 text-right text-xs font-semibold text-muted-foreground">Max slippage</div>
          <div className="flex flex-1 items-center gap-2">
            <Range
              step={0.05}
              min={0}
              max={5}
              values={[maxSlippage]}
              renderTrack={({ props, children }) => (
                <div
                  {...props}
                  className="bg-border/50 w-full h-1 rounded-lg"
                >
                  {children}
                </div>
              )}
              renderThumb={({ props }) => (
                <div
                  {...props}
                  className="bg-primary w-4 h-4 rounded-full"
                />
              )}
              onChange={(values) => setMaxSlippage(values[0])}
            />
            <div className="w-12 font-mono text-xs text-muted-foreground text-center border border-border rounded px-1.5 py-1">
              {maxSlippage > 0 ? `${maxSlippage.toFixed(2)}%` : `∞`}
            </div>
          </div>
        </div>
      )}
      {!isTPOrSL && (
        <div className="flex items-center gap-2">
          <div className="w-1/4" />
          <div className="flex-1">
            <ToggleInputComponent
              label="REDUCE ONLY"
              oneButton={true}
              value={reduceOnly}
              onChange={setReduceOnly}
            />
          </div>
        </div>
      )}
      {type === OrderType.StopLoss && (
        <div className="flex items-center gap-2">
          <div className="w-1/4" />
          <div className="flex-1">
            <ToggleInputComponent
              label="TRAILING STOP"
              oneButton={true}
              value={trailing}
              onChange={setTrailing}
            />
          </div>
        </div>
      )}
      <div className="flex gap-2 pt-2">
        <div className="w-1/4" />
        <div className="flex-1 grid grid-cols-2 gap-2">
          <Button
            variant="success"
            size="sm"
            className="flex flex-col items-center justify-center py-2"
            disabled={disabled || disabledBuy}
            onClick={handleSubmit(OrderSide.Buy)}
          >
            <div className="uppercase text-xs">{submitLabels[OrderSide.Buy][type]}</div>
            <div className="h-px bg-foreground/20 w-full my-1" />
            <div className="font-mono text-xs">
              {buySize || '0.00'} @ {price || '0.00'}
            </div>
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="flex flex-col items-center justify-center py-2"
            disabled={disabled || disabledSell}
            onClick={handleSubmit(OrderSide.Sell)}
          >
            <div className="uppercase text-xs">
              {submitLabels[OrderSide.Sell][type]}
            </div>
            <div className="h-px bg-foreground/20 w-full my-1" />
            <div className="font-mono text-xs">
              {sellSize || '0.00'} @ {price || '0.00'}
            </div>
          </Button>
        </div>
      </div>
    </div>
  );
};

