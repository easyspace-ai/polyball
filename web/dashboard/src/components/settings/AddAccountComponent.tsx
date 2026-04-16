import { useAtomValue, useSetAtom } from 'jotai';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Wallet } from '@ethersproject/wallet';
import { accountsAtom, addAccountAtom } from '@/hooks/use-accounts';
import { errorToast } from '@/utils/errors.utils';
import { saveAccountConfig } from '@/services/storage-service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { ArrowLeft, Loader2 } from 'lucide-react';

interface FormValues {
  name: string;
  privateKey: string;
  funderAddress: string;
  apiKey?: string;
  apiSecret?: string;
  apiPassphrase?: string;
}

export const AddAccountComponent = ({ onBack }: { onBack: () => void }) => {
  const accounts = useAtomValue(accountsAtom);
  const addAccount = useSetAtom(addAccountAtom);
  const [isValidating, setIsValidating] = useState(false);

  const form = useForm<FormValues>({
    defaultValues: {
      name: '',
      privateKey: '',
      funderAddress: '',
    },
    mode: 'onChange',
  });

  const validatePrivateKey = (privateKey: string): boolean => {
    try {
      const key = privateKey.startsWith('0x') ? privateKey.slice(2) : privateKey;
      if (key.length !== 64) {
        return false;
      }
      new Wallet('0x' + key);
      return true;
    } catch {
      return false;
    }
  };

  const validateAddress = (address: string): boolean => {
    try {
      return /^0x[a-fA-F0-9]{40}$/.test(address);
    } catch {
      return false;
    }
  };

  const onSubmit = async (data: FormValues) => {
    setIsValidating(true);

    try {
      if (!validatePrivateKey(data.privateKey)) {
        form.setError('privateKey', { message: '私钥格式无效' });
        setIsValidating(false);
        return;
      }

      if (!validateAddress(data.funderAddress)) {
        form.setError('funderAddress', { message: '以太坊地址格式无效' });
        setIsValidating(false);
        return;
      }

      if (accounts.find((acc) => acc.name === data.name)) {
        form.setError('name', { message: '账户名称已存在' });
        setIsValidating(false);
        return;
      }

      const accountConfig = {
        privateKey: data.privateKey,
        funderAddress: data.funderAddress,
        apiKey: data.apiKey,
        apiSecret: data.apiSecret,
        apiPassphrase: data.apiPassphrase,
      };

      addAccount({
        name: data.name,
        config: accountConfig,
        selected: true,
      });

      onBack();
    } catch (error: any) {
      errorToast(error?.message || '添加账户失败');
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <Button type="button" variant="ghost" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          返回
        </Button>

        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>账户名称</FormLabel>
              <FormControl>
                <Input {...field} placeholder="例如: 主账户" required />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="privateKey"
          render={({ field }) => (
            <FormItem>
              <FormLabel>私钥</FormLabel>
              <FormControl>
                <Input {...field} type="password" placeholder="0x..." required />
              </FormControl>
              <FormDescription>请输入64位十六进制私钥</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="funderAddress"
          render={({ field }) => (
            <FormItem>
              <FormLabel>资金地址</FormLabel>
              <FormControl>
                <Input {...field} placeholder="0x..." required />
              </FormControl>
              <FormDescription>请输入以太坊地址</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onBack}>
            取消
          </Button>
          <Button type="submit" disabled={isValidating}>
            {isValidating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            添加账户
          </Button>
        </div>
      </form>
    </Form>
  );
};

