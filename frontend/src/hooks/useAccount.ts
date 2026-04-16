import { useState, useCallback, useEffect } from 'react';
import api from '../api/client';

export interface Account {
  id: number;
  name: string;
  proxyAddress: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface APICredentials {
  apiKey: string;
  apiSecret: string;
  apiPassphrase: string;
  proxyAddress: string;
}

export interface CreateAccountRequest {
  name: string;
  privateKey: string;
  proxyAddress: string;
}

export function useAccount() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [activeAccount, setActiveAccount] = useState<Account | null>(null);
  const [credentials, setCredentials] = useState<APICredentials | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 获取所有账号
  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<Account[]>('/account');
      setAccounts(response.data);

      // 找出当前激活的账号
      const active = response.data.find(a => a.isActive);
      if (active) {
        setActiveAccount(active);
        // 获取该账号的 credentials
        await fetchCredentials(active.id);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to fetch accounts');
    } finally {
      setLoading(false);
    }
  }, []);

  // 获取账号的 API Credentials
  const fetchCredentials = useCallback(async (accountId: number) => {
    try {
      const response = await api.get<APICredentials>(`/account/${accountId}/credentials`);
      setCredentials(response.data);
      return response.data;
    } catch (err: any) {
      // 如果 credentials 还没准备好，不设置错误状态
      if (err.response?.status === 503) {
        console.log('API credentials not ready yet');
        return null;
      }
      throw err;
    }
  }, []);

  // 创建新账号
  const createAccount = useCallback(async (data: CreateAccountRequest) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.post<Account>('/account', data);
      setAccounts(prev => [...prev, response.data]);

      // 如果是第一个账号，自动激活
      if (accounts.length === 0) {
        await activateAccount(response.data.id);
      }

      return response.data;
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to create account');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [accounts.length]);

  // 激活账号
  const activateAccount = useCallback(async (accountId: number) => {
    try {
      await api.post(`/account/${accountId}/activate`);
      await fetchAccounts(); // 刷新列表
    } catch (err: any) {
      console.error('Failed to activate account:', err);
      throw err;
    }
  }, [fetchAccounts]);

  // 删除账号
  const deleteAccount = useCallback(async (accountId: number) => {
    try {
      await api.delete(`/account/${accountId}`);
      setAccounts(prev => prev.filter(a => a.id !== accountId));

      // 如果删除的是当前激活的账号，清空状态
      if (activeAccount?.id === accountId) {
        setActiveAccount(null);
        setCredentials(null);
      }
    } catch (err: any) {
      console.error('Failed to delete account:', err);
      throw err;
    }
  }, [activeAccount]);

  // 初始加载
  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  return {
    accounts,
    activeAccount,
    credentials,
    loading,
    error,
    fetchAccounts,
    fetchCredentials,
    createAccount,
    activateAccount,
    deleteAccount,
  };
}