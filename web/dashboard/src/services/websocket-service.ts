// WebSocket 实时数据订阅服务
import { MarketInfo, PriceChangeMessage, TokenPrice } from '@/types/polymarket-types';
import { generateMarketSlug, getCurrentPeriodTimestamp } from '@/utils/slug-generator';
import { marketDataFetcher } from '@/services/market-data-fetcher';
import type { CryptoSymbol, PeriodVariant } from '@/lib/market-config';

// Polymarket WebSocket 可以直接连接（不需要代理）
const WS_URL = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';

export interface WebSocketCallbacks {
  onPriceChange?: (yesPrice: TokenPrice | null, noPrice: TokenPrice | null) => void;
  onBookUpdate?: (assetId: string, bids: any[], asks: any[]) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
  onError?: (error: Error) => void;
}

interface SubscribedMarket {
  slug: string;
  yesAssetId: string;
  noAssetId: string;
  symbol: CryptoSymbol;
  period: PeriodVariant;
  timestamp: number; // 周期开始时间戳
  subscribedAt: number; // 订阅时间
}

export class WebSocketService {
  private ws: WebSocket | null = null;
  private marketInfo: MarketInfo | null = null;
  private callbacks: WebSocketCallbacks = {};
  private isConnecting = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 5000;
  private pingInterval: number | null = null;
  private connectionTimeout: number | null = null;
  private yesPrice: TokenPrice | null = null;
  private noPrice: TokenPrice | null = null;
  private isSubscribed = false; // Track subscription state
  
  // 新的订阅管理数据结构
  private subscribedMarkets: Map<string, SubscribedMarket> = new Map();
  private subscribedAssetIds: Set<string> = new Set();
  private callbacksByAssetId: Map<string, WebSocketCallbacks[]> = new Map();
  private callbacksByMarketSlug: Map<string, WebSocketCallbacks[]> = new Map();
  private periodicCheckInterval: number | null = null;

  /**
   * 计算当前应该订阅的4个市场列表（BTC/ETH × 15m/1h）
   */
  private calculateActiveMarkets(): Array<{
    slug: string;
    symbol: CryptoSymbol;
    period: PeriodVariant;
    timestamp: number;
  }> {
    const markets: Array<{
      slug: string;
      symbol: CryptoSymbol;
      period: PeriodVariant;
      timestamp: number;
    }> = [];
    
    const symbols: Array<CryptoSymbol> = ['BTC', 'ETH', 'SOL', 'XRP'];
    const periods: Array<PeriodVariant> = ['15m', '1h'];
    
    for (const symbol of symbols) {
      for (const period of periods) {
        const timestamp = getCurrentPeriodTimestamp(period);
        const slug = generateMarketSlug(timestamp, symbol, period);
        markets.push({
          slug,
          symbol,
          period,
          timestamp,
        });
      }
    }
    
    return markets;
  }

  /**
   * 每15分钟检测一次，自动切换过期市场
   */
  private startPeriodicCheck(): void {
    // 清除旧的定时器
    if (this.periodicCheckInterval) {
      clearInterval(this.periodicCheckInterval);
    }
    
    // 立即执行一次
    this.periodicCheck();
    
    // 每15分钟执行一次
    this.periodicCheckInterval = window.setInterval(() => {
      this.periodicCheck();
    }, 15 * 60 * 1000); // 15分钟 = 900000毫秒
  }

  private stopPeriodicCheck(): void {
    if (this.periodicCheckInterval) {
      clearInterval(this.periodicCheckInterval);
      this.periodicCheckInterval = null;
    }
  }

  private async periodicCheck(): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    
    console.log('🔄 [PeriodicCheck] 开始检测市场订阅状态...');
    
    try {
      // 计算当前应该订阅的4个市场
      const activeMarkets = this.calculateActiveMarkets();
      
      // 获取所有市场的 marketInfo（包含 assetIds）
      const marketInfos = await Promise.all(
        activeMarkets.map(market => 
          marketDataFetcher.fetchMarketInfo(market.slug)
        )
      );
      
      // 过滤掉获取失败的市场
      const validMarkets = marketInfos
        .map((info, index) => {
          if (!info) {
            console.warn(`⚠️ [PeriodicCheck] 无法获取市场信息: ${activeMarkets[index].slug}`);
            return null;
          }
          return {
            ...activeMarkets[index],
            yesAssetId: info.yesAssetId,
            noAssetId: info.noAssetId,
          };
        })
        .filter((m): m is NonNullable<typeof m> => m !== null);
      
      // 计算需要添加和取消的订阅
      const currentSlugs = new Set(this.subscribedMarkets.keys());
      const targetSlugs = new Set(validMarkets.map(m => m.slug));
      
      // 需要取消的订阅（过期市场）
      const toUnsubscribe: string[] = [];
      for (const slug of currentSlugs) {
        if (!targetSlugs.has(slug)) {
          const market = this.subscribedMarkets.get(slug)!;
          toUnsubscribe.push(market.yesAssetId, market.noAssetId);
          this.subscribedMarkets.delete(slug);
          console.log(`🗑️ [PeriodicCheck] 取消过期市场订阅: ${slug}`);
        }
      }
      
      // 需要添加的订阅（新市场）
      const toSubscribe: Array<{ assetIds: string[]; market: typeof validMarkets[0] }> = [];
      for (const market of validMarkets) {
        if (!currentSlugs.has(market.slug)) {
          toSubscribe.push({
            assetIds: [market.yesAssetId, market.noAssetId],
            market,
          });
          this.subscribedMarkets.set(market.slug, {
            slug: market.slug,
            yesAssetId: market.yesAssetId,
            noAssetId: market.noAssetId,
            symbol: market.symbol,
            period: market.period,
            timestamp: market.timestamp,
            subscribedAt: Date.now(),
          });
          console.log(`➕ [PeriodicCheck] 添加新市场订阅: ${market.slug}`);
        }
      }
      
      // 执行取消订阅
      if (toUnsubscribe.length > 0) {
        await this.unsubscribeAssets(toUnsubscribe);
      }
      
      // 执行添加订阅
      for (const { assetIds, market } of toSubscribe) {
        await this.subscribeAssets(assetIds);
        // 更新 subscribedAssetIds
        assetIds.forEach(id => this.subscribedAssetIds.add(id));
      }
      
      console.log(`✅ [PeriodicCheck] 检测完成. 当前订阅: ${this.subscribedMarkets.size} 个市场`);
    } catch (error) {
      console.error('❌ [PeriodicCheck] 检测失败:', error);
    }
  }

  /**
   * 订阅指定的 asset IDs
   */
  private async subscribeAssets(assetIds: string[]): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn('⚠️ Cannot subscribe: WebSocket not ready');
      return;
    }
    
    const subscribeMessage = {
      assets_ids: assetIds,
      operation: 'subscribe',
      type: 'market',
    };
    
    try {
      console.log('📡 Subscribing to assets:', assetIds.map(id => id.substring(0, 20) + '...'));
      this.ws.send(JSON.stringify(subscribeMessage));
    } catch (error) {
      console.error('❌ Error sending subscription message:', error);
      throw error;
    }
  }

  /**
   * 取消订阅指定的 asset IDs
   */
  private async unsubscribeAssets(assetIds: string[]): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn('⚠️ Cannot unsubscribe: WebSocket not ready');
      return;
    }
    
    const unsubscribeMessage = {
      assets_ids: assetIds,
      operation: 'unsubscribe',
      type: 'market',
    };
    
    try {
      console.log('📡 Unsubscribing from assets:', assetIds.map(id => id.substring(0, 20) + '...'));
      this.ws.send(JSON.stringify(unsubscribeMessage));
      
      // 从 subscribedAssetIds 中移除
      assetIds.forEach(id => this.subscribedAssetIds.delete(id));
    } catch (error) {
      console.error('❌ Error sending unsubscribe message:', error);
      throw error;
    }
  }

  /**
   * 注册回调（支持多个 exchange 订阅同一个市场）
   */
  private registerCallbacks(marketInfo: MarketInfo, callbacks: WebSocketCallbacks): void {
    const assetIds = [marketInfo.yesAssetId, marketInfo.noAssetId];
    
    assetIds.forEach(assetId => {
      if (!this.callbacksByAssetId.has(assetId)) {
        this.callbacksByAssetId.set(assetId, []);
      }
      const callbacksList = this.callbacksByAssetId.get(assetId)!;
      // 避免重复添加相同的回调
      if (!callbacksList.includes(callbacks)) {
        callbacksList.push(callbacks);
      }
    });
    
    // 也按 market slug 注册（用于快速查找）
    if (!this.callbacksByMarketSlug.has(marketInfo.slug)) {
      this.callbacksByMarketSlug.set(marketInfo.slug, []);
    }
    const marketCallbacks = this.callbacksByMarketSlug.get(marketInfo.slug)!;
    if (!marketCallbacks.includes(callbacks)) {
      marketCallbacks.push(callbacks);
    }
  }

  /**
   * 取消注册回调（不取消订阅）
   */
  unregisterCallbacks(marketInfo: MarketInfo, callbacks: WebSocketCallbacks): void {
    const assetIds = [marketInfo.yesAssetId, marketInfo.noAssetId];
    
    assetIds.forEach(assetId => {
      const callbacksList = this.callbacksByAssetId.get(assetId);
      if (callbacksList) {
        const index = callbacksList.indexOf(callbacks);
        if (index > -1) {
          callbacksList.splice(index, 1);
        }
        // 如果该 asset 没有回调了，清理映射（但保留订阅）
        if (callbacksList.length === 0) {
          this.callbacksByAssetId.delete(assetId);
        }
      }
    });
    
    // 清理 market slug 映射
    const marketCallbacks = this.callbacksByMarketSlug.get(marketInfo.slug);
    if (marketCallbacks) {
      const index = marketCallbacks.indexOf(callbacks);
      if (index > -1) {
        marketCallbacks.splice(index, 1);
      }
      if (marketCallbacks.length === 0) {
        this.callbacksByMarketSlug.delete(marketInfo.slug);
      }
    }
  }

  async connect(marketInfo: MarketInfo, callbacks: WebSocketCallbacks = {}): Promise<void> {
    // 如果已连接，只添加新订阅（如果未订阅），不取消旧订阅
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const newAssetIds = [marketInfo.yesAssetId, marketInfo.noAssetId];
      
      // 如果市场改变了，清空旧价格（避免显示错误的价格）
      if (this.marketInfo && 
          (this.marketInfo.yesAssetId !== marketInfo.yesAssetId || 
           this.marketInfo.noAssetId !== marketInfo.noAssetId)) {
        this.yesPrice = null;
        this.noPrice = null;
      }
      
      // 只添加未订阅的 asset IDs
      const toSubscribe = newAssetIds.filter(id => !this.subscribedAssetIds.has(id));
      if (toSubscribe.length > 0) {
        await this.subscribeAssets(toSubscribe);
        toSubscribe.forEach(id => this.subscribedAssetIds.add(id));
      }
      
      // 注册回调（支持多个 exchange 订阅同一个市场）
      this.registerCallbacks(marketInfo, callbacks);
      
      // 更新当前 marketInfo（用于价格更新时的匹配）
      this.marketInfo = marketInfo;
      
      // 如果还没有启动定期检测，启动它
      if (!this.periodicCheckInterval) {
        this.startPeriodicCheck();
      }
      
      // 调用连接回调
      callbacks.onConnected?.();
      return;
    }

    if (this.isConnecting) {
      console.log('⏳ WebSocket connection already in progress, registering callbacks...', {
        newCallbacks: Object.keys(callbacks),
        hasOnBookUpdate: !!callbacks.onBookUpdate,
      });
      // 即使正在连接，也注册回调，以便连接完成后可以使用
      this.registerCallbacks(marketInfo, callbacks);
      return;
    }
    
    // 首次连接逻辑
    this.marketInfo = marketInfo;
    this.callbacks = callbacks;
    this.isConnecting = true;
    this.isSubscribed = false;
    
    console.log('📚 [WebSocketService] Setting initial callbacks:', {
      callbacks: Object.keys(callbacks),
      hasOnBookUpdate: !!callbacks.onBookUpdate,
    });

    return new Promise((resolve, reject) => {
      let resolved = false;
      let rejected = false;

      const cleanup = () => {
        if (this.connectionTimeout) {
          clearTimeout(this.connectionTimeout);
          this.connectionTimeout = null;
        }
        this.isConnecting = false;
      };

      const safeResolve = () => {
        if (!resolved && !rejected) {
          resolved = true;
          cleanup();
          resolve();
        }
      };

      const safeReject = (error: Error) => {
        if (!resolved && !rejected) {
          rejected = true;
          cleanup();
          reject(error);
        }
      };

      try {
        const marketSlug = this.marketInfo?.slug || 'unknown';
        console.log(`🔌 Connecting to Polymarket WebSocket for market: ${marketSlug}`, WS_URL);
        this.ws = new WebSocket(WS_URL);

        this.connectionTimeout = window.setTimeout(() => {
          if (this.ws && this.ws.readyState !== WebSocket.OPEN) {
            console.error('❌ WebSocket connection timeout');
            this.ws.close();
            safeReject(new Error('WebSocket connection timeout'));
          }
        }, 10000);

        this.ws.onopen = async () => {
          const marketSlug = this.marketInfo?.slug || 'unknown';
          console.log('✅ Polymarket WebSocket connected', {
            marketSlug,
            callbacks: Object.keys(this.callbacks),
            hasOnBookUpdate: !!this.callbacks.onBookUpdate,
          });
          this.reconnectAttempts = 0;
          
          // 注册回调
          if (this.marketInfo) {
            this.registerCallbacks(this.marketInfo, this.callbacks);
          }
          
          setTimeout(async () => {
            // 订阅当前市场
            if (this.marketInfo) {
              const assetIds = [this.marketInfo.yesAssetId, this.marketInfo.noAssetId];
              const toSubscribe = assetIds.filter(id => !this.subscribedAssetIds.has(id));
              if (toSubscribe.length > 0) {
                await this.subscribeAssets(toSubscribe);
                toSubscribe.forEach(id => this.subscribedAssetIds.add(id));
              }
              this.isSubscribed = true;
            }
            
            // 启动定期检测
            if (!this.periodicCheckInterval) {
              this.startPeriodicCheck();
            }
            
            this.startPingTimer();
          }, 100);
          
          this.callbacks.onConnected?.();
          safeResolve();
        };

        this.ws.onmessage = (event) => {
          const message = event.data;
          if (message === 'PING') {
            this.sendPong();
          } else if (message !== 'PONG') {
            this.handleMessage(message);
          }
        };

        this.ws.onclose = (event) => {
          cleanup();
          this.stopPingTimer();
          
          if (!resolved) {
            // If connection was never established, don't try to reconnect
            if (this.reconnectAttempts === 0) {
              safeReject(new Error(`WebSocket closed before connection established (code: ${event.code})`));
              return;
            }
          }
          
          console.warn(`⚠️ Polymarket WebSocket closed (code: ${event.code}, reason: ${event.reason || 'none'})`);
          this.callbacks.onDisconnected?.();
          
          // Only attempt reconnect if connection was previously established
          if (resolved) {
            this.attemptReconnect();
          }
        };

        this.ws.onerror = (error) => {
          console.error('❌ Polymarket WebSocket error:', error);
          const errorMessage = 'WebSocket connection error';
          this.callbacks.onError?.(new Error(errorMessage));
          
          // Don't reject here if connection is already established, let onclose handle it
          if (!resolved) {
            safeReject(new Error(errorMessage));
          }
        };
      } catch (error) {
        cleanup();
        safeReject(error instanceof Error ? error : new Error('Failed to create WebSocket'));
      }
    });
  }


  private handleMessage(data: string): void {
    try {
      const message = JSON.parse(data);

      // 根据 asset_id 路由到对应的回调
      if (message.event_type === 'price_change' || message.type === 'price_change' || message.price_changes) {
        this.handlePriceChange(message as PriceChangeMessage);
      } else if (message.event_type === 'book' || message.type === 'book') {
        this.handleBookUpdate(message);
      } else if (message.asset_id && (message.best_ask || message.best_bid)) {
        this.handleSinglePriceUpdate(message);
      }
    } catch (error) {
      console.error('❌ Error parsing WebSocket message:', error);
    }
  }

  private handlePriceChange(message: any): void {
    const priceChanges = message.price_changes || [];
    if (priceChanges.length === 0) return;

    // 按 asset_id 分组处理价格变化
    const priceUpdatesByAsset: Map<string, TokenPrice> = new Map();

    for (const change of priceChanges) {
      const assetId = change.asset_id;
      if (!assetId) continue;

      const bestAsk = parseFloat(change.best_ask || '0');
      const bestBid = parseFloat(change.best_bid || '0');

      if (bestAsk > 0 || bestBid > 0) {
        priceUpdatesByAsset.set(assetId, {
          bestAsk: bestAsk > 0 ? Math.round(bestAsk * 10000) / 10000 : 0.5,
          bestBid: bestBid > 0 ? Math.round(bestBid * 10000) / 10000 : 0.5,
        });
      }
    }

    // 为每个 asset_id 找到对应的回调并分发
    for (const [assetId, price] of priceUpdatesByAsset.entries()) {
      const callbacksList = this.callbacksByAssetId.get(assetId) || [];
      
      if (callbacksList.length > 0) {
        // 找到对应的市场信息（通过 assetId 找到 market）
        let yesAssetId: string | null = null;
        let noAssetId: string | null = null;
        
        // 查找包含此 assetId 的市场
        for (const [slug, market] of this.subscribedMarkets.entries()) {
          if (market.yesAssetId === assetId) {
            yesAssetId = assetId;
            noAssetId = market.noAssetId;
            break;
          } else if (market.noAssetId === assetId) {
            yesAssetId = market.yesAssetId;
            noAssetId = assetId;
            break;
          }
        }
        
        // 如果没有找到，尝试从回调映射中推断
        if (!yesAssetId || !noAssetId) {
          // 查找所有包含此 assetId 的回调，找到对应的另一个 assetId
          for (const [slug, callbacks] of this.callbacksByMarketSlug.entries()) {
            if (callbacks.some(cb => callbacksList.includes(cb))) {
              const market = this.subscribedMarkets.get(slug);
              if (market) {
                yesAssetId = market.yesAssetId;
                noAssetId = market.noAssetId;
                break;
              }
            }
          }
        }
        
        // 为每个回调分发价格更新
        callbacksList.forEach(callbacks => {
          if (callbacks.onPriceChange) {
            const yesPrice = assetId === yesAssetId ? price : null;
            const noPrice = assetId === noAssetId ? price : null;
            callbacks.onPriceChange(yesPrice, noPrice);
          }
        });
        
        // 更新全局价格缓存（用于 getPrices() 方法）
        // 如果这是当前 marketInfo 的 assetId，更新 this.yesPrice 和 this.noPrice
        if (this.marketInfo) {
          if (assetId === this.marketInfo.yesAssetId) {
            this.yesPrice = price;
          } else if (assetId === this.marketInfo.noAssetId) {
            this.noPrice = price;
          }
        }
      }
    }
  }

  private handleSinglePriceUpdate(message: any): void {
    const assetId = message.asset_id;
    const bestAsk = parseFloat(message.best_ask || message.ask || '0');
    const bestBid = parseFloat(message.best_bid || message.bid || '0');

    if (!assetId || (!bestAsk && !bestBid)) return;

    const price: TokenPrice = {
      bestAsk: bestAsk > 0 ? Math.round(bestAsk * 10000) / 10000 : 0.5,
      bestBid: bestBid > 0 ? Math.round(bestBid * 10000) / 10000 : 0.5,
    };

    // 找到对应的回调
    const callbacksList = this.callbacksByAssetId.get(assetId) || [];
    
    if (callbacksList.length > 0) {
      // 查找对应的市场信息
      let yesAssetId: string | null = null;
      let noAssetId: string | null = null;
      
      for (const [slug, market] of this.subscribedMarkets.entries()) {
        if (market.yesAssetId === assetId) {
          yesAssetId = assetId;
          noAssetId = market.noAssetId;
          break;
        } else if (market.noAssetId === assetId) {
          yesAssetId = market.yesAssetId;
          noAssetId = assetId;
          break;
        }
      }
      
      // 为每个回调分发价格更新
      callbacksList.forEach(callbacks => {
        if (callbacks.onPriceChange) {
          const yesPrice = assetId === yesAssetId ? price : null;
          const noPrice = assetId === noAssetId ? price : null;
          callbacks.onPriceChange(yesPrice, noPrice);
        }
      });
      
      // 更新全局价格缓存（用于 getPrices() 方法）
      // 如果这是当前 marketInfo 的 assetId，更新 this.yesPrice 和 this.noPrice
      if (this.marketInfo) {
        if (assetId === this.marketInfo.yesAssetId) {
          this.yesPrice = price;
        } else if (assetId === this.marketInfo.noAssetId) {
          this.noPrice = price;
        }
      }
    }
  }

  private handleBookUpdate(message: any): void {
    const { asset_id, buys, sells, bids, asks } = message;
    
    if (!asset_id) return;
    
    console.log('📚 Received book update message:', {
      event_type: message.event_type,
      asset_id: asset_id?.substring(0, 20) + '...',
      has_buys: !!message.buys,
      has_sells: !!message.sells,
      has_bids: !!message.bids,
      has_asks: !!message.asks,
      buys_count: message.buys?.length || 0,
      sells_count: message.sells?.length || 0,
      bids_count: message.bids?.length || 0,
      asks_count: message.asks?.length || 0,
    });

    // 根据官方文档，book 消息包含 buys 和 sells 字段
    // 每个元素是 {price: string, size: string}
    // buys = 买单（bids），sells = 卖单（asks）
    // 优先使用 buys/sells（官方文档格式），如果没有则使用 bids/asks
    const buyOrders = buys || bids || [];
    const sellOrders = sells || asks || [];
    
    console.log('📚 Processed order book:', {
      asset_id: asset_id?.substring(0, 20) + '...',
      buyOrders_count: buyOrders.length,
      sellOrders_count: sellOrders.length,
      first_buy: buyOrders[0],
      first_sell: sellOrders[0],
    });
    
    // 计算最佳买卖价并更新价格
    if (buyOrders.length > 0 || sellOrders.length > 0) {
      let bestBid = 0;
      let bestAsk = 0;
      
      if (buyOrders.length > 0) {
        const sortedBuys = [...buyOrders].sort((a, b) => {
          const priceA = parseFloat(a.price || a[0] || '0');
          const priceB = parseFloat(b.price || b[0] || '0');
          return priceB - priceA; // 降序排列，最高价在前
        });
        bestBid = parseFloat(sortedBuys[0]?.price || sortedBuys[0]?.[0] || '0');
      }
      
      if (sellOrders.length > 0) {
        const sortedSells = [...sellOrders].sort((a, b) => {
          const priceA = parseFloat(a.price || a[0] || '0');
          const priceB = parseFloat(b.price || b[0] || '0');
          return priceA - priceB; // 升序排列，最低价在前
        });
        bestAsk = parseFloat(sortedSells[0]?.price || sortedSells[0]?.[0] || '0');
      }
      
      if (bestBid > 0 || bestAsk > 0) {
        this.handleSinglePriceUpdate({
          asset_id: asset_id,
          best_bid: bestBid.toString(),
          best_ask: bestAsk.toString(),
        });
      }
    }
    
    // 根据 asset_id 路由到对应的回调
    const callbacksList = this.callbacksByAssetId.get(asset_id) || [];
    
    if (callbacksList.length > 0) {
      console.log('📚 Calling onBookUpdate callbacks', {
        assetId: asset_id?.substring(0, 20) + '...',
        bidsCount: buyOrders.length,
        asksCount: sellOrders.length,
        callbacksCount: callbacksList.length,
        // 关键修复：显示所有注册了该 assetId 的市场，用于调试
        registeredMarkets: Array.from(this.callbacksByMarketSlug.entries())
          .filter(([slug, callbacks]) => callbacks.some(cb => callbacksList.includes(cb)))
          .map(([slug]) => slug),
      });
      
      // 关键修复：过滤掉无效的回调（可能来自已销毁的 Exchange 实例）
      // 由于 WebSocket 同时订阅多个市场，需要确保只调用当前活跃市场的回调
      const validCallbacks = callbacksList.filter(callbacks => {
        // 检查回调是否还存在于某个活跃市场中
        for (const [slug, marketCallbacks] of this.callbacksByMarketSlug.entries()) {
          if (marketCallbacks.includes(callbacks)) {
            return true; // 回调仍然注册在某个市场中
          }
        }
        return false; // 回调已经不在任何市场中，可能是已销毁的实例
      });
      
      if (validCallbacks.length !== callbacksList.length) {
        console.warn(`⚠️ [WebSocket] Filtered out ${callbacksList.length - validCallbacks.length} invalid callbacks for asset_id: ${asset_id?.substring(0, 20)}...`);
      }
      
      validCallbacks.forEach(callbacks => {
        if (callbacks.onBookUpdate) {
          try {
            callbacks.onBookUpdate(asset_id, buyOrders, sellOrders);
          } catch (error) {
            console.error('❌ Error in onBookUpdate callback:', error);
          }
        }
      });
    } else {
      // 如果没有回调，说明这个市场已经过期，但消息还在流中（正常情况）
      console.debug('📚 No callbacks for asset_id:', asset_id?.substring(0, 20) + '...');
    }
  }

  private startPingTimer(): void {
    this.stopPingTimer();
    this.pingInterval = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send('PING');
      }
    }, 10000);
  }

  private stopPingTimer(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private sendPong(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send('PONG');
    }
  }

  private async attemptReconnect(): Promise<void> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error(`❌ Max reconnection attempts (${this.maxReconnectAttempts}) reached. Stopping reconnection.`);
      this.callbacks.onError?.(new Error('Max reconnection attempts reached'));
      return;
    }

    // Don't reconnect if already connecting or connected
    if (this.isConnecting || (this.ws && this.ws.readyState === WebSocket.OPEN)) {
      console.log('⏳ Already connecting or connected, skipping reconnect attempt');
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(this.reconnectDelay * this.reconnectAttempts, 30000); // Max 30 seconds
    console.log(`🔄 Attempting to reconnect (${this.reconnectAttempts}/${this.maxReconnectAttempts}) in ${delay}ms...`);
    
    await new Promise((resolve) => setTimeout(resolve, delay));

    // Double-check state before reconnecting
    if (this.marketInfo && !this.isConnecting && (!this.ws || this.ws.readyState === WebSocket.CLOSED)) {
      try {
        await this.connect(this.marketInfo, this.callbacks);
      } catch (error) {
        console.error('❌ Reconnection failed:', error);
        // Continue trying if not at max attempts
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
          this.attemptReconnect();
        }
      }
    } else {
      console.log('⏸️ Reconnect cancelled - connection state changed');
    }
  }

  disconnect(): void {
    const oldMarketSlug = this.marketInfo?.slug || 'unknown';
    console.log(`🔌 Disconnecting WebSocket for market: ${oldMarketSlug}`);
    
    this.stopPingTimer();
    this.stopPeriodicCheck();
    
    if (this.connectionTimeout) {
      clearTimeout(this.connectionTimeout);
      this.connectionTimeout = null;
    }
    
    // 移除所有事件监听器，避免旧的回调被调用
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      
      // 关闭 WebSocket
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
      }
      this.ws = null;
    }
    
    // 清空回调，避免旧的回调被调用
    this.callbacks = {};
    this.callbacksByAssetId.clear();
    this.callbacksByMarketSlug.clear();
    
    // 重置状态
    this.marketInfo = null;
    this.yesPrice = null;
    this.noPrice = null;
    this.isSubscribed = false;
    this.isConnecting = false;
    this.reconnectAttempts = 0;
    
    // 清空订阅状态（可选：如果需要完全清理）
    // this.subscribedMarkets.clear();
    // this.subscribedAssetIds.clear();
    
    console.log(`✅ WebSocket disconnected for market: ${oldMarketSlug}`);
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  getPrices(): { yesPrice: TokenPrice | null; noPrice: TokenPrice | null } {
    return {
      yesPrice: this.yesPrice,
      noPrice: this.noPrice,
    };
  }

  /**
   * 手动触发重新订阅（用于重试机制）
   */
  async resubscribe(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.marketInfo) {
      console.log('🔄 Manually triggering resubscription');
      const assetIds = [this.marketInfo.yesAssetId, this.marketInfo.noAssetId];
      const toSubscribe = assetIds.filter(id => !this.subscribedAssetIds.has(id));
      if (toSubscribe.length > 0) {
        await this.subscribeAssets(toSubscribe);
        toSubscribe.forEach(id => this.subscribedAssetIds.add(id));
      }
      this.isSubscribed = true;
    } else {
      const warningMsg = `无法重新订阅: WebSocket ${this.ws ? (this.ws.readyState === WebSocket.OPEN ? '已连接' : '未连接') : '不存在'}, marketInfo ${this.marketInfo ? '存在' : '不存在'}`;
      console.warn(`⚠️ ${warningMsg}`);
      this.callbacks.onError?.(new Error(warningMsg));
    }
  }

  /**
   * 检查是否已连接并订阅
   */
  isConnectedAndSubscribed(): boolean {
    return this.ws?.readyState === WebSocket.OPEN && this.isSubscribed && !!this.marketInfo;
  }
}

export const websocketService = new WebSocketService();
