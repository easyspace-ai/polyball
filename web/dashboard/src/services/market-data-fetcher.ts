// 市场数据获取服务
import { MarketInfo } from '@/types/polymarket-types';

// Polymarket API 需要通过代理服务器访问（因为 CORS 限制）
const PROXY_API_URL = import.meta.env.VITE_PROXY_API_URL || 'http://localhost:3001';
const GAMMA_API_URL = `${PROXY_API_URL}/api/markets`;
const CLOB_API_URL = `${PROXY_API_URL}/api/clob`;

export class MarketDataFetcher {
  async fetchMarketInfo(slug: string): Promise<MarketInfo | null> {
    try {
      console.log(`🔍 Fetching market data for slug: ${slug}`);

      const params = new URLSearchParams({
        slug: slug,
        closed: 'false',
      });

      const url = `${GAMMA_API_URL}?${params.toString()}`;
      console.log(`🔍 Fetching market data via proxy: ${url}`);

      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        console.error(`❌ API request failed: ${response.status} ${response.statusText}`);
        const errorText = await response.text();
        console.error(`   Error details: ${errorText}`);
        return await this.fetchFromClobApi(slug);
      }

      const markets = await response.json();
      console.log(`📊 API Response for ${slug}:`, markets);

      if (!markets || markets.length === 0) {
        console.warn(`⚠️ No active market found for slug: ${slug}`);
        return await this.fetchFromClobApi(slug);
      }

      const market = markets[0];
      console.log(`📋 Market data:`, {
        question: market.question,
        conditionId: market.conditionId,
        clobTokenIds: market.clobTokenIds,
        tokens: market.tokens,
      });

      let yesAssetId = '';
      let noAssetId = '';

      // 方法1: 从 clobTokenIds 提取
      if (market.clobTokenIds) {
        const tokenIds = market.clobTokenIds
          .split(',')
          .map((id: string) => id.trim().replace(/["'\[\]]/g, ''));
        if (tokenIds.length >= 2) {
          yesAssetId = tokenIds[0];
          noAssetId = tokenIds[1];
        }
      }

      // 方法2: 从 tokens 数组提取
      if ((!yesAssetId || !noAssetId) && market.tokens && Array.isArray(market.tokens)) {
        const yesToken = market.tokens.find((t: any) => 
          t.outcome === 'Yes' || t.outcome === 'YES' || t.outcome === 'Up' || t.outcome === 'UP'
        );
        const noToken = market.tokens.find((t: any) => 
          t.outcome === 'No' || t.outcome === 'NO' || t.outcome === 'Down' || t.outcome === 'DOWN'
        );
        
        if (yesToken && yesToken.token_id) {
          yesAssetId = yesToken.token_id;
        }
        if (noToken && noToken.token_id) {
          noAssetId = noToken.token_id;
        }
      }

      // 方法3: 从 outcomeTokens 提取
      if ((!yesAssetId || !noAssetId) && market.outcomeTokens) {
        const tokens = market.outcomeTokens;
        if (tokens[0] && tokens[0].token_id) yesAssetId = tokens[0].token_id;
        if (tokens[1] && tokens[1].token_id) noAssetId = tokens[1].token_id;
      }

      if (!yesAssetId || !noAssetId) {
        console.error(`❌ Could not identify YES/NO token IDs for market: ${slug}`);
        console.error(`   Available fields:`, Object.keys(market));
        return null;
      }

      const timestampMatch = slug.match(/-(\d+)$/);
      const timestamp = timestampMatch ? parseInt(timestampMatch[1], 10) : Math.floor(Date.now() / 1000);

      const result: MarketInfo = {
        slug,
        yesAssetId,
        noAssetId,
        conditionId: market.conditionId || '',
        question: market.question || '',
        timestamp,
      };

      console.log(`✅ Market: ${market.question}`);
      console.log(`   YES token: ${yesAssetId.substring(0, 12)}...`);
      console.log(`   NO token:  ${noAssetId.substring(0, 12)}...`);

      return result;
    } catch (error) {
      console.error(`❌ Error fetching market data for ${slug}:`, error);
      return null;
    }
  }

  private async fetchFromClobApi(slug: string): Promise<MarketInfo | null> {
    try {
      console.log(`🔄 Trying CLOB API for slug: ${slug}`);
      
      const url = `${CLOB_API_URL}/markets?limit=100`;
      console.log(`🔄 Fetching from CLOB via proxy: ${url}`);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        console.error(`❌ CLOB API request failed: ${response.status} ${response.statusText}`);
        return null;
      }

      const result = await response.json();
      const markets = result.data || [];
      
      // 查找匹配的市场
      const market = markets.find((m: any) => 
        m.market_slug === slug || 
        m.question?.toLowerCase().includes('btc') && m.question?.toLowerCase().includes('15m')
      );

      if (!market?.tokens || market.tokens.length < 2) {
        return null;
      }

      const yesToken = market.tokens.find((t: any) => 
        t.outcome === 'Yes' || t.outcome === 'YES' || t.outcome === 'Up' || t.outcome === 'UP'
      );
      const noToken = market.tokens.find((t: any) => 
        t.outcome === 'No' || t.outcome === 'NO' || t.outcome === 'Down' || t.outcome === 'DOWN'
      );

      if (!yesToken || !noToken) {
        // 如果没有找到，使用前两个 token
        const yesAssetId = market.tokens[0]?.token_id;
        const noAssetId = market.tokens[1]?.token_id;
        
        if (!yesAssetId || !noAssetId) {
          return null;
        }

        const timestampMatch = slug.match(/-(\d+)$/);
        const timestamp = timestampMatch ? parseInt(timestampMatch[1], 10) : Math.floor(Date.now() / 1000);

        return {
          slug,
          yesAssetId,
          noAssetId,
          conditionId: market.condition_id || '',
          question: market.question || '',
          timestamp,
        };
      }

      const yesAssetId = yesToken.token_id;
      const noAssetId = noToken.token_id;

      if (!yesAssetId || !noAssetId) {
        return null;
      }

      const timestampMatch = slug.match(/-(\d+)$/);
      const timestamp = timestampMatch ? parseInt(timestampMatch[1], 10) : Math.floor(Date.now() / 1000);

      return {
        slug,
        yesAssetId,
        noAssetId,
        conditionId: market.condition_id || '',
        question: market.question || '',
        timestamp,
      };
    } catch (error) {
      console.error(`❌ Error fetching from CLOB API:`, error);
      return null;
    }
  }
}

export const marketDataFetcher = new MarketDataFetcher();
