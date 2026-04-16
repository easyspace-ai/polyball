// 仓位实时更新 WebSocket 服务
import type { Position } from '@/types/polymarket-types';
import { loadAccountConfig } from '@/services/storage-service';

const PROXY_API_URL = import.meta.env.VITE_PROXY_API_URL || 'http://localhost:3001';
// 将 HTTP URL 转换为 WebSocket URL
const getWebSocketUrl = (httpUrl: string): string => {
  if (httpUrl.startsWith('https://')) {
    return httpUrl.replace('https://', 'wss://');
  } else if (httpUrl.startsWith('http://')) {
    return httpUrl.replace('http://', 'ws://');
  }
  // 如果没有协议，默认使用 ws://
  return `ws://${httpUrl}`;
};
const WS_URL = `${getWebSocketUrl(PROXY_API_URL)}/ws/positions`;

export interface PositionsWebSocketCallbacks {
  onPositionsUpdate?: (positions: Position[]) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
  onError?: (error: Error) => void;
}

export class PositionsWebSocketService {
  private ws: WebSocket | null = null;
  private callbacks: PositionsWebSocketCallbacks = {};
  private isConnecting = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelay = 5000;
  private pingInterval: number | null = null;
  private reconnectTimeout: number | null = null;
  private userAddress: string | null = null;

  /**
   * 连接 WebSocket
   */
  async connect(callbacks: PositionsWebSocketCallbacks = {}): Promise<void> {
    // 如果已连接，只更新回调
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.callbacks = { ...this.callbacks, ...callbacks };
      callbacks.onConnected?.();
      return;
    }

    if (this.isConnecting) {
      console.log('⏳ Positions WebSocket connection already in progress, registering callbacks...');
      this.callbacks = { ...this.callbacks, ...callbacks };
      return;
    }

    // 获取用户地址
    try {
      const accountConfig = await loadAccountConfig();
      if (!accountConfig || !accountConfig.funderAddress) {
        throw new Error('Account not configured');
      }
      this.userAddress = accountConfig.funderAddress;
    } catch (error) {
      console.error('❌ Failed to load account config:', error);
      callbacks.onError?.(new Error('Account not configured'));
      return;
    }

    this.callbacks = callbacks;
    this.isConnecting = true;

    return new Promise((resolve, reject) => {
      let resolved = false;
      let rejected = false;

      const cleanup = () => {
        if (this.reconnectTimeout) {
          clearTimeout(this.reconnectTimeout);
          this.reconnectTimeout = null;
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
        const wsUrl = `${WS_URL}?user=${this.userAddress}`;
        console.log(`🔌 Connecting to Positions WebSocket: ${wsUrl}`);
        this.ws = new WebSocket(wsUrl);

        const connectionTimeout = setTimeout(() => {
          if (this.ws && this.ws.readyState !== WebSocket.OPEN) {
            console.error('❌ Positions WebSocket connection timeout');
            this.ws.close();
            safeReject(new Error('WebSocket connection timeout'));
          }
        }, 10000);

        this.ws.onopen = () => {
          clearTimeout(connectionTimeout);
          console.log('✅ Positions WebSocket connected');
          this.reconnectAttempts = 0;
          this.startPingTimer();
          this.callbacks.onConnected?.();
          safeResolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            
            // 处理不同类型的消息
            if (data.type === 'ping') {
              this.sendPong();
            } else if (data.type === 'positions') {
              // 仓位更新
              const positions: Position[] = data.positions || [];
              this.callbacks.onPositionsUpdate?.(positions);
            } else if (data.type === 'error') {
              console.error('❌ Positions WebSocket error:', data.message);
              this.callbacks.onError?.(new Error(data.message || 'Unknown error'));
            }
          } catch (error) {
            console.error('❌ Error parsing Positions WebSocket message:', error);
          }
        };

        this.ws.onclose = (event) => {
          clearTimeout(connectionTimeout);
          this.stopPingTimer();
          
          if (!resolved) {
            if (this.reconnectAttempts === 0) {
              safeReject(new Error(`WebSocket closed before connection established (code: ${event.code})`));
              return;
            }
          }
          
          console.warn(`⚠️ Positions WebSocket closed (code: ${event.code}, reason: ${event.reason || 'none'})`);
          this.callbacks.onDisconnected?.();
          
          // 如果连接已建立，尝试重连
          if (resolved) {
            this.attemptReconnect();
          }
        };

        this.ws.onerror = (error) => {
          clearTimeout(connectionTimeout);
          console.error('❌ Positions WebSocket error:', error);
          const errorMessage = 'WebSocket connection error';
          this.callbacks.onError?.(new Error(errorMessage));
          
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

  /**
   * 断开连接
   */
  disconnect(): void {
    console.log('🔌 Disconnecting Positions WebSocket');
    
    this.stopPingTimer();
    
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close();
      }
      this.ws = null;
    }
    
    this.callbacks = {};
    this.isConnecting = false;
    this.reconnectAttempts = 0;
    this.userAddress = null;
    
    console.log('✅ Positions WebSocket disconnected');
  }

  /**
   * 检查是否已连接
   */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /**
   * 尝试重连
   */
  private async attemptReconnect(): Promise<void> {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error(`❌ Max reconnection attempts (${this.maxReconnectAttempts}) reached. Stopping reconnection.`);
      this.callbacks.onError?.(new Error('Max reconnection attempts reached'));
      return;
    }

    if (this.isConnecting || (this.ws && this.ws.readyState === WebSocket.OPEN)) {
      console.log('⏳ Already connecting or connected, skipping reconnect attempt');
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(this.reconnectDelay * this.reconnectAttempts, 30000);
    console.log(`🔄 Attempting to reconnect Positions WebSocket (${this.reconnectAttempts}/${this.maxReconnectAttempts}) in ${delay}ms...`);
    
    this.reconnectTimeout = window.setTimeout(() => {
      if (!this.isConnecting && (!this.ws || this.ws.readyState === WebSocket.CLOSED)) {
        try {
          this.connect(this.callbacks).catch(error => {
            console.error('❌ Reconnection failed:', error);
            if (this.reconnectAttempts < this.maxReconnectAttempts) {
              this.attemptReconnect();
            }
          });
        } catch (error) {
          console.error('❌ Reconnection error:', error);
          if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.attemptReconnect();
          }
        }
      }
    }, delay);
  }

  /**
   * 启动 Ping 定时器
   */
  private startPingTimer(): void {
    this.stopPingTimer();
    this.pingInterval = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 30000); // 每30秒发送一次 ping
  }

  /**
   * 停止 Ping 定时器
   */
  private stopPingTimer(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  /**
   * 发送 Pong 响应
   */
  private sendPong(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'pong' }));
    }
  }

  /**
   * 请求立即刷新仓位（用于订单提交/成交后）
   */
  requestRefresh(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'request' }));
      console.log('📡 Requested immediate positions refresh via WebSocket');
    } else {
      console.warn('⚠️ Cannot request refresh: WebSocket not connected');
    }
  }
}

export const positionsWebSocketService = new PositionsWebSocketService();
