import { useState, useCallback } from 'react';
import { ethers } from 'ethers';
import { useTradingStore } from '../store/tradingStore';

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

export function useWallet() {
  const [privateKey, setPrivateKeyState] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendCredentials = useTradingStore((s) => s.sendCredentials);

  const importPrivateKey = useCallback(async (pk: string) => {
    setLoading(true);
    setError(null);
    try {
      const cleanKey = pk.startsWith('0x') ? pk : `0x${pk}`;
      const wallet = new ethers.Wallet(cleanKey);
      const addr = await wallet.getAddress();

      setPrivateKeyState(cleanKey);
      setAddress(addr);

      const timestamp = Math.floor(Date.now() / 1000).toString();
      const nonce = 0;

      const sig = await wallet._signTypedData(CLOB_AUTH_DOMAIN, CLOB_AUTH_TYPES, {
        address: addr,
        timestamp,
        nonce,
        message: 'This message attests that I control the given wallet',
      });

      const headers = {
        POLY_ADDRESS: addr,
        POLY_SIGNATURE: sig,
        POLY_TIMESTAMP: timestamp,
        POLY_NONCE: '0',
      };

      const response = await fetch('https://clob.polymarket.com/auth/derive-api-key', {
        method: 'GET',
        headers: headers as unknown as HeadersInit,
      });

      if (!response.ok) {
        const createResponse = await fetch('https://clob.polymarket.com/auth/api-key', {
          method: 'POST',
          headers: headers as unknown as HeadersInit,
        });
        if (!createResponse.ok) {
          throw new Error('Failed to derive or create API key');
        }
        const creds = await createResponse.json();
        await sendCredentials({ ...creds, address: addr });
      } else {
        const creds = await response.json();
        await sendCredentials({ ...creds, address: addr });
      }

      setLoading(false);
      return addr;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to import key';
      setError(msg);
      setLoading(false);
      throw err;
    }
  }, [sendCredentials]);

  const disconnect = useCallback(() => {
    setPrivateKeyState(null);
    setAddress(null);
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
    importPrivateKey,
    disconnect,
    getWallet,
  };
}
