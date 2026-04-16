// Polymarket Exchange 适配层
// 实现类似 BaseExchange 的接口，适配 Polymarket API

import Emitter from 'tiny-emitter';
import { polymarketClient } from '@/services/polymarket-client';
import { websocketService } from '@/services/websocket-service';
import { marketDataFetcher } from '@/services/market-data-fetcher';
import type { MarketInfo } from '@/types/polymarket-types';
import type { Store } from './store.interface';
import type {
  Candle,
  Order,
  OrderBook,
  PlaceOrderOpts,
  UpdateOrderOpts,
  OHLCVOptions,
  OrderSide,
  OrderType,
  OrderStatus,
  PositionSide,
  Position,
  OrderFillEvent,
} from '@/types/trading-types';
import {
  convertOrderSideToPolymarketSide,
  convertOrderTypeToPolymarketOrderType,
  convertPolymarketSideToOrderSide,
  convertPolymarketOrderTypeToOrderType,
  convertTokenPriceToTicker,
  convertMarketInfoToMarket,
} from '@/types/trading-types';
import { DefaultStore } from './store.base';
import type { StoreData } from '@/types/trading-types';
import { validateOrder, validateOrders } from '@/utils/order-validation.utils';

export interface Exchange {
  name: string;
  store: Store;
  emitter: Emitter.TinyEmitter;
  isDisposed: boolean;
  on: Emitter.TinyEmitter['on'];
  once: Emitter.TinyEmitter['once'];
  off: Emitter.TinyEmitter['off'];
  dispose: () => void;
  start: () => Promise<void>;
  placeOrder: (opts: PlaceOrderOpts) => Promise<string[]>;
  placeOrders: (orders: PlaceOrderOpts[]) => Promise<string[]>;
  updateOrder: (opts: UpdateOrderOpts) => Promise<string[]>;
  cancelOrders: (orders: Order[]) => Promise<void>;
  cancelSymbolOrders: (symbol: string) => Promise<void>;
  cancelAllOrders: () => Promise<void>;
  fetchOHLCV: (opts: OHLCVOptions) => Promise<Candle[]>;
  listenOHLCV: (o: OHLCVOptions, c: (c: Candle) => void) => () => void;
  listenOrderBook: (s: string, c: (data: any) => void) => () => void;
}

export interface PolymarketExchangeOptions {
  marketInfo: MarketInfo;
  store?: Store;
}

export class PolymarketExchange implements Exchange {
  name = 'Polymarket';
  store: Store;
  emitter: Emitter.TinyEmitter = new (Emitter as any)();
  isDisposed: boolean = false;
  private instanceId: string = Math.random().toString(36).substring(7); // 用于调试，标识实例
  private marketInfo: MarketInfo;
  private orderBookUnsubscribers: Map<string, () => void> = new Map();
  private ohlcvUnsubscribers: Map<string, () => void> = new Map();
  private isStarted = false; // Track if start() has been called
  private previousOrderFills: Map<string, number> = new Map(); // Track previous filled amounts for fill detection
  private orderPollInterval: NodeJS.Timeout | null = null; // Interval for polling orders to detect fills
  private cachedOrderBooks: Map<string, { orderBook: OrderBook; assetId: string; isYesToken: boolean; isNoToken: boolean }> = new Map(); // Cache latest order book data
  private websocketCallbacks: import('@/services/websocket-service').WebSocketCallbacks | null = null; // 保存 WebSocket 回调引用

  on: Emitter.TinyEmitter['on'];
  once: Emitter.TinyEmitter['once'];
  off: Emitter.TinyEmitter['off'];

  constructor(options: PolymarketExchangeOptions | MarketInfo, store?: Store) {
    // Support both old and new constructor signatures
    if ('marketInfo' in options) {
      this.marketInfo = options.marketInfo;
      this.store = options.store || store || new DefaultStore();
    } else {
      this.marketInfo = options;
      this.store = store || new DefaultStore();
    }

    this.on = this.emitter.on.bind(this.emitter);
    this.once = this.emitter.once.bind(this.emitter);
    this.off = this.emitter.off.bind(this.emitter);

    this.store.subscribe((data) => {
      this.emitter.emit('update', data);
    });
  }

  async start(): Promise<void> {
    if (this.isDisposed) {
      return;
    }

    // Prevent duplicate start calls
    if (this.isStarted) {
      console.warn('⚠️ PolymarketExchange.start() already called, skipping duplicate call');
      return;
    }

    this.isStarted = true;

    // 关键修复：每次启动时清空缓存，确保从空状态重新拉取数据
    this.cachedOrderBooks.clear();
    console.log(`📚 [PolymarketExchange.start] Cleared cached orderbooks, will fetch fresh data for market: ${this.marketInfo.slug}`);

    try {
      // Initialize Polymarket client if not ready
      if (!polymarketClient.isReady()) {
        // Client should be initialized externally
        console.warn('⚠️ Polymarket client not initialized');
      }

      // Connect WebSocket (don't fail if WebSocket connection fails)
      try {
        const marketSlug = this.marketInfo.slug;
        console.log(`📚 PolymarketExchange.start() - Connecting WebSocket for market: ${marketSlug}`, {
          instanceId: this.instanceId,
          yesAssetId: this.marketInfo.yesAssetId?.substring(0, 20) + '...',
          noAssetId: this.marketInfo.noAssetId?.substring(0, 20) + '...',
        });
        this.emitter.emit('log', `[ORDERBOOK] 开始连接 WebSocket: ${marketSlug}`, 'info' as any);
        
        // 关键修复：确保在注册回调前，实例没有被销毁
        if (this.isDisposed) {
          console.warn(`⚠️ [PolymarketExchange.start] Instance disposed before WebSocket connection, aborting`);
          return;
        }
        
        // 关键修复：保存当前市场的 assetId，用于在回调中验证
        const currentYesAssetId = this.marketInfo.yesAssetId;
        const currentNoAssetId = this.marketInfo.noAssetId;
        const currentMarketSlug = this.marketInfo.slug;
        
        // 创建回调对象并保存引用
        this.websocketCallbacks = {
          onPriceChange: (yesPrice, noPrice) => {
            if (yesPrice) {
              const yesTicker = convertTokenPriceToTicker(
                yesPrice,
                this.marketInfo.slug,
                this.marketInfo.yesAssetId
              );
              this.store.addOrUpdateTickers([yesTicker]);
              // Mark tickers as loaded once we receive price data
              this.store.update({
                loaded: {
                  ...this.store.loaded,
                  tickers: true,
                },
              });
            }
            if (noPrice) {
              const noTicker = convertTokenPriceToTicker(
                noPrice,
                this.marketInfo.slug,
                this.marketInfo.noAssetId
              );
              this.store.addOrUpdateTickers([noTicker]);
              // Mark tickers as loaded once we receive price data
              this.store.update({
                loaded: {
                  ...this.store.loaded,
                  tickers: true,
                },
              });
            }
          },
          onBookUpdate: (assetId, bids, asks) => {
            // 关键修复：如果 Exchange 实例已被销毁，立即返回，不处理任何数据
            if (this.isDisposed) {
              console.warn(`⚠️ [PolymarketExchange] Received orderbook data but instance is disposed, ignoring`, {
                assetId: assetId?.substring(0, 20) + '...',
                instanceId: this.instanceId,
              });
              return;
            }

            // 关键修复：使用闭包中保存的 assetId 验证，防止市场切换后 this.marketInfo 被更新
            // 因为 WebSocket 同时订阅多个市场，可能收到其他市场的数据
            if (!assetId || (assetId !== currentYesAssetId && assetId !== currentNoAssetId)) {
              console.warn(`⚠️ [PolymarketExchange] Received orderbook data for different market (WebSocket multi-market issue), ignoring:`, {
                receivedAssetId: assetId?.substring(0, 20) + '...',
                currentMarketSlug: currentMarketSlug,
                currentYesAssetId: currentYesAssetId?.substring(0, 20) + '...',
                currentNoAssetId: currentNoAssetId?.substring(0, 20) + '...',
                instanceId: this.instanceId,
                note: 'WebSocket订阅了多个市场，这是其他市场的数据',
              });
              this.emitter.emit('log', `[ORDERBOOK] 收到其他市场的订单簿数据（WebSocket多市场订阅），已忽略: ${assetId?.substring(0, 20)}... (当前市场: ${currentMarketSlug})`, 'warning' as any);
              return; // 不处理不匹配的数据，也不缓存
            }

            console.log(`📚 [PolymarketExchange] Order book update received for asset: ${assetId?.substring(0, 20)}...`, {
              bidsCount: bids?.length || 0,
              asksCount: asks?.length || 0,
              marketSlug: currentMarketSlug,
              yesAssetId: currentYesAssetId?.substring(0, 20) + '...',
              noAssetId: currentNoAssetId?.substring(0, 20) + '...',
              instanceId: this.instanceId,
            });

            // 转换订单簿数据格式
            const formatOrder = (order: any) => {
              if (Array.isArray(order)) {
                return {
                  price: parseFloat(order[0] || '0'),
                  amount: parseFloat(order[1] || '0'),
                  total: 0,
                };
              }
              return {
                price: parseFloat(order.price || order[0] || '0'),
                amount: parseFloat(order.size || order[1] || '0'),
                total: 0,
              };
            };

            // 格式化订单
            const formattedBids = (bids || []).map(formatOrder);
            const formattedAsks = (asks || []).map(formatOrder);

            // 排序：都按降序（从高到低）
            formattedAsks.sort((a, b) => b.price - a.price); // 降序：0.99, 0.98, 0.97...
            formattedBids.sort((a, b) => b.price - a.price); // 降序：0.99, 0.98, 0.97...

            // 获取离盘口最近的前10档（或5档）：
            // - ASKS（卖单）：降序后，离盘口最近的是最低价，取最后10个（即最低的10个价格），保持降序显示（最高价在前）
            //   例如：降序后 [0.99, 0.98, ..., 0.23, 0.22, 0.21, 0.20, 0.19, 0.18, 0.17]，取最后10个：[0.23, 0.22, 0.21, 0.20, 0.19, 0.18, 0.17]
            // - BIDS（买单）：降序后，离盘口最近的是最高价，取前10个（即最高的10个价格），保持降序显示（最高价在前）
            //   例如：降序后 [0.13, 0.12, 0.11, 0.10, 0.09, 0.08, 0.07, ...]，取前10个：[0.13, 0.12, 0.11, 0.10, 0.09, 0.08, 0.07]
            const limit = 10; // 可以改为 5 或 10
            const asksNearMarket = formattedAsks.slice(-limit); // 取最后 N 个（最低的 N 个价格，离盘口最近），保持降序
            const bidsNearMarket = formattedBids.slice(0, limit); // 取前 N 个（最高的 N 个价格，离盘口最近），保持降序

            const orderBook: OrderBook = {
              bids: bidsNearMarket,
              asks: asksNearMarket,
            };

            // Calculate totals
            // 都从最高价开始累计（降序显示，最高价在前）
            let bidTotal = 0;
            orderBook.bids.forEach((bid) => {
              bidTotal += bid.amount;
              bid.total = bidTotal;
            });

            // ASKS 也从最高价开始累计（降序显示，最高价在前）
            let askTotal = 0;
            orderBook.asks.forEach((ask) => {
              askTotal += ask.amount;
              ask.total = askTotal;
            });

            // 根据 assetId 判断是 YES 还是 NO token（使用闭包中的值）
            const isYesToken = assetId === currentYesAssetId;
            const isNoToken = assetId === currentNoAssetId;
            
            console.log(`📚 Emitting orderbook event:`, {
              assetId: assetId?.substring(0, 20) + '...',
              isYesToken,
              isNoToken,
              bids: orderBook.bids.length,
              asks: orderBook.asks.length,
              symbol: currentMarketSlug,
              instanceId: this.instanceId,
            });

            // 关键修复：不再缓存订单簿数据，每次市场切换都重新拉取
            // 缓存会导致数据错乱，所以禁用缓存机制
            // 订单簿数据会通过 WebSocket 实时更新，不需要缓存

            // 发射带 token 类型信息的事件
            const listenersCount = (this.emitter as any).e?.orderbook?.length || 0;
            const tokenType = isYesToken ? 'YES' : isNoToken ? 'NO' : 'UNKNOWN';
            console.log(`📚 [PolymarketExchange] About to emit orderbook event`, {
              hasEmitter: !!this.emitter,
              emitterType: typeof this.emitter,
              emitterEmit: typeof this.emitter.emit,
              listenersCount,
              instanceId: this.instanceId,
              cachedData: this.cachedOrderBooks.size,
            });
            this.emitter.emit('orderbook', {
              orderBook,
              assetId,
              isYesToken,
              isNoToken,
            });
            // 记录日志（只在有数据时记录，避免日志过多）
            if (orderBook.bids.length > 0 || orderBook.asks.length > 0) {
              this.emitter.emit('log', `[ORDERBOOK] ${tokenType} 订单簿更新: ${orderBook.bids.length} 买单, ${orderBook.asks.length} 卖单`, 'info' as any);
            }
            console.log(`📚 [PolymarketExchange] Orderbook event emitted, listeners should have been called`, {
              listenersCount,
              instanceId: this.instanceId,
            });
          },
          onConnected: () => {
            console.log('✅ Polymarket WebSocket connected');
            this.emitter.emit('log', `[ORDERBOOK] WebSocket 连接成功: ${this.marketInfo.slug}`, 'info' as any);
            // 关键修复：不再发送缓存数据，让数据从 WebSocket 重新拉取
            // 这样可以确保每次市场切换时都从空状态开始，避免缓存带来的数据错乱
            console.log('📚 WebSocket connected, waiting for fresh orderbook data from WebSocket');
          },
          onDisconnected: () => {
            console.warn('⚠️ Polymarket WebSocket disconnected');
            this.emitter.emit('log', `[ORDERBOOK] WebSocket 断开连接: ${this.marketInfo.slug}`, 'warning' as any);
          },
          onError: (error) => {
            console.error('❌ Polymarket WebSocket error:', error.message);
            // Only emit error for critical issues, not reconnection attempts
            if (!error.message.includes('reconnect') && !error.message.includes('attempt')) {
              this.emitter.emit('error', error.message);
              this.emitter.emit('log', `[ORDERBOOK] WebSocket 错误: ${error.message}`, 'error' as any);
            }
          },
        };
        
        await websocketService.connect(this.marketInfo, this.websocketCallbacks);
      } catch (wsError) {
        // Don't fail the entire exchange if WebSocket fails
        // WebSocket will attempt to reconnect automatically
        console.warn('⚠️ WebSocket connection failed, exchange will continue without real-time updates:', wsError);
        this.emitter.emit('error', `WebSocket connection failed: ${wsError instanceof Error ? wsError.message : 'Unknown error'}. Will retry automatically.`);
      }

      // Load initial market data
      const market = convertMarketInfoToMarket(this.marketInfo);
      this.store.update({ markets: [market] });

      // Try to get initial prices for tickers
      try {
        const yesPrice = await polymarketClient.getPrice(this.marketInfo.yesAssetId);
        const noPrice = await polymarketClient.getPrice(this.marketInfo.noAssetId);
        
        if (yesPrice) {
          const yesTicker = convertTokenPriceToTicker(
            yesPrice,
            this.marketInfo.slug,
            this.marketInfo.yesAssetId
          );
          this.store.addOrUpdateTickers([yesTicker]);
        }
        
        if (noPrice) {
          const noTicker = convertTokenPriceToTicker(
            noPrice,
            this.marketInfo.slug,
            this.marketInfo.noAssetId
          );
          this.store.addOrUpdateTickers([noTicker]);
        }
        
        // Mark tickers as loaded if we got at least one price
        if (yesPrice || noPrice) {
          this.store.update({
            loaded: {
              ...this.store.loaded,
              tickers: true,
            },
          });
        }
      } catch (error) {
        console.warn('⚠️ Failed to fetch initial prices, will wait for WebSocket updates:', error);
        // Don't fail - WebSocket will provide prices soon
      }

      // Load balance
      const balance = await polymarketClient.getBalance();
      this.store.update({
        balance: {
          total: balance,
          free: balance,
          used: 0,
          upnl: 0,
        },
        loaded: {
          ...this.store.loaded,
          balance: true,
          markets: true,
        },
      });

      // Load orders
      this.loadOrders();

      // Load positions
      this.loadPositions();

      // Start polling orders periodically to detect fills (every 2 seconds)
      this.orderPollInterval = setInterval(() => {
        if (!this.isDisposed && this.isStarted) {
          this.loadOrders().catch((error) => {
            console.error('Failed to poll orders:', error);
          });
        }
      }, 2000);

      console.log('✅ PolymarketExchange started');
    } catch (error) {
      console.error('❌ Failed to start PolymarketExchange:', error);
      throw error;
    }
  }

  async placeOrder(opts: PlaceOrderOpts): Promise<string[]> {
    if (!polymarketClient.isReady()) {
      throw new Error('Polymarket client not initialized');
    }

    if (!opts.tokenId) {
      // Determine tokenId based on side
      // For Polymarket, we need to know if it's YES or NO
      // Default: Buy = YES token, Sell = NO token
      // Note: This is a simplified heuristic. In practice, users should explicitly choose YES/NO direction
      opts.tokenId = opts.side === OrderSide.Buy 
        ? this.marketInfo.yesAssetId 
        : this.marketInfo.noAssetId;
    }

    if (!opts.price && opts.type === OrderType.Limit) {
      throw new Error('Price required for limit orders');
    }

    // For market orders, use current best price
    if (opts.type === OrderType.Market && !opts.price) {
      const prices = websocketService.getPrices();
      const tokenPrice = opts.tokenId === this.marketInfo.yesAssetId 
        ? prices.yesPrice 
        : prices.noPrice;
      
      if (!tokenPrice) {
        throw new Error('Unable to get current price for market order');
      }

      opts.price = opts.side === OrderSide.Buy 
        ? tokenPrice.bestAsk 
        : tokenPrice.bestBid;
    }

    // 验证订单是否符合平台规则
    const validationError = validateOrder(opts);
    if (validationError) {
      throw new Error(validationError);
    }

    const response = await polymarketClient.placeOrder({
      tokenId: opts.tokenId,
      price: opts.price!,
      size: opts.amount,
      side: convertOrderSideToPolymarketSide(opts.side),
      orderType: convertOrderTypeToPolymarketOrderType(opts.type),
    });

    if (response.success && response.orderId) {
      // Add order to store
      const order: Order = {
        id: response.orderId,
        status: OrderStatus.Open,
        symbol: this.marketInfo.slug,
        type: opts.type,
        side: opts.side,
        price: opts.price!,
        amount: opts.amount,
        filled: 0,
        remaining: opts.amount,
        reduceOnly: opts.reduceOnly || false,
        tokenId: opts.tokenId,
      };
      this.store.addOrder(order);
      return [response.orderId];
    } else {
      throw new Error(response.errorMsg || 'Failed to place order');
    }
  }

  async placeOrders(orders: PlaceOrderOpts[]): Promise<string[]> {
    // 验证所有订单
    const validationErrors = validateOrders(orders);
    if (validationErrors.length > 0) {
      throw new Error(`订单验证失败:\n${validationErrors.join('\n')}`);
    }

    const orderIds: string[] = [];
    for (const order of orders) {
      try {
        const ids = await this.placeOrder(order);
        orderIds.push(...ids);
      } catch (error) {
        console.error('Failed to place order:', error);
        // 如果单个订单失败，继续处理其他订单，但记录错误
        throw error;
      }
    }
    return orderIds;
  }

  async updateOrder(opts: UpdateOrderOpts): Promise<string[]> {
    // Cancel old order and place new one
    await this.cancelOrders([opts.order]);
    
    const newOrder: PlaceOrderOpts = {
      symbol: opts.order.symbol,
      side: opts.order.side,
      type: opts.order.type,
      price: opts.order.price,
      amount: opts.order.amount,
      tokenId: opts.order.tokenId,
    };

    if ('price' in opts.update) {
      newOrder.price = opts.update.price;
    }
    if ('amount' in opts.update) {
      newOrder.amount = opts.update.amount;
    }

    return await this.placeOrder(newOrder);
  }

  async cancelOrders(orders: Order[]): Promise<void> {
    for (const order of orders) {
      if (order.id) {
        await polymarketClient.cancelOrder(order.id);
        this.store.removeOrder(order);
      }
    }
  }

  async cancelSymbolOrders(symbol: string): Promise<void> {
    const orders = this.store.orders.filter((o) => o.symbol === symbol);
    await this.cancelOrders(orders);
  }

  async cancelAllOrders(): Promise<void> {
    await this.cancelOrders([...this.store.orders]);
  }

  async fetchOHLCV(opts: OHLCVOptions): Promise<Candle[]> {
    // Polymarket doesn't provide traditional OHLCV data
    // This would need to be implemented using price aggregation
    // For now, return empty array
    console.warn('⚠️ OHLCV fetching not yet implemented for Polymarket');
    return [];
  }

  listenOHLCV(opts: OHLCVOptions, callback: (candle: Candle) => void): () => void {
    // Not implemented yet
    const key = `${opts.symbol}-${opts.interval}`;
    const unsubscribe = () => {
      this.ohlcvUnsubscribers.delete(key);
    };
    this.ohlcvUnsubscribers.set(key, unsubscribe);
    return unsubscribe;
  }

  /**
   * 手动触发重新订阅订单簿（用于重试机制）
   */
  retryOrderBookSubscription(): void {
    if (this.isDisposed || !this.isStarted) {
      const warningMsg = '无法重试订阅: exchange 已销毁或未启动';
      console.warn(`⚠️ ${warningMsg}`);
      this.emitter.emit('log', `[ORDERBOOK] ${warningMsg}`, 'warning' as any);
      return;
    }
    const retryMsg = `重试订单簿订阅: ${this.marketInfo.slug}`;
    console.log(`🔄 ${retryMsg}`);
    this.emitter.emit('log', `[ORDERBOOK] ${retryMsg}`, 'info' as any);
    // 重新连接 WebSocket 并订阅
    websocketService.connect(this.marketInfo, {
      onBookUpdate: (assetId, bids, asks) => {
        // 使用现有的 onBookUpdate 逻辑
        const formatOrder = (order: any) => {
          if (Array.isArray(order)) {
            return {
              price: parseFloat(order[0] || '0'),
              amount: parseFloat(order[1] || '0'),
              total: 0,
            };
          }
          return {
            price: parseFloat(order.price || order[0] || '0'),
            amount: parseFloat(order.size || order[1] || '0'),
            total: 0,
          };
        };

        const formattedBids = (bids || []).map(formatOrder);
        const formattedAsks = (asks || []).map(formatOrder);

        formattedAsks.sort((a, b) => b.price - a.price);
        formattedBids.sort((a, b) => b.price - a.price);

        const limit = 10;
        const asksNearMarket = formattedAsks.slice(-limit);
        const bidsNearMarket = formattedBids.slice(0, limit);

        const orderBook: OrderBook = {
          bids: bidsNearMarket,
          asks: asksNearMarket,
        };

        let bidTotal = 0;
        orderBook.bids.forEach((bid) => {
          bidTotal += bid.amount;
          bid.total = bidTotal;
        });

        let askTotal = 0;
        orderBook.asks.forEach((ask) => {
          askTotal += ask.amount;
          ask.total = askTotal;
        });

        const isYesToken = assetId === this.marketInfo.yesAssetId;
        const isNoToken = assetId === this.marketInfo.noAssetId;

        // 关键修复：不再缓存订单簿数据，每次市场切换都重新拉取
        // 缓存会导致数据错乱，所以禁用缓存机制

        this.emitter.emit('orderbook', {
          orderBook,
          assetId,
          isYesToken,
          isNoToken,
        });
      },
    }).catch((error) => {
      console.error('❌ Failed to retry subscription:', error);
    });
  }

  listenOrderBook(symbol: string, callback: (data: any) => void): () => void {
    const key = symbol;
    
    // 注意：这里不检查 symbol 是否匹配，因为所有订单簿更新都通过同一个事件发射
    // Polymarket 每个 exchange 实例只处理一个市场，所以所有订单簿更新都是针对当前市场的
    const handler = (data: any) => {
      // 数据可能是 OrderBook 对象，也可能是包含 orderBook 的对象
      const orderBook: OrderBook = data.orderBook || data;
      const assetId = data.assetId;
      const isYesToken = data.isYesToken;
      const isNoToken = data.isNoToken;
      
      console.log(`📚 listenOrderBook callback triggered for symbol: ${symbol}`, {
        bids: orderBook.bids.length,
        asks: orderBook.asks.length,
        marketSlug: this.marketInfo.slug,
        requestedSymbol: symbol,
        assetId: assetId?.substring(0, 20) + '...',
        isYesToken,
        isNoToken,
      });
      
      // 传递完整的数据对象，包含 orderBook 和 token 类型信息
      callback({
        orderBook,
        assetId,
        isYesToken,
        isNoToken,
      });
    };
    
    console.log(`📚 Setting up orderbook listener for symbol: ${symbol}`, {
      currentMarketSlug: this.marketInfo.slug,
      isStarted: this.isStarted,
      isDisposed: this.isDisposed,
      instanceId: this.instanceId,
    });
    
    // 立即监听事件（不等待 start，因为可能已经启动了）
    console.log(`📚 Registering orderbook event listener for symbol: ${symbol}`, {
      emitterType: typeof this.emitter,
      emitterOn: typeof this.emitter.on,
      currentListenersCount: (this.emitter as any).e?.orderbook?.length || 0,
      instanceId: this.instanceId,
      cachedDataCount: this.cachedOrderBooks.size,
    });
    this.emitter.on('orderbook', handler);
    console.log(`📚 Orderbook event listener registered for symbol: ${symbol}`, {
      newListenersCount: (this.emitter as any).e?.orderbook?.length || 0,
      instanceId: this.instanceId,
    });

    // 关键修复：不再发送缓存数据，让数据从 WebSocket 重新拉取
    // 这样可以确保每次市场切换时都从空状态开始，避免缓存带来的数据错乱
    console.log(`📚 Orderbook listener registered, waiting for fresh data from WebSocket (no cached data sent)`);
    
    const unsubscribe = () => {
      console.log(`📚 Removing orderbook listener for symbol: ${symbol}`);
      this.emitter.off('orderbook', handler);
      this.orderBookUnsubscribers.delete(key);
    };
    
    this.orderBookUnsubscribers.set(key, unsubscribe);
    return unsubscribe;
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }

    this.isDisposed = true;
    this.isStarted = false; // Reset start flag

    // Clear order polling interval
    if (this.orderPollInterval) {
      clearInterval(this.orderPollInterval);
      this.orderPollInterval = null;
    }

    // Clear previous order fills tracking
    this.previousOrderFills.clear();

    // Clear cached order books - 关键修复：确保完全清理缓存，防止数据错乱
    const cacheSizeBeforeClear = this.cachedOrderBooks.size;
    this.cachedOrderBooks.clear();
    console.log(`📚 [PolymarketExchange.dispose] Cleared ${cacheSizeBeforeClear} cached orderbook entries`);

    // 关键修复：立即取消注册 WebSocket 回调，防止旧实例收到新数据
    if (this.websocketCallbacks && this.marketInfo) {
      console.log(`📚 [PolymarketExchange.dispose] Unregistering WebSocket callbacks for market: ${this.marketInfo.slug}`, {
        instanceId: this.instanceId,
      });
      websocketService.unregisterCallbacks(this.marketInfo, this.websocketCallbacks);
      this.websocketCallbacks = null;
    }
    
    this.orderBookUnsubscribers.forEach((unsub) => unsub());
    this.orderBookUnsubscribers.clear();
    this.ohlcvUnsubscribers.forEach((unsub) => unsub());
    this.ohlcvUnsubscribers.clear();
    console.log('✅ PolymarketExchange disposed');
  }

  private async loadOrders(): Promise<void> {
    try {
      const polymarketOrders = await polymarketClient.getOpenOrders();
      
      // Convert Polymarket orders to our Order format
      const orders: Order[] = polymarketOrders.map((o: any) => {
        const order: Order = {
          id: o.order_id || o.id || '',
          status: OrderStatus.Open,
          symbol: this.marketInfo.slug,
          type: convertPolymarketOrderTypeToOrderType(o.order_type || 'GTC'),
          side: convertPolymarketSideToOrderSide(o.side || 'BUY'),
          price: parseFloat(o.price || '0'),
          amount: parseFloat(o.size || '0'),
          filled: parseFloat(o.filled || '0'),
          remaining: parseFloat(o.size || '0') - parseFloat(o.filled || '0'),
          reduceOnly: false,
          tokenId: o.token_id || o.asset_id,
        };
        return order;
      });

      // Detect order fills by comparing with previous fills
      orders.forEach((order) => {
        const previousFilled = this.previousOrderFills.get(order.id) || 0;
        const currentFilled = order.filled;
        
        // If filled amount increased, emit fill event
        if (currentFilled > previousFilled && currentFilled > 0) {
          const fillAmount = currentFilled - previousFilled;
          const fillEvent: OrderFillEvent = {
            side: order.side,
            amount: fillAmount,
            price: order.price,
            symbol: order.symbol,
            orderId: order.id,
          };
          this.emitter.emit('fill', fillEvent);
        }
        
        // Update previous fill amount
        this.previousOrderFills.set(order.id, currentFilled);
      });

      // Clean up fills for orders that no longer exist
      const currentOrderIds = new Set(orders.map(o => o.id));
      for (const orderId of this.previousOrderFills.keys()) {
        if (!currentOrderIds.has(orderId)) {
          this.previousOrderFills.delete(orderId);
        }
      }

      this.store.update({
        orders,
        loaded: {
          ...this.store.loaded,
          orders: true,
        },
      });
    } catch (error) {
      console.error('Failed to load orders:', error);
      this.store.update({
        loaded: {
          ...this.store.loaded,
          orders: true,
        },
      });
    }
  }

  private async loadPositions(): Promise<void> {
    try {
      const polymarketPositions = await polymarketClient.getPositions();
      
      // Convert Polymarket positions to our Position format
      const positions: Position[] = polymarketPositions
        .filter((p: any) => {
          // Filter positions for current market
          const tokenId = p.token_id || p.asset_id || '';
          return tokenId === this.marketInfo.yesAssetId || tokenId === this.marketInfo.noAssetId;
        })
        .map((p: any) => {
          const tokenId = p.token_id || p.asset_id || '';
          const isYes = tokenId === this.marketInfo.yesAssetId;
          const contracts = parseFloat(p.quantity || p.size || '0');
          const entryPrice = parseFloat(p.average_price || p.price || '0');
          const currentPrice = parseFloat(p.current_price || entryPrice);
          const notional = contracts * currentPrice;
          const unrealizedPnl = (currentPrice - entryPrice) * contracts;

          const position: Position = {
            symbol: this.marketInfo.slug,
            side: isYes ? PositionSide.Long : PositionSide.Short,
            entryPrice,
            notional,
            leverage: 1, // Polymarket doesn't use leverage
            unrealizedPnl,
            contracts,
            liquidationPrice: 0, // Not applicable for Polymarket
            tokenId,
            outcome: isYes ? 'yes' : 'no',
          };
          return position;
        });

      this.store.update({
        positions,
        loaded: {
          ...this.store.loaded,
          positions: true,
        },
      });
    } catch (error) {
      console.error('Failed to load positions:', error);
      this.store.update({
        loaded: {
          ...this.store.loaded,
          positions: true,
        },
      });
    }
  }
}
