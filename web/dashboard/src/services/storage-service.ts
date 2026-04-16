// 本地存储服务
import { AccountConfig } from '@/types/polymarket-types';
import { MarketConfig } from '@/lib/market-config';
import { AppSettings } from '@/app-settings';
import { decryptText, isEncrypted } from '@/utils/encryption';

const STORAGE_KEYS = {
  ACCOUNT_CONFIG: 'polymarket_account_config',
  MARKET_CONFIG: 'polymarket_market_config',
  APP_SETTINGS: 'polymarket_app_settings',
} as const;

// ==================== 账户配置 ====================

export function saveAccountConfig(config: AccountConfig): void {
  try {
    if (typeof localStorage === 'undefined') {
      throw new Error('localStorage is not available');
    }

    const configJson = JSON.stringify(config);
    localStorage.setItem(STORAGE_KEYS.ACCOUNT_CONFIG, configJson);
    console.log('✅ 账户配置已保存到 localStorage');
    window.dispatchEvent(new CustomEvent('accountConfigUpdated'));
  } catch (error) {
    console.error('❌ Failed to save account config:', error);
  }
}

// 同步加载账户配置
export function loadAccountConfig(): AccountConfig | null {
  try {
    if (typeof window === 'undefined') {
      return null;
    }

    // 优先从新账户系统加载
    try {
      const stored = localStorage.getItem('polymarket_accounts');
      if (stored) {
        const accounts = JSON.parse(stored) as Array<{ name: string; config: AccountConfig; selected: boolean }>;
        const selectedAccount = accounts.find(acc => acc.selected) || accounts[0];
        if (selectedAccount && selectedAccount.config) {
          console.log('✅ 从新账户系统加载账户配置');
          return selectedAccount.config;
        }
      }
    } catch (e) {
      // 如果新系统加载失败，尝试旧系统
    }

    // 回退到旧存储系统
    const stored = localStorage.getItem(STORAGE_KEYS.ACCOUNT_CONFIG);
    if (!stored) {
      return null;
    }
    const config = JSON.parse(stored) as AccountConfig;
    console.log('✅ 从旧存储系统加载账户配置');
    return config;
  } catch (error) {
    console.error('❌ Failed to load account config:', error);
    return null;
  }
}

// 加载账户配置并解密私钥（异步）
export async function loadDecryptedAccountConfig(): Promise<AccountConfig | null> {
  const config = loadAccountConfig();
  if (!config || !config.privateKey) {
    return config;
  }

  // 如果私钥是加密的，需要解密
  if (isEncrypted(config.privateKey)) {
    try {
      const decryptedKey = await decryptText(config.privateKey);
      console.log('✅ Private key decrypted successfully');
      return {
        ...config,
        privateKey: decryptedKey,
      };
    } catch (error) {
      console.error('❌ Failed to decrypt private key:', error);
      // 如果解密失败，可能是数据损坏或密钥不匹配
      // 返回 null 以阻止初始化，避免使用错误的私钥
      throw new Error('Failed to decrypt private key. The key may be corrupted or encrypted with a different key.');
    }
  }

  // 如果私钥未加密，直接返回
  console.log('ℹ️ Private key is stored in plaintext (not encrypted)');
  return config;
}

export function clearAccountConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.ACCOUNT_CONFIG);
    window.dispatchEvent(new CustomEvent('accountConfigUpdated'));
  } catch (error) {
    console.error('❌ Failed to clear account config:', error);
  }
}

export function hasAccountConfig(): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }
  return localStorage.getItem(STORAGE_KEYS.ACCOUNT_CONFIG) !== null;
}

// ==================== 市场配置 ====================

export function saveMarketConfig(config: MarketConfig): void {
  try {
    if (typeof localStorage === 'undefined') {
      throw new Error('localStorage is not available');
    }

    const configJson = JSON.stringify(config);
    localStorage.setItem(STORAGE_KEYS.MARKET_CONFIG, configJson);
    console.log('✅ 市场配置已保存到 localStorage:', config);
    window.dispatchEvent(new CustomEvent('marketConfigUpdated'));
  } catch (error) {
    console.error('❌ Failed to save market config:', error);
  }
}

export function loadMarketConfig(): MarketConfig | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }

    const stored = localStorage.getItem(STORAGE_KEYS.MARKET_CONFIG);
    if (!stored) {
      return null;
    }
    const config = JSON.parse(stored) as MarketConfig;
    console.log('✅ 从 localStorage 加载市场配置:', config);
    return config;
  } catch (error) {
    console.error('❌ Failed to load market config:', error);
    return null;
  }
}

export function clearMarketConfig(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.MARKET_CONFIG);
    window.dispatchEvent(new CustomEvent('marketConfigUpdated'));
  } catch (error) {
    console.error('❌ Failed to clear market config:', error);
  }
}

// ==================== 应用设置 ====================

export function saveAppSettings(settings: AppSettings): void {
  try {
    if (typeof localStorage === 'undefined') {
      throw new Error('localStorage is not available');
    }

    const settingsJson = JSON.stringify(settings);
    localStorage.setItem(STORAGE_KEYS.APP_SETTINGS, settingsJson);
    console.log('✅ 应用设置已保存到 localStorage');
    window.dispatchEvent(new CustomEvent('appSettingsUpdated'));
  } catch (error) {
    console.error('❌ Failed to save app settings:', error);
  }
}

export function loadAppSettings(): AppSettings | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }

    const stored = localStorage.getItem(STORAGE_KEYS.APP_SETTINGS);
    if (!stored) {
      return null;
    }
    const settings = JSON.parse(stored) as AppSettings;
    console.log('✅ 从 localStorage 加载应用设置');
    return settings;
  } catch (error) {
    console.error('❌ Failed to load app settings:', error);
    return null;
  }
}

export function clearAppSettings(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.APP_SETTINGS);
    window.dispatchEvent(new CustomEvent('appSettingsUpdated'));
  } catch (error) {
    console.error('❌ Failed to clear app settings:', error);
  }
}
