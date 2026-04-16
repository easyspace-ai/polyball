import cx from 'clsx';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OrderSide } from '@/types/trading-types';
import {
  tradeSideAtom,
  tradeLastTouchedAtom,
  LastTouchedInput,
  selectedSymbolAtom,
  tradeStopLossAtom,
  tradeTakeProfitAtom,
} from '@/atoms/trade.atoms';
import {
  aioOrderSubTypes,
  aioOrderTypes,
  aioSelectedOrderSubTypeAtom,
  aioSelectedOrderTypeAtom,
  aioSelectedSizeAtom,
  aioTradeAtom,
  aioTradesSizesAtom,
  useAIOTrade,
} from '@/hooks/trade/use-aio-trade.hooks';
import { toast } from 'react-toastify';
import { toUSD } from '@/utils/to-usd.utils';
import { Button } from '@/components/ui/button';
import { OrderSideButton } from '@/components/ui/OrderSideButton';

export const AllInOneTradeComponent = () => {
  const { t } = useTranslation('trading');
  const [loading, setLoading] = useState(false);

  const selectedSymbol = useAtomValue(selectedSymbolAtom);
  const currSymbol = useRef(selectedSymbol);

  const sizes = useAtomValue(aioTradesSizesAtom);

  const [selectedSize, setSelectedSize] = useAtom(aioSelectedSizeAtom);
  const [orderType, setOrderType] = useAtom(aioSelectedOrderTypeAtom);
  const [orderSubType, setOrderSubType] = useAtom(aioSelectedOrderSubTypeAtom);
  const [side, setSide] = useAtom(tradeSideAtom);
  const [stop, setStop] = useAtom(tradeStopLossAtom);
  const [takeProfit, setTakeProfit] = useAtom(tradeTakeProfitAtom);
  const setLastTouched = useSetAtom(tradeLastTouchedAtom);

  const { totalQuantity, estimatedLoss, estimatedProfit, price } =
    useAtomValue(aioTradeAtom);

  const trade = useAIOTrade();

  const placeOrder = async () => {
    if (!loading) {
      setLoading(true);

      try {
        await trade();
        toast.success(t('messages.orderPlaced'));
      } catch (error: any) {
        toast.error(error?.message || t('messages.orderFailed'));
      } finally {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (selectedSymbol !== currSymbol.current) {
      setStop('');
      setTakeProfit('');
      setLastTouched(null);
      currSymbol.current = selectedSymbol;
    }
  }, [selectedSymbol, setStop, setTakeProfit, setLastTouched]);

  return (
    <div className="px-1.5 py-2 text-xs h-full">
      <div className="flex items-center mb-2">
        <div className="mr-2 text-right font-semibold text-label w-1/4">{t('labels.side')}</div>
        <div className="flex flex-1 w-3/4">
          <div className="w-1/2 mr-1">
            <OrderSideButton
              className="w-full"
              side={OrderSide.Buy}
              selected={side === OrderSide.Buy}
              onClick={setSide}
            />
          </div>
          <div className="w-1/2 ml-1">
            <OrderSideButton
              className="w-full"
              side={OrderSide.Sell}
              selected={side === OrderSide.Sell}
              onClick={setSide}
            />
          </div>
        </div>
      </div>
      <div className="flex items-center mb-1.5">
        <div className="mr-2 text-right font-semibold text-[11px] w-1/4">{t('labels.size')}</div>
        <div className="w-3/4 flex flex-wrap">
          {sizes.map(({ value, label }, idx) => (
            <div key={idx} className="w-1/2 odd:pr-0.5 odd:pl-0.5 even:pl-0.5 mb-1">
              <Button
                className={cx('bg-muted w-full rounded-md transition-colors-fast', {
                  'opacity-100 border-primary': selectedSize === value,
                })}
                onClick={() => setSelectedSize(value)}
              >
                {label}
              </Button>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center mb-1.5">
        <div className="mr-2 text-right font-semibold text-[11px] w-1/4">{t('labels.order')}</div>
        <div className="flex flex-1 items-center">
          {aioOrderTypes.map(({ value, label }) => (
            <div
              key={value}
              className={`w-1/${aioOrderTypes.length} pl-1 pr-1 first:pl-0 last:pr-0`}
            >
              <Button
                className={cx('bg-muted w-full rounded-md transition-colors-fast', {
                  'opacity-100 border-primary': orderType === value,
                })}
                onClick={() => setOrderType(value)}
              >
                {label}
              </Button>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-2 text-right font-semibold text-[11px] w-1/4">{t('labels.options')}</div>
        <div className="flex flex-1 items-center">
          {aioOrderSubTypes[orderType].map(({ value, label }) => (
            <div
              key={String(value)}
              className={`w-1/${aioOrderSubTypes[orderType].length} pl-1 pr-1 first:pl-0 last:pr-0`}
            >
              <Button
                className={cx('bg-muted w-full rounded-md transition-colors-fast', {
                  'opacity-100 border-primary': orderSubType === value,
                })}
                onClick={() => setOrderSubType(value)}
              >
                {label}
              </Button>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center mb-1.5">
        <div className="mr-2 text-right font-semibold text-[11px] w-1/4">{t('labels.stopLoss')}</div>
        <div className="w-3/4">
          <input
            type="text"
            value={stop}
            className="text-right w-full bg-muted font-semibold font-mono text-xs border border-border rounded px-1.5 py-0.5 transition-colors-fast focus:border-ring focus:ring-1 focus:ring-ring"
            onChange={({ target }) => setStop(target.value)}
            onFocus={() => setLastTouched(LastTouchedInput.To)}
          />
        </div>
      </div>
      <div className="flex items-center mb-1.5">
        <div className="mr-2 text-right font-semibold text-[11px] w-1/4">{t('labels.takeProfit')}</div>
        <div className="w-3/4">
          <input
            type="text"
            value={takeProfit}
            className="text-right w-full bg-muted font-semibold font-mono text-xs border border-border rounded px-1.5 py-0.5 transition-colors-fast focus:border-ring focus:ring-1 focus:ring-ring"
            onChange={({ target }) => setTakeProfit(target.value)}
            onFocus={() => setLastTouched(LastTouchedInput.TakeProfit)}
          />
        </div>
      </div>
      <div className="flex items-center my-3">
        <div className="mr-2 text-right w-1/4" />
        <div className="flex-1 w-3/4 pr-1 text-muted-foreground space-y-0.5">
          <div className="flex items-center">
            <div className="font-medium text-label">{t('labels.quantity')}</div>
            <div className="ml-auto font-mono text-table">{totalQuantity.toFixed(2)}</div>
          </div>
          <div className="flex items-center">
            <div className="font-medium text-label">{t('labels.avgPrice')}</div>
            <div className="ml-auto font-mono text-table">{toUSD(price)}</div>
          </div>
          <div className="flex items-center">
            <div className="font-medium text-label">{t('labels.estimatedLoss')}</div>
            <div className="ml-auto font-mono text-table">
              {estimatedLoss ? toUSD(estimatedLoss) : '-'}
            </div>
          </div>
          <div className="flex items-center">
            <div className="font-medium text-label">{t('labels.estimatedProfit')}</div>
            <div className="ml-auto font-mono text-table">
              {estimatedProfit ? toUSD(estimatedProfit) : '-'}
            </div>
          </div>
        </div>
      </div>
      <div className="flex mt-2 w-full">
        <Button
          className="w-full bg-muted flex items-center justify-center rounded text-xs h-7 transition-colors-fast hover:bg-muted/80"
          size="xsmall"
          disabled={totalQuantity === 0}
          loading={loading}
          onClick={placeOrder}
        >
          {side}
          {totalQuantity > 0 && (
            <span className="font-mono text-table ml-1.5">
              ({totalQuantity.toFixed(2)} {selectedSymbol?.replace(/\/.+/, '')})
            </span>
          )}
        </Button>
      </div>
    </div>
  );
};

