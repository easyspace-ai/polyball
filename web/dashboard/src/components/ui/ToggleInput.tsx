import React from 'react';
import { Toggle } from './toggle';
import { cn } from '@/lib/utils';

export interface ToggleInputComponentProps {
  label?: string;
  labelYes?: string;
  labelNo?: string;
  disabled?: boolean;
  oneButton?: boolean;
  value: boolean;
  onChange: (value: boolean) => void;
}

export const ToggleInputComponent: React.FC<ToggleInputComponentProps> = ({
  oneButton,
  labelYes = 'Yes',
  labelNo = 'No',
  label,
  disabled,
  value,
  onChange,
}) => {
  if (oneButton) {
    return (
      <Toggle
        pressed={value}
        onPressedChange={onChange}
        disabled={disabled}
        className={cn(
          'flex items-center justify-center font-bold uppercase border-2 rounded-md transition-opacity px-2 w-full',
          value ? 'opacity-100' : 'opacity-30'
        )}
      >
        {label || (value ? labelYes : labelNo)}
      </Toggle>
    );
  }

  return (
    <div className={cn('grid grid-cols-2 gap-2 w-full', disabled && 'opacity-30')}>
      <Toggle
        pressed={value}
        onPressedChange={() => onChange(true)}
        disabled={disabled}
        className={cn(
          'flex items-center justify-center font-bold uppercase border-2 rounded-md hover:opacity-100 transition-opacity cursor-pointer px-2',
          value ? 'opacity-100' : 'opacity-30'
        )}
      >
        {labelYes}
      </Toggle>
      <Toggle
        pressed={!value}
        onPressedChange={() => onChange(false)}
        disabled={disabled}
        className={cn(
          'flex items-center justify-center font-bold uppercase border-2 rounded-md hover:opacity-100 transition-opacity cursor-pointer px-2',
          !value ? 'opacity-100' : 'opacity-30'
        )}
      >
        {labelNo}
      </Toggle>
    </div>
  );
};

// 导出别名以保持兼容性
export const ToggleInput = ToggleInputComponent;

