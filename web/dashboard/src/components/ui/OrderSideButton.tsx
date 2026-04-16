import React from 'react';
import { OrderSide } from '@/types/trading-types';
import { Button } from './button';
import { cn } from '@/lib/utils';

export const OrderSideButton = ({
  selected,
  side,
  onClick,
  label = side,
  className,
}: {
  selected: boolean;
  side: OrderSide;
  onClick: (side: OrderSide) => void;
  label?: string;
  className?: string;
}) => {
  const isBuy = side === OrderSide.Buy;

  return (
    <Button
      type="button"
      variant={selected ? "default" : "outline"}
      className={cn(
        className,
        "uppercase font-bold",
        {
          "bg-green-500 hover:bg-green-600": selected && isBuy,
          "bg-red-500 hover:bg-red-600": selected && !isBuy,
          "border-green-500 text-green-500": !selected && isBuy,
          "border-red-500 text-red-500": !selected && !isBuy,
        }
      )}
      onClick={() => onClick(side)}
    >
      {label}
    </Button>
  );
};

