import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
import { useAtom, useAtomValue } from 'jotai';
import React, { useState } from 'react';
import { Range } from 'react-range';
import { OrderSide } from '@/types/trading-types';
import { adjust } from '@/utils/safe-math.utils';
import { selectedMarketAtom, selectedTickerAtom } from '@/../app-state';
import {
  tradeReduceOnlyAtom,
  tradeSideAtom,
  twapRandomnessAtom,
  twapLengthAtom,
  twapLotsCountAtom,
  tradeSizeAtom,
  tradeSizeUSDAtom,
  selectedSymbolAtom,
} from '@/../atoms/trade.atoms';
import { useTwapTrade } from '@/../hooks/trade/use-twap.hooks';
import { useSizeUSD } from '@/../hooks/use-size-usd.hooks';
import { pFloat } from '@/../utils/parse-float.utils';
import { toUSD } from '@/../utils/to-usd.utils';
import { Button } from '@/ui/button.component';
import { OrderSideButton } from '@/components/ui/OrderSideButton';
import { ToggleInputComponent } from '@/components/ui/ToggleInput';
import { TWAPRow } from './TWAPRow';

dayjs.extend(duration);

export const TWAPOrderTradeComponent = () => {
  const symbol = useAtomValue(selectedSymbolAtom);
  const market = useAtomValue(selectedMarketAtom);
  const ticker = useAtomValue(selectedTickerAtom);

  const { twaps, startTwap, pauseTwap, resumeTwap, stopTwap } = useTwapTrade();

  const [loading, setLoading] = useState(false);

  const [twapLength, setTwapLength] = useAtom(twapLengthAtom);
  const [side, setSide] = useAtom(tradeSideAtom);
  const [reduceOnly, setReduceOnly] = useAtom(tradeReduceOnlyAtom);
  const [lotsCount, setLotsCount] = useAtom(twapLotsCountAtom);
  const [randomness, setRandomness] = useAtom(twapRandomnessAtom);

  const { size, sizeUSD, handleChangeSize, handleChangeSizeUSD } = useSizeUSD({
    sizeAtom: tradeSizeAtom,
    sizeUSDAtom: tradeSizeUSDAtom,
  });

  const pAmt = market?.precision?.amount ?? 0.01;
  const minAmt = market?.limits?.amount?.min ?? 0;

  const lotSize = adjust(pFloat(size) / lotsCount, pAmt);
  const orderFreq = twapLength / lotsCount;

  const disabled = loading || !size || !twapLength || minAmt === lotSize;

  const handleSubmit = async () => {
    setLoading(true);

    await startTwap({
      symbol,
      side,
      size: pFloat(size),
      reduceOnly,
      lotsCount,
      length: twapLength,
      randomness,
    });

    setLoading(false);
  };

  return (
    <div className="px-2 py-3 text-sm h-full">
      {twaps.length === 0 ? (
        <p className="text-blue-500 border-2 border-blue-500 rounded-md p-1.5 bg-blue-500/10 font-bold mb-3">
          You need to keep this tab open and connected to this account, but you
          can change tickers and continue trading as usual.
        </p>
      ) : (
        <div className="mb-3 border-2 border-bg-muted rounded-md p-1.5 bg-bg-muted/20">
          {twaps.map((twap) => (
            <TWAPRow
              key={twap.id}
              twap={twap}
              pause={pauseTwap}
              resume={resumeTwap}
              stop={stopTwap}
            />
          ))}
        </div>
      )}
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4">Quantity</div>
        <div className="flex flex-1 w-3/4">
          <input
            type="text"
            value={size}
            className="text-right w-full bg-bg-muted font-semibold font-mono border-2 border-border-border rounded-md px-2 py-1"
            onChange={(e) => handleChangeSize(e.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4">Size in USD</div>
        <div className="flex flex-1 w-3/4">
          <input
            type="text"
            value={sizeUSD}
            className="text-right w-full bg-bg-muted font-semibold font-mono border-2 border-border-border rounded-md px-2 py-1"
            onChange={(e) => handleChangeSizeUSD(e.target.value)}
          />
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4">Side</div>
        <div className="flex w-3/4">
          <div className="w-1/2 mr-1">
            <OrderSideButton
              className="w-full"
              side={OrderSide.Buy}
              selected={side === OrderSide.Buy}
              onClick={() => setSide(OrderSide.Buy)}
            />
          </div>
          <div className="w-1/2 ml-1">
            <OrderSideButton
              className="w-full"
              side={OrderSide.Sell}
              selected={side === OrderSide.Sell}
              onClick={() => setSide(OrderSide.Sell)}
            />
          </div>
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4" />
        <div className="flex w-3/4">
          <ToggleInputComponent
            label="REDUCE ONLY"
            oneButton={true}
            value={reduceOnly}
            onChange={setReduceOnly}
          />
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4">Duration</div>
        <div className="flex flex-1 w-3/4">
          <Range
            step={10}
            min={10}
            max={60 * 12}
            values={[twapLength]}
            renderTrack={({ props, children }) => (
              <div
                {...props}
                className="bg-border-border/50 w-full h-[3px] rounded-lg"
              >
                {children}
              </div>
            )}
            renderThumb={({ props }) => (
              <div
                {...props}
                className="bg-border-border/50 w-4 h-4 rounded-full"
              />
            )}
            onChange={(values) => setTwapLength(values[0])}
          />
        </div>
        <div className="ml-4 w-[60px] font-mono text-xs text-text-muted-foreground text-center border border-border-border">
          {dayjs
            .duration(twapLength, 'minutes')
            .format(twapLength >= 60 ? 'HH[h]mm[m]' : 'mm[m]')}
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4">Total lots</div>
        <div className="flex flex-1 w-3/4">
          <Range
            step={1}
            min={2}
            max={100}
            values={[lotsCount]}
            renderTrack={({ props, children }) => (
              <div
                {...props}
                className="bg-border-border/50 w-full h-[3px] rounded-lg"
              >
                {children}
              </div>
            )}
            renderThumb={({ props }) => (
              <div
                {...props}
                className="bg-border-border/50 w-4 h-4 rounded-full"
              />
            )}
            onChange={(values) => setLotsCount(values[0])}
          />
        </div>
        <div className="ml-4 w-[60px] font-mono text-xs text-text-muted-foreground text-center border border-border-border">
          {lotsCount}
        </div>
      </div>
      <div className="flex items-center mb-2">
        <div className="mr-4 text-right font-bold w-1/4">Randomness</div>
        <div className="flex flex-1 w-3/4">
          <Range
            step={0.01}
            min={0}
            max={0.2}
            values={[randomness]}
            renderTrack={({ props, children }) => (
              <div
                {...props}
                className="bg-border-border/50 w-full h-[3px] rounded-lg"
              >
                {children}
              </div>
            )}
            renderThumb={({ props }) => (
              <div
                {...props}
                className="bg-border-border/50 w-4 h-4 rounded-full"
              />
            )}
            onChange={(values) => setRandomness(values[0])}
          />
        </div>
        <div className="ml-4 w-[60px] font-mono text-xs text-text-muted-foreground text-center border border-border-border">
          ~{Math.round(randomness * 100)}%
        </div>
      </div>
      <div className="flex items-center my-4">
        <div className="mr-4 text-right font-bold w-1/4" />
        <div className="flex-1 w-3/4 pr-1 text-text-muted-foreground">
          <div className="flex items-center">
            <div className="font-semibold">Lot size</div>
            <div className="ml-auto font-mono text-xs">
              {lotSize && randomness > 0 ? '± ' : ''}
              {lotSize
                ? `${lotSize} (${toUSD(lotSize * (ticker?.last ?? 0))})`
                : '-'}
            </div>
          </div>
          <div className="flex items-center">
            <div className="font-semibold">Order freq.</div>
            <div className="ml-auto font-mono text-xs">
              {randomness > 0 && '± '}
              {dayjs
                .duration(orderFreq, 'minutes')
                .format(
                  orderFreq >= 60 ? 'HH[h] mm[m] ss[s]' : 'mm[m] ss[s]'
                )}
            </div>
          </div>
        </div>
      </div>
      <div className="flex mt-2 w-full">
        <Button
          className="w-full bg-bg-muted flex items-center justify-center uppercase rounded-md"
          size="small"
          disabled={disabled}
          loading={loading}
          onClick={handleSubmit}
        >
          TWAP {side}
          {pFloat(size) > 0 && (
            <span className="font-mono text-xs ml-2">
              ({size} {symbol?.replace(/\/.+/, '')})
            </span>
          )}
        </Button>
      </div>
      {lotSize === minAmt && (
        <p className="font-bold text-red-500 text-center mt-2">
          Lot size is too small, please reduce the number of lots.
        </p>
      )}
    </div>
  );
};
