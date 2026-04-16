// 安全的数学运算工具（处理精度问题）

export const adjust = (value: number, precision: number): number => {
  return Math.round(value / precision) * precision;
};

export const round = (value: number, decimals: number): number => {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
};

