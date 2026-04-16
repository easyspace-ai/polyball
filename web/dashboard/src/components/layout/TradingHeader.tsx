import React, { useEffect, useState, useRef } from 'react';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { MarketSelector } from '@/components/market/MarketSelector';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { Settings, Loader2, TrendingUp, TrendingDown } from 'lucide-react';
import { balanceAtom } from '@/app-state';
import { SoundToggle } from '@/components/layout/SoundToggle';
import { rtdsService, CryptoPriceUpdate } from '@/services/rtds-service';
import { LayoutMenu } from '@/components/layout/LayoutMenu';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

interface TradingHeaderProps {
  onSettingsClick?: () => void;
}

export const TradingHeader: React.FC<TradingHeaderProps> = ({ onSettingsClick }) => {
  const { t } = useTranslation('common');
  const { currentCycle, marketInfo, isLoading, config } = useMarketConfigContext();
  const balance = useAtomValue(balanceAtom);
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  const [targetPrice, setTargetPrice] = useState<number | null>(null);
  const [isLoadingPrice, setIsLoadingPrice] = useState(false);
  const fetchedCycleRef = useRef<number | null>(null);

  const formatCountdown = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const formatPrice = (price: number | null): string => {
    if (price === null) return 'N/A';
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatBalance = (balance: { total?: number; free?: number } | null): string => {
    if (!balance || !balance.total) return '$0';
    const total = balance.total;
    
    if (total >= 1_000_000_000) {
      return `$${(total / 1_000_000_000).toFixed(2)}B`;
    }
    if (total >= 1_000_000) {
      return `$${(total / 1_000_000).toFixed(2)}M`;
    }
    if (total >= 1_000) {
      return `$${(total / 1_000).toFixed(2)}K`;
    }
    return `$${total.toFixed(2)}`;
  };

  // 连接 RTDS 获取 Chainlink 实时价格
  useEffect(() => {
    if (!config?.symbol) {
      setCurrentPrice(null);
      return;
    }

    let isMounted = true;

    const connectRTDS = async () => {
      try {
        const symbol = config.symbol.toLowerCase();
        await rtdsService.connect(`${symbol}/usd`, {
          onPriceUpdate: (update: CryptoPriceUpdate) => {
            const expectedSymbol = `${config.symbol.toLowerCase()}/usd`;
            if (isMounted && update.symbol === expectedSymbol) {
              console.log(`💰 TradingHeader: Received ${config.symbol} Chainlink price update:`, update.value);
              setCurrentPrice(update.value);
            }
          },
          onConnected: () => {
            console.log(`✅ TradingHeader: RTDS connected for ${config.symbol} Chainlink price`);
          },
          onDisconnected: () => {
            console.warn('⚠️ TradingHeader: RTDS disconnected');
            if (isMounted) {
              setCurrentPrice(null);
            }
          },
          onError: (error) => {
            console.error('❌ TradingHeader: RTDS error:', error);
            if (isMounted) {
              setCurrentPrice(null);
            }
          },
        });
      } catch (error) {
        console.error('❌ TradingHeader: Failed to connect RTDS:', error);
        if (isMounted) {
          setCurrentPrice(null);
        }
      }
    };

    connectRTDS();

    return () => {
      isMounted = false;
      rtdsService.disconnect();
    };
  }, [config?.symbol]); // 当币种改变时重新连接 RTDS

  // 获取目标价（开盘价）- 当周期、币种或当前周期变化时更新
  useEffect(() => {
    if (!currentCycle || !config) {
      setTargetPrice(null);
      return;
    }

    // 创建唯一标识符：周期时间戳 + 币种 + 周期类型
    const cycleKey = `${currentCycle.timestamp}-${config.symbol}-${config.period}`;
    if (fetchedCycleRef.current === cycleKey) return; // 已经获取过

    const fetchTargetPrice = async () => {
      setIsLoadingPrice(true);
      try {
        const startTime = currentCycle.startTime.toISOString();
        const endTime = currentCycle.endTime.toISOString();
        const variant = config.period === '1h' ? 'hourly' : 'fifteen';
        
        // 通过代理服务器获取目标价
        const PROXY_API_URL = import.meta.env.VITE_PROXY_API_URL || 'http://localhost:3001';
        const params = new URLSearchParams({
          symbol: config.symbol,
          eventStartTime: startTime,
          endDate: endTime,
          variant,
        });
        
        const response = await fetch(`${PROXY_API_URL}/api/crypto-price?${params.toString()}`);
        if (response.ok) {
          const data = await response.json();
          const openPrice = data.openPrice || data.open_price || data.price || data.open;
          if (openPrice !== undefined && openPrice !== null) {
            setTargetPrice(typeof openPrice === 'string' ? parseFloat(openPrice) : openPrice);
            fetchedCycleRef.current = cycleKey;
          } else {
            setTargetPrice(null);
          }
        } else {
          setTargetPrice(null);
        }
      } catch (error) {
        console.error('Failed to fetch target price:', error);
        setTargetPrice(null);
      } finally {
        setIsLoadingPrice(false);
      }
    };

    fetchTargetPrice();
  }, [currentCycle?.timestamp, config?.symbol, config?.period]);

  const priceDiff = currentPrice && targetPrice ? currentPrice - targetPrice : null;

  return (
    <Card className="rounded-none border-x-0 border-t-0">
      <div className="flex items-center justify-between p-2">
        {/* 左侧：币种、周期选择器、周期名和倒计时 */}
        <div className="flex items-center gap-2">
          <MarketSelector />
          {currentCycle && (
            <>
              <Badge variant="secondary">{currentCycle.slug}</Badge>
              <div className="flex items-center gap-1">
                <span className="text-sm text-muted-foreground">剩余:</span>
                <Badge variant="destructive" className="font-mono">
                  {formatCountdown(currentCycle.timeRemaining)}
                </Badge>
              </div>
            </>
          )}
        </div>

        {/* 右侧：声音、布局、余额、目标价、实时价、价差和操作按钮 */}
        <div className="flex items-center gap-2">
          <SoundToggle />
          <LayoutMenu />

          {/* 账户余额 */}
          <Card className="px-3 py-1.5">
            <div className="text-xs text-muted-foreground uppercase tracking-wider">
              {t('labels.balance')}
            </div>
            <div className="text-sm font-semibold">
              {formatBalance(balance)}
            </div>
          </Card>

          {/* 目标价 */}
          <Card className="px-3 py-1.5">
            <div className="text-xs text-muted-foreground uppercase tracking-wider">
              {t('labels.price')} to Beat
            </div>
            <div className="text-sm font-semibold">
              {isLoadingPrice ? (
                <Loader2 className="w-3 h-3 animate-spin inline" />
              ) : (
                formatPrice(targetPrice)
              )}
            </div>
          </Card>

          {/* 实时价 */}
          <Card className="px-3 py-1.5">
            <div className="text-xs text-yellow-500 uppercase tracking-wider">实时价</div>
            <div className="text-sm font-semibold text-yellow-500">
              {formatPrice(currentPrice)}
            </div>
          </Card>

          {/* 价差 */}
          {priceDiff !== null && (
            <Card className="px-3 py-1.5">
              <div className="flex items-center gap-1">
                {priceDiff >= 0 ? (
                  <>
                    <TrendingUp className="w-4 h-4 text-green-500" />
                    <span className="text-sm font-medium text-green-500">
                      +${priceDiff.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </>
                ) : (
                  <>
                    <TrendingDown className="w-4 h-4 text-destructive" />
                    <span className="text-sm font-medium text-destructive">
                      ${priceDiff.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </>
                )}
              </div>
            </Card>
          )}

          <ThemeToggle />

          {onSettingsClick && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onSettingsClick}
            >
              <Settings className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
};

