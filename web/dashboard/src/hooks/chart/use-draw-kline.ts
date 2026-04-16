import type { UTCTimestamp } from '@iam4x/lightweight-charts';
import { useAtomValue, useSetAtom } from 'jotai';
import { useContext, useEffect, useRef } from 'react';
import { afterDecimal } from '@/utils/safe-math.utils';
import { timeToLocal } from '@/utils/time-local.utils';
import { fetchBinanceKlines, subscribeBinanceKlines } from '@/services/binance-kline.service';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { selectedSymbolAtom } from '@/atoms/trade.atoms';
import { ConnectorContext } from '../use-exchange-connector.hooks';
import { selectedTimeframeAtom } from '../use-timeframe';

import type {
  CandleSeries,
  LightweightChart,
  VolumeSeries,
} from './chart.types';
import { lastOHLCAtom, lastVolumeAtom } from './use-ohlc';

export const useDrawKline = ({
  candleSeries,
  volumeSeries,
  chart,
}: {
  candleSeries?: CandleSeries;
  volumeSeries?: VolumeSeries;
  chart?: LightweightChart;
}) => {
  const symbolRef = useRef<string>();
  const intervalRef = useRef<string>();

  const symbol = useAtomValue(selectedSymbolAtom);
  const interval = useAtomValue(selectedTimeframeAtom);
  const { config } = useMarketConfigContext();

  // Get crypto symbol from market config (BTC or ETH)
  const cryptoSymbol = config.symbol || 'BTC';

  const setLastHOLC = useSetAtom(lastOHLCAtom);
  const setLastVolume = useSetAtom(lastVolumeAtom);

  const connector = useContext(ConnectorContext);

  useEffect(() => {
    let dispose: () => void;

    symbolRef.current = symbol;
    intervalRef.current = interval;

    if (chart && candleSeries && volumeSeries) {
      // Fetch historical data from Binance
      fetchBinanceKlines(cryptoSymbol, interval, 500)
        .then((candles) =>
          candles.map((c) => ({
            ...c,
            time: timeToLocal(c.timestamp) as UTCTimestamp,
          }))
        )
        .then((candles) => {
          if (
            symbol === symbolRef.current &&
            interval === intervalRef.current
          ) {
            candleSeries?.setData(candles);
            volumeSeries?.setData(
              candles.map(({ time, volume: value }) => ({ time, value }))
            );

            if (candles.length) {
              const fromCandlesIdx =
                candles.length - 150 > 0 ? candles.length - 150 : 0;

              chart?.priceScale('right').applyOptions({ autoScale: true });
              chart?.timeScale().setVisibleRange({
                to: candles[candles.length - 1].time,
                from: candles[fromCandlesIdx].time,
              });

              chart?.timeScale().applyOptions({ rightOffset: 20 });
              
              // Set precision based on price
              const lastCandle = candles[candles.length - 1];
              const price = lastCandle.close;
              const precision = price < 1 ? 4 : price < 10 ? 2 : 0;
              const minMove = 1 / 10 ** precision;
              
              candleSeries?.applyOptions({
                priceFormat: { type: 'price', precision, minMove },
              });

              // Set last OHLC
              setLastHOLC(lastCandle);
              setLastVolume(lastCandle.volume);
            }

            // Subscribe to real-time updates
            dispose = subscribeBinanceKlines(cryptoSymbol, interval, (c) => {
              const candle = {
                ...c,
                time: timeToLocal(c.timestamp) as UTCTimestamp,
              };

              if (
                symbol === symbolRef.current &&
                interval === intervalRef.current
              ) {
                try {
                  candleSeries?.update(candle);
                  volumeSeries?.update({
                    time: candle.time,
                    value: candle.volume,
                  });

                  setLastHOLC(candle);
                  setLastVolume(candle.volume);
                } catch {
                  // do nothing, sometimes the updated candle is not the last one
                }
              } else {
                dispose?.();
              }
            });
          }
        })
        .catch((error) => {
          console.error('❌ Failed to fetch Binance K-lines:', error);
        });
    }

    return () => {
      candleSeries?.setData([]);
      volumeSeries?.setData([]);
      dispose?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    connector,
    symbol,
    interval,
    chart,
    candleSeries,
    volumeSeries,
    cryptoSymbol,
  ]);
};

