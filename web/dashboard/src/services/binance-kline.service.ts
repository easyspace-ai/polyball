// Binance K-line data service
// Fetches 1-minute K-line data from Binance public API

import type { Candle } from '@/types/trading-types';

export interface BinanceKlineResponse {
  openTime: number;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
  closeTime: number;
  quoteAssetVolume: string;
  numberOfTrades: number;
  takerBuyBaseAssetVolume: string;
  takerBuyQuoteAssetVolume: string;
  ignore: string;
}

/**
 * Get Binance symbol from crypto symbol (BTC -> BTCUSDT, ETH -> ETHUSDT)
 */
export function getBinanceSymbol(symbol: string): string {
  const upperSymbol = symbol.toUpperCase();
  if (upperSymbol === 'BTC') return 'BTCUSDT';
  if (upperSymbol === 'ETH') return 'ETHUSDT';
  if (upperSymbol === 'SOL') return 'SOLUSDT';
  if (upperSymbol === 'XRP') return 'XRPUSDT';

  return `${upperSymbol}USDT`;
}

/**
 * Fetch Binance K-line data (完全按照可用的项目实现，直接访问，不添加任何请求头)
 */
export async function fetchBinanceKlines(
  symbol: string,
  interval: string = '1m',
  limit: number = 500
): Promise<Candle[]> {
  const binanceSymbol = getBinanceSymbol(symbol);
  // 完全按照可用的项目实现，直接访问币安 API
  const url = `https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=${interval}&limit=${limit}`;

  try {
    console.log(`📊 Fetching Binance K-line data for ${binanceSymbol}, interval: ${interval}`);
    
    // 完全按照可用的项目实现，不添加任何请求头，直接 fetch
    const response = await fetch(url);

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`❌ Binance API error: ${response.status} ${response.statusText}`);
      console.error(`   Error details: ${errorText}`);
      throw new Error(`Binance API error: ${response.status} - ${errorText}`);
    }

    const data: any[][] = await response.json();
    
    if (!Array.isArray(data) || data.length === 0) {
      console.warn(`⚠️ Binance API returned empty data for ${binanceSymbol}`);
      return [];
    }
    
    console.log(`✅ Fetched ${data.length} candles for ${binanceSymbol}`);

    const candles: Candle[] = data.map((kline) => {
      return {
        timestamp: kline[0] / 1000, // Convert milliseconds to seconds
        open: parseFloat(kline[1]),
        high: parseFloat(kline[2]),
        low: parseFloat(kline[3]),
        close: parseFloat(kline[4]),
        volume: parseFloat(kline[5]),
      };
    });

    return candles;
  } catch (error) {
    console.error('❌ Failed to fetch Binance K-lines:', error);
    throw error;
  }
}

/**
 * Subscribe to Binance WebSocket for real-time K-line updates (directly from Binance, no proxy needed)
 */
export function subscribeBinanceKlines(
  symbol: string,
  interval: string,
  callback: (candle: Candle) => void
): () => void {
  const binanceSymbol = getBinanceSymbol(symbol).toLowerCase();
  const stream = `${binanceSymbol}@kline_${interval}`;
  // 直接从币安 WebSocket 连接，不需要代理
  const wsUrl = `wss://stream.binance.com:9443/ws/${stream}`;

  console.log(`🔌 Connecting to Binance WebSocket directly: ${wsUrl}`);
  const ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    console.log(`✅ Binance WebSocket connected for ${getBinanceSymbol(symbol)}`);
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      const kline = data.k;
      
      if (kline) {
        const candle: Candle = {
          timestamp: kline.t / 1000, // Convert milliseconds to seconds
          open: parseFloat(kline.o),
          high: parseFloat(kline.h),
          low: parseFloat(kline.l),
          close: parseFloat(kline.c),
          volume: parseFloat(kline.v),
        };
        callback(candle);
      }
    } catch (error) {
      console.error('❌ Error parsing Binance WebSocket message:', error);
    }
  };

  ws.onerror = (error) => {
    console.error(`❌ Binance WebSocket error for ${getBinanceSymbol(symbol)}:`, error);
  };

  ws.onclose = () => {
    console.log(`🔌 Binance WebSocket closed for ${getBinanceSymbol(symbol)}`);
  };

  return () => {
    ws.close();
  };
}

