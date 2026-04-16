// RTDS (Real Time Data Stream) 服务
// 订阅 Chainlink 加密货币价格
// 参考: https://docs.polymarket.com/developers/RTDS/RTDS-crypto-prices

// 根据官方文档，正确的 WebSocket URL 是 wss://ws-live-data.polymarket.com
const RTDS_WS_URL = 'wss://ws-live-data.polymarket.com';

export interface CryptoPriceUpdate {
  symbol: string;
  timestamp: number;
  value: number;
}

export interface RTDSCallbacks {
  onPriceUpdate?: (price: CryptoPriceUpdate) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
  onError?: (error: Error) => void;
}

export class RTDSService {
  private ws: WebSocket | null = null;
  private callbacks: RTDSCallbacks = {};
  private isConnecting = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 5000;
  private pingInterval: number | null = null;

  /**
   * 连接到 RTDS WebSocket
   */
  async connect(symbol: string = 'btc/usd', callbacks: RTDSCallbacks = {}): Promise<void> {
    if (this.isConnecting || (this.ws && this.ws.readyState === WebSocket.OPEN)) {
      return;
    }

    this.callbacks = callbacks;
    this.isConnecting = true;

    return new Promise((resolve, reject) => {
      try {
        console.log('🔌 Connecting to RTDS WebSocket...');
        console.log(`📡 URL: ${RTDS_WS_URL}`);
        console.log(`📊 Symbol: ${symbol}`);

        this.ws = new WebSocket(RTDS_WS_URL);

        const connectionTimeout = window.setTimeout(() => {
          if (this.ws && this.ws.readyState !== WebSocket.OPEN) {
            console.error('❌ RTDS WebSocket connection timeout');
            this.ws.close();
            this.isConnecting = false;
            reject(new Error('RTDS WebSocket connection timeout'));
          }
        }, 10000);

        this.ws.onopen = () => {
          clearTimeout(connectionTimeout);
          console.log('✅ RTDS WebSocket connected to', RTDS_WS_URL);
          this.isConnecting = false;
          this.reconnectAttempts = 0;

          // 连接成功后立即订阅
          // 根据官方文档，连接建立后可以立即发送订阅消息
          setTimeout(() => {
            console.log('📡 Sending subscription for symbol:', symbol);
            this.subscribeToCryptoPrice(symbol);
            this.startPingTimer();
          }, 100);

          this.callbacks.onConnected?.();
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            // 检查消息数据是否有效
            if (!event.data || typeof event.data !== 'string') {
              return;
            }
            
            // 跳过空字符串或 ping/pong 消息
            const data = event.data.trim();
            if (!data || data === 'pong' || data === 'ping') {
              return;
            }
            
            const message = JSON.parse(data);
            this.handleMessage(message);
          } catch (error) {
            // 忽略 JSON 解析错误（可能是 ping/pong 或其他非 JSON 消息）
            if (event.data && typeof event.data === 'string' && event.data.trim()) {
              console.debug('⚠️ RTDS message parse error (may be non-JSON):', event.data.substring(0, 100));
            }
          }
        };

        this.ws.onclose = (event) => {
          clearTimeout(connectionTimeout);
          console.warn(`⚠️ RTDS WebSocket closed (code: ${event.code})`);
          this.isConnecting = false;
          this.stopPingTimer();
          this.callbacks.onDisconnected?.();
          this.attemptReconnect(symbol);
        };

        this.ws.onerror = (error) => {
          clearTimeout(connectionTimeout);
          console.error('❌ RTDS WebSocket error:', error);
          this.isConnecting = false;
          this.callbacks.onError?.(new Error('RTDS WebSocket connection error'));
          reject(error);
        };
      } catch (error) {
        this.isConnecting = false;
        reject(error);
      }
    });
  }

  /**
   * 订阅加密货币价格（Chainlink）
   * 根据官方文档，filters 应该是 JSON 字符串格式: "{\"symbol\":\"btc/usd\"}"
   */
  private subscribeToCryptoPrice(symbol: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.error('❌ Cannot subscribe: RTDS WebSocket is not open');
      return;
    }

    // 根据官方文档，filters 应该是 JSON 字符串
    // 格式: "{\"symbol\":\"btc/usd\"}"
    const filtersJson = JSON.stringify({ symbol });

    const subscribeMessage = {
      action: 'subscribe',
      subscriptions: [
        {
          topic: 'crypto_prices_chainlink',
          type: '*',
          filters: filtersJson,
        },
      ],
    };

    console.log('📡 Subscribing to RTDS crypto price:', subscribeMessage);
    console.log('📡 Filters JSON string:', filtersJson);
    this.ws.send(JSON.stringify(subscribeMessage));
  }

  /**
   * 处理 WebSocket 消息
   * 根据官方文档，消息格式为:
   * {
   *   "topic": "crypto_prices_chainlink",
   *   "type": "update",
   *   "timestamp": 1753314064237,
   *   "payload": {
   *     "symbol": "btc/usd",
   *     "timestamp": 1753314064213,
   *     "value": 67234.50
   *   }
   * }
   */
  private handleMessage(message: any): void {
    // 检查是否是 crypto_prices_chainlink 主题
    if (message.topic === 'crypto_prices_chainlink') {
      // 根据官方文档，type 应该是 "update"
      if (message.type === 'update') {
        const payload = message.payload;
        if (payload && payload.symbol && payload.value !== undefined) {
          const priceUpdate: CryptoPriceUpdate = {
            symbol: payload.symbol,
            timestamp: payload.timestamp || Date.now(),
            value: payload.value,
          };

          this.callbacks.onPriceUpdate?.(priceUpdate);
        } else {
          console.warn('⚠️ RTDS message payload missing required fields:', payload);
        }
      }
    }
  }

  /**
   * 启动心跳定时器
   * 根据官方文档，应该每 5 秒发送 PING 消息以保持连接
   */
  private startPingTimer(): void {
    this.stopPingTimer();
    this.pingInterval = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        // 根据官方文档，应该每 5 秒发送 PING 消息
        const pingMessage = { action: 'ping' };
        this.ws.send(JSON.stringify(pingMessage));
      }
    }, 5000); // 每 5 秒发送一次 PING
  }

  /**
   * 停止心跳定时器
   */
  private stopPingTimer(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  /**
   * 尝试重连
   */
  private async attemptReconnect(symbol: string): Promise<void> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('❌ Max RTDS reconnection attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay;

    console.log(`🔄 Attempting to reconnect RTDS (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts}) in ${delay}ms...`);

    await new Promise((resolve) => setTimeout(resolve, delay));

    try {
      await this.connect(symbol, this.callbacks);
    } catch (error) {
      console.error('❌ RTDS reconnection failed:', error);
    }
  }

  /**
   * 断开连接
   */
  disconnect(): void {
    this.stopPingTimer();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    console.log('🔌 RTDS WebSocket disconnected');
  }

  /**
   * 检查是否已连接
   */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}

export const rtdsService = new RTDSService();

