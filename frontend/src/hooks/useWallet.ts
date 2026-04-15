import { useState, useCallback, useEffect, useRef } from 'react';
import { ethers, BigNumber } from 'ethers';
import { useTradingStore } from '../store/tradingStore';
import api from '../api/client';
import {
  loadWalletAccounts,
  saveWalletAccounts,
  upsertAccount,
  removeAccount as removeStoredAccount,
  setActiveAccountId,
  newAccountId,
  type StoredWalletAccount,
} from '../lib/walletAccounts';

const CLOB_AUTH_DOMAIN = {
  name: 'ClobAuthDomain',
  version: '1',
  chainId: 137,
};

const CLOB_AUTH_TYPES = {
  ClobAuth: [
    { name: 'address', type: 'address' },
    { name: 'timestamp', type: 'string' },
    { name: 'nonce', type: 'uint256' },
    { name: 'message', type: 'string' },
  ],
};

type ConnectOpts = {
  /** If true, do not upsert storage (restore / switch from saved list). */
  skipPersist?: boolean;
  /** Save or update this account after a successful connect. */
  persistAccount?: { id?: string; label: string };
};

export function useWallet() {
  const [privateKey, setPrivateKeyState] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<StoredWalletAccount[]>([]);
  const [activeAccountId, setActiveAccountIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hydrated = useRef(false);

  const sendCredentials = useTradingStore((s) => s.sendCredentials);

  const refreshAccounts = useCallback(() => {
    const { accounts: list, activeId } = loadWalletAccounts();
    setAccounts(list);
    setActiveAccountIdState(activeId);
  }, []);

  const connectWithPrivateKey = useCallback(
    async (pk: string, opts?: ConnectOpts) => {
      const cleanKey = pk.startsWith('0x') ? pk : `0x${pk}`;
      const wallet = new ethers.Wallet(cleanKey);
      const addr = await wallet.getAddress();

      const timestamp = Math.floor(Date.now() / 1000).toString();
      const nonceBn = BigNumber.from(0);

      const sig = await wallet._signTypedData(CLOB_AUTH_DOMAIN, CLOB_AUTH_TYPES, {
        address: addr,
        timestamp,
        nonce: nonceBn,
        message: 'This message attests that I control the given wallet',
      });

      const payload = {
        address: addr,
        signature: sig,
        timestamp,
        nonce: '0',
      };

      // Match @polymarket/clob-client: try POST /auth/api-key first, then GET /auth/derive-api-key.
      const createRes = await api.post('/wallet/clob/create-api-key', payload, { validateStatus: () => true });
      let creds: { apiKey: string; secret: string; passphrase: string } | null = null;
      if (createRes.status >= 200 && createRes.status < 300 && createRes.data?.apiKey) {
        creds = createRes.data;
      } else {
        const deriveRes = await api.post('/wallet/clob/derive-api-key', payload, { validateStatus: () => true });
        if (deriveRes.status >= 200 && deriveRes.status < 300 && deriveRes.data?.apiKey) {
          creds = deriveRes.data;
        } else {
          const pickErr = (d: unknown): string => {
            if (!d || typeof d !== 'object') return '';
            const o = d as Record<string, unknown>;
            if (typeof o.error === 'string') return o.error;
            if (o.error && typeof o.error === 'object' && typeof (o.error as { message?: string }).message === 'string') {
              return (o.error as { message: string }).message;
            }
            return typeof o.message === 'string' ? o.message : '';
          };
          const rawCreate =
            typeof createRes.data === 'string' ? createRes.data : JSON.stringify(createRes.data ?? '');
          const rawDerive =
            typeof deriveRes.data === 'string' ? deriveRes.data : JSON.stringify(deriveRes.data ?? '');
          const msg =
            pickErr(createRes.data) ||
            pickErr(deriveRes.data) ||
            `CLOB auth failed (create ${createRes.status}, derive ${deriveRes.status}): ${rawCreate.slice(0, 200)} / ${rawDerive.slice(0, 200)}`;
          throw new Error(msg);
        }
      }

      if (!creds?.apiKey) {
        throw new Error('CLOB 未返回 apiKey，请重试或检查系统时间是否与网络同步');
      }
      await sendCredentials({ ...creds, address: addr });

      setPrivateKeyState(cleanKey);
      setAddress(addr);

      if (!opts?.skipPersist && opts?.persistAccount) {
        const id = opts.persistAccount.id ?? newAccountId();
        const row: StoredWalletAccount = {
          id,
          label: opts.persistAccount.label.trim() || `${addr.slice(0, 6)}…${addr.slice(-4)}`,
          privateKey: cleanKey,
          address: addr,
        };
        const { accounts: list, activeId } = upsertAccount(row, true);
        setAccounts(list);
        setActiveAccountIdState(activeId);
      }

      return addr;
    },
    [sendCredentials]
  );

  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    const { accounts: list, activeId } = loadWalletAccounts();
    setAccounts(list);
    setActiveAccountIdState(activeId);
    if (activeId) {
      const acc = list.find((a) => a.id === activeId);
      if (acc?.privateKey) {
        setLoading(true);
        connectWithPrivateKey(acc.privateKey, { skipPersist: true })
          .then(() => useTradingStore.getState().fetchBalance())
          .catch(() => {
            /* keep list; user can retry from UI */
          })
          .finally(() => setLoading(false));
      }
    }
  }, [connectWithPrivateKey]);

  const importPrivateKey = useCallback(
    async (pk: string, label: string) => {
      setLoading(true);
      setError(null);
      try {
        const addr = await connectWithPrivateKey(pk, {
          persistAccount: { label: label.trim() || '' },
        });
        setLoading(false);
        return addr;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to import key';
        setError(msg);
        setLoading(false);
        throw err;
      }
    },
    [connectWithPrivateKey]
  );

  const selectAccount = useCallback(
    async (id: string) => {
      const acc = accounts.find((a) => a.id === id);
      if (!acc) return;
      setLoading(true);
      setError(null);
      setActiveAccountId(id);
      setActiveAccountIdState(id);
      try {
        await connectWithPrivateKey(acc.privateKey, { skipPersist: true });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to connect';
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [accounts, connectWithPrivateKey]
  );

  const disconnect = useCallback(() => {
    setPrivateKeyState(null);
    setAddress(null);
    setActiveAccountId(null);
    setActiveAccountIdState(null);
    useTradingStore.setState({ walletStatus: { connected: false }, balance: null });
    refreshAccounts();
  }, [refreshAccounts]);

  const deleteAccount = useCallback(
    (id: string) => {
      const wasActive = activeAccountId === id;
      const { accounts: list, activeId } = removeStoredAccount(id);
      setAccounts(list);
      setActiveAccountIdState(activeId);
      if (wasActive) {
        setPrivateKeyState(null);
        setAddress(null);
        useTradingStore.setState({ walletStatus: { connected: false }, balance: null });
      }
    },
    [activeAccountId]
  );

  const updateAccountLabel = useCallback((id: string, label: string) => {
    const { accounts: list, activeId } = loadWalletAccounts();
    const next = list.map((a) => (a.id === id ? { ...a, label: label.trim() || a.label } : a));
    saveWalletAccounts(next, activeId);
    setAccounts(next);
  }, []);

  const getWallet = useCallback(() => {
    if (!privateKey) return null;
    return new ethers.Wallet(privateKey);
  }, [privateKey]);

  return {
    privateKey: !!privateKey,
    address,
    loading,
    error,
    accounts,
    activeAccountId,
    importPrivateKey,
    selectAccount,
    disconnect,
    deleteAccount,
    updateAccountLabel,
    getWallet,
    refreshAccounts,
  };
}
