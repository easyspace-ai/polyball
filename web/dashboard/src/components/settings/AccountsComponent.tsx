import { useAtomValue, useSetAtom } from 'jotai';
import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { accountsAtom, removeAccountAtom, selectAccountAtom } from '@/hooks/use-accounts';
import { clearAccountConfig } from '@/services/storage-service';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { AddAccountComponent } from './AddAccountComponent';

export const AccountsComponent = () => {
  const accounts = useAtomValue(accountsAtom);
  const removeAccount = useSetAtom(removeAccountAtom);
  const selectAccount = useSetAtom(selectAccountAtom);

  const rm = (accountName: string) => {
    if (confirm(`确定要删除账户 "${accountName}" 吗？`)) {
      removeAccount(accountName);
      if (accounts.length === 1) {
        clearAccountConfig();
      }
    }
  };

  const [showAddAccount, setShowAddAccount] = useState(accounts.length === 0);

  if (showAddAccount) {
    return <AddAccountComponent onBack={() => setShowAddAccount(false)} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-1">账户</h3>
        <p className="text-sm text-muted-foreground">
          管理您的交易账户
        </p>
      </div>

      <div className="flex gap-2 mb-4">
        <Button onClick={() => setShowAddAccount(true)}>
          + 添加账户
        </Button>
        <Button variant="outline" onClick={() => {/* TODO: Export accounts */}}>
          导出账户
        </Button>
        <Button variant="outline" onClick={() => {/* TODO: Import accounts */}}>
          导入账户
        </Button>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>名称</TableHead>
            <TableHead>地址</TableHead>
            <TableHead>状态</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {accounts.map((acc) => (
            <TableRow
              key={acc.name}
              className={acc.selected ? 'bg-muted' : ''}
              onClick={() => selectAccount(acc.name)}
            >
              <TableCell className="font-medium">{acc.name}</TableCell>
              <TableCell className="font-mono text-sm">
                {acc.config.funderAddress.substring(0, 10)}...
              </TableCell>
              <TableCell>
                {acc.selected ? (
                  <Badge variant="default">已选择</Badge>
                ) : (
                  <Badge variant="secondary">未选择</Badge>
                )}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    rm(acc.name);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

