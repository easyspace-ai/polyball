import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import type { AccountConfig } from '@/types/polymarket-types';

export interface Account {
  name: string;
  config: AccountConfig;
  selected: boolean;
}

// 从旧存储系统迁移账户
function migrateOldAccountConfig(): Account[] {
  try {
    // 直接访问 localStorage 以避免循环依赖
    const stored = localStorage.getItem('polymarket_account_config');
    if (!stored) {
      return [];
    }
    
    const oldConfig = JSON.parse(stored) as AccountConfig;
    if (oldConfig && oldConfig.privateKey && oldConfig.funderAddress) {
      // 检查旧存储中是否有 name 字段（可能存储了包含 name 的对象）
      let accountName = 'Main Account';
      try {
        const stored = localStorage.getItem('polymarket_account_config');
        if (stored) {
          const parsed = JSON.parse(stored) as any;
          if (parsed.name && typeof parsed.name === 'string') {
            accountName = parsed.name;
          }
        }
      } catch (e) {
        // 忽略解析错误
      }
      
      // 迁移旧配置
      return [{
        name: accountName,
        config: {
          privateKey: oldConfig.privateKey,
          funderAddress: oldConfig.funderAddress,
          apiKey: oldConfig.apiKey,
          apiSecret: oldConfig.apiSecret,
          apiPassphrase: oldConfig.apiPassphrase,
        },
        selected: true,
      }];
    }
  } catch (error) {
    console.error('Failed to migrate old account config:', error);
  }
  return [];
}

// 初始化账户列表，如果为空则尝试从旧存储系统迁移
function getInitialAccounts(): Account[] {
  if (typeof window === 'undefined') {
    return [];
  }
  
  try {
    const stored = localStorage.getItem('polymarket_accounts');
    if (stored) {
      const accounts = JSON.parse(stored) as Account[];
      if (accounts.length > 0) {
        return accounts;
      }
    }
    
    // 如果没有账户，尝试从旧存储系统迁移
    return migrateOldAccountConfig();
  } catch (error) {
    console.error('Failed to load accounts:', error);
    return migrateOldAccountConfig();
  }
}

// 使用默认存储（直接存储，不加密）
export const accountsAtom = atomWithStorage<Account[]>(
  'polymarket_accounts',
  [],
  undefined,
  { getOnInit: true }
);

export const selectedAccountAtom = atom((get) => {
  const accounts = get(accountsAtom);
  return accounts.find((acc) => acc.selected) || accounts[0] || null;
});

// Hook to get account config for use in services (no decryption needed)
export function getAccountConfig(account: Account | null): AccountConfig | null {
  if (!account) {
    return null;
  }
  
  return account.config;
}

export const addAccountAtom = atom(null, (get, set, account: Account) => {
  const accounts = get(accountsAtom);
  // Unselect all other accounts
  const updatedAccounts = accounts.map((acc) => ({ ...acc, selected: false }));
  updatedAccounts.push({ ...account, selected: true });
  set(accountsAtom, updatedAccounts);
});

export const removeAccountAtom = atom(null, (get, set, accountName: string) => {
  const accounts = get(accountsAtom);
  const filtered = accounts.filter((acc) => acc.name !== accountName);
  // If we removed the selected account, select the first one
  if (filtered.length > 0 && accounts.find((acc) => acc.name === accountName)?.selected) {
    filtered[0].selected = true;
  }
  set(accountsAtom, filtered);
});

export const selectAccountAtom = atom(null, (get, set, accountName: string) => {
  const accounts = get(accountsAtom);
  const updated = accounts.map((acc) => ({
    ...acc,
    selected: acc.name === accountName,
  }));
  set(accountsAtom, updated);
});

