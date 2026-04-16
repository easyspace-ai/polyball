// Safe math utilities for trading calculations

export const adjust = (value: number, precision: number): number => {
  if (precision <= 0) return Math.round(value);
  const factor = 1 / precision;
  return Math.round(value * factor) / factor;
};

export const add = (a: number | string, b: number | string): number => {
  const numA = typeof a === 'string' ? parseFloat(a) : a;
  const numB = typeof b === 'string' ? parseFloat(b) : b;
  return numA + numB;
};

export const multiply = (a: number | string, b: number | string): number => {
  const numA = typeof a === 'string' ? parseFloat(a) : a;
  const numB = typeof b === 'string' ? parseFloat(b) : b;
  return numA * numB;
};

export const afterDecimal = (value: number): number => {
  const str = value.toString();
  if (str.includes('.')) {
    return str.split('.')[1].length;
  }
  return 0;
};

