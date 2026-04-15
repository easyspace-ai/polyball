const STORAGE_KEY = 'polyball_wallet_accounts_v1';

export type StoredWalletAccount = {
  id: string;
  label: string;
  /** Normalized 0x-prefixed private key — stored only in this browser (localStorage). */
  privateKey: string;
  address: string;
};

type Persisted = {
  accounts: StoredWalletAccount[];
  activeId: string | null;
};

function readRaw(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { accounts: [], activeId: null };
    const p = JSON.parse(raw) as Persisted;
    if (!p || !Array.isArray(p.accounts)) return { accounts: [], activeId: null };
    return {
      accounts: p.accounts.filter(
        (a) => a && typeof a.id === 'string' && typeof a.privateKey === 'string' && typeof a.address === 'string'
      ),
      activeId: typeof p.activeId === 'string' || p.activeId === null ? p.activeId : null,
    };
  } catch {
    return { accounts: [], activeId: null };
  }
}

function writeRaw(p: Persisted) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
}

export function loadWalletAccounts(): Persisted {
  return readRaw();
}

export function saveWalletAccounts(accounts: StoredWalletAccount[], activeId: string | null) {
  writeRaw({ accounts, activeId });
}

export function upsertAccount(account: StoredWalletAccount, setActive: boolean) {
  const { accounts, activeId } = readRaw();
  const idx = accounts.findIndex((a) => a.id === account.id || a.address.toLowerCase() === account.address.toLowerCase());
  let next = [...accounts];
  if (idx >= 0) {
    next[idx] = { ...next[idx], ...account };
  } else {
    next = [...next, account];
  }
  const nextActive = setActive ? account.id : activeId;
  writeRaw({ accounts: next, activeId: nextActive });
  return { accounts: next, activeId: nextActive };
}

export function removeAccount(id: string) {
  const { accounts, activeId } = readRaw();
  const next = accounts.filter((a) => a.id !== id);
  const nextActive = activeId === id ? null : activeId;
  writeRaw({ accounts: next, activeId: nextActive });
  return { accounts: next, activeId: nextActive };
}

export function setActiveAccountId(id: string | null) {
  const { accounts } = readRaw();
  writeRaw({ accounts, activeId: id });
}

export function newAccountId(): string {
  return `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}
