// Polymarket CLOB 客户端封装
import { ClobClient, Chain, Side as ClobSide, OrderType as ClobOrderType, AssetType } from '@/lib/clob-client';
import type { OrderResponse as ClobOrderResponse } from '@/lib/clob-client';
import { Wallet } from '@ethersproject/wallet';
import { AccountConfig, OrderRequest, OrderResponse, OrderType, Side } from '@/types/polymarket-types';
import { loadAccountConfig, loadDecryptedAccountConfig } from './storage-service';
import { decryptText, isEncrypted } from '@/utils/encryption';

export class PolymarketClient {
  private client: ClobClient | null = null;
  private isInitialized = false;
  private credentials: { key: string; secret: string; passphrase: string } | null = null;

  async initialize(config?: AccountConfig): Promise<void> {
    if (this.isInitialized && this.client) {
      return;
    }

    // 如果传入了配置，需要检查并解密私钥；否则从存储加载并解密
    let accountConfig: AccountConfig | null;
    if (config) {
      // 如果传入的配置中私钥是加密的，需要解密
      if (config.privateKey && isEncrypted(config.privateKey)) {
        try {
          const decryptedKey = await decryptText(config.privateKey);
          accountConfig = {
            ...config,
            privateKey: decryptedKey,
          };
        } catch (error) {
          console.error('❌ Failed to decrypt private key:', error);
          throw new Error('Failed to decrypt private key');
        }
      } else {
        accountConfig = config;
      }
    } else {
      accountConfig = await loadDecryptedAccountConfig();
    }
    
    if (!accountConfig || !accountConfig.privateKey) {
      throw new Error('Account configuration not found. Please configure your account first.');
    }

    try {
      const wallet = new Wallet(accountConfig.privateKey);

      if (accountConfig.apiKey && accountConfig.apiSecret && accountConfig.apiPassphrase) {
        this.credentials = {
          key: accountConfig.apiKey,
          secret: accountConfig.apiSecret,
          passphrase: accountConfig.apiPassphrase,
        };
      } else {
        const tempClient = new ClobClient(
          'https://clob.polymarket.com',
          Chain.POLYGON,
          wallet
        );

        const creds = await tempClient.createOrDeriveApiKey();
        this.credentials = {
          key: creds.key,
          secret: creds.secret,
          passphrase: creds.passphrase,
        };

        if (config) {
          config.apiKey = creds.key;
          config.apiSecret = creds.secret;
          config.apiPassphrase = creds.passphrase;
        }
      }

      this.client = new ClobClient(
        'https://clob.polymarket.com',
        Chain.POLYGON,
        wallet,
        this.credentials,
        2,
        accountConfig.funderAddress || undefined
      );

      this.isInitialized = true;
      console.log('✅ Polymarket CLOB client initialized');
    } catch (error) {
      console.error('❌ Failed to initialize CLOB client:', error);
      throw error;
    }
  }

  isReady(): boolean {
    return this.isInitialized && this.client !== null;
  }

  reset(): void {
    this.client = null;
    this.isInitialized = false;
    this.credentials = null;
  }

  async placeOrder(request: OrderRequest): Promise<OrderResponse> {
    if (!this.client || !this.isReady()) {
      return {
        success: false,
        errorMsg: 'Client not initialized',
      };
    }

    try {
      if (!request.tokenId || !request.price || !request.size) {
        const missing = [];
        if (!request.tokenId) missing.push('tokenId');
        if (!request.price) missing.push('price');
        if (!request.size) missing.push('size');
        return {
          success: false,
          errorMsg: `Missing required parameters: ${missing.join(', ')}`,
        };
      }

      const price = typeof request.price === 'string' ? parseFloat(request.price) : request.price;
      const size = typeof request.size === 'string' ? parseFloat(request.size) : request.size;

      if (isNaN(price) || price <= 0 || price > 1) {
        return {
          success: false,
          errorMsg: `Invalid price: ${request.price} (must be between 0 and 1)`,
        };
      }

      if (isNaN(size) || size <= 0) {
        return {
          success: false,
          errorMsg: `Invalid size: ${request.size} (must be greater than 0)`,
        };
      }

      const signedOrder = await this.client.createOrder({
        tokenID: request.tokenId,
        price: price,
        size: size,
        side: request.side === Side.BUY ? ClobSide.BUY : ClobSide.SELL,
      });

      let clobOrderType: ClobOrderType;
      switch (request.orderType) {
        case OrderType.FOK:
          clobOrderType = ClobOrderType.FOK;
          break;
        case OrderType.FAK:
          clobOrderType = ClobOrderType.FAK;
          break;
        case OrderType.GTD:
          clobOrderType = ClobOrderType.GTD;
          break;
        default:
          clobOrderType = ClobOrderType.GTC;
      }

      const response: ClobOrderResponse = await this.client.postOrder(
        signedOrder,
        clobOrderType,
        false
      );

      if (response.success) {
        // 触发订单提交事件，通知仓位刷新
        window.dispatchEvent(new CustomEvent('orderPlaced', {
          detail: {
            orderId: response.orderID || '',
            tokenId: request.tokenId,
            side: request.side,
            size: request.size,
            price: request.price,
          }
        }));
        
        return {
          success: true,
          orderId: response.orderID,
          orderHashes: response.transactionsHashes || [],
        };
      } else {
        return {
          success: false,
          errorMsg: response.errorMsg || 'Order placement failed',
          errorDetails: response,
        };
      }
    } catch (error) {
      return {
        success: false,
        errorMsg: error instanceof Error ? error.message : 'Unknown error',
        errorDetails: error,
      };
    }
  }

  async cancelOrder(orderId: string): Promise<boolean> {
    if (!this.client || !this.isReady()) {
      console.warn('⚠️ Cannot cancel order: client not initialized');
      return false;
    }

    if (!orderId || orderId.trim() === '') {
      console.error('❌ Cannot cancel order: orderId is empty');
      return false;
    }

    try {
      console.log('🔄 Canceling order:', { orderId });
      const response = await this.client.cancelOrder({ orderID: orderId });
      
      // 检查响应格式
      // 成功时可能返回 { success: true } 或空对象，或者直接返回数据
      // 错误时返回 { error: string } 或 { success: false, errorMsg: string }
      if (response && typeof response === 'object') {
        // 如果有 error 字段，说明请求失败
        if ('error' in response) {
          console.error('❌ Failed to cancel order:', { 
            orderId, 
            error: response.error,
            status: response.status 
          });
          return false;
        }
        
        // 如果有 success 字段，使用它
        if ('success' in response) {
          if (response.success) {
            console.log('✅ Order cancelled successfully:', { orderId });
            return true;
          } else {
            console.error('❌ Failed to cancel order:', { 
              orderId, 
              errorMsg: response.errorMsg || 'Unknown error' 
            });
            return false;
          }
        }
        
        // 如果没有 success 字段但也没有 error 字段，可能是成功响应
        // 某些 API 在成功时可能返回空对象或其他格式
        console.log('✅ Order cancelled (no explicit success field):', { orderId, response });
        return true;
      }
      
      // 如果响应不是对象，可能是字符串或其他格式
      console.log('✅ Order cancelled (unexpected response format):', { orderId, response });
      return true;
    } catch (error) {
      console.error('❌ Error canceling order:', { 
        orderId, 
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined
      });
      return false;
    }
  }

  async getOrderBook(tokenId: string) {
    if (!this.client || !this.isReady()) {
      throw new Error('Client not initialized');
    }

    try {
      const book = await this.client.getOrderBook(tokenId);
      return {
        market: book.market,
        assetId: book.asset_id,
        hash: book.hash,
        timestamp: book.timestamp,
        bids: book.bids.map((b: any) => ({ price: b.price, size: b.size })),
        asks: book.asks.map((a: any) => ({ price: a.price, size: a.size })),
        minOrderSize: book.min_order_size || '0',
        tickSize: book.tick_size || '0.01',
      };
    } catch (error) {
      console.error('❌ Failed to fetch order book', { tokenId, error });
      throw error;
    }
  }

  async getPrice(tokenId: string): Promise<{ bestAsk: number; bestBid: number } | null> {
    try {
      const book = await this.getOrderBook(tokenId);
      if (book.asks.length > 0 && book.bids.length > 0) {
        return {
          bestAsk: parseFloat(book.asks[0].price),
          bestBid: parseFloat(book.bids[0].price),
        };
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  async getMidpoint(tokenId: string): Promise<number | null> {
    if (!this.client || !this.isReady()) {
      return null;
    }

    try {
      const midpoint = await this.client.getMidpoint(tokenId);
      return parseFloat(midpoint.mid);
    } catch (error) {
      return null;
    }
  }

  async getOpenOrders() {
    if (!this.client || !this.isReady()) {
      return [];
    }

    try {
      const orders = await this.client.getOpenOrders();
      return Array.isArray(orders) ? orders : [];
    } catch (error) {
      console.error('❌ Failed to fetch open orders', { error });
      return [];
    }
  }

  async getPositions(signal?: AbortSignal) {
    if (!this.client || !this.isReady()) {
      return [];
    }

    try {
      const accountConfig = await loadDecryptedAccountConfig();
      if (!accountConfig || !accountConfig.funderAddress) {
        return [];
      }

      const PROXY_API_URL = import.meta.env.VITE_PROXY_API_URL || 'http://localhost:3001';
      const url = `${PROXY_API_URL}/api/data/positions?user=${accountConfig.funderAddress}`;
      
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: signal,
      });

      if (signal?.aborted || !response.ok) {
        return [];
      }

      const positions = await response.json();
      return Array.isArray(positions) ? positions : [];
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return [];
      }
      console.error('❌ Failed to fetch positions', { error });
      return [];
    }
  }

  async getBalance(): Promise<number> {
    if (!this.client || !this.isReady()) {
      return 0;
    }

    try {
      const response = await this.client.getBalanceAllowance({ 
        asset_type: AssetType.COLLATERAL 
      });
      return parseFloat(response.balance || '0');
    } catch (error) {
      console.error('❌ Failed to fetch balance', { error });
      return 0;
    }
  }

}

export const polymarketClient = new PolymarketClient();
