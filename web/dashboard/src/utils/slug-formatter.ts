/**
 * 简化 slug 格式
 * 从 btc-updown-15m-1766599200 或 eth-updown-1h-1766599200 变成 BTC-15m 或 ETH-1h
 * 从 bitcoin-up-or-down-december-24-12pm-et 变成 BTC-1h
 */
export function formatSlug(slug: string): string {
  if (!slug) return '';
  
  // 匹配格式：{crypto}-updown-{period}-{timestamp} 或 {crypto}-up-or-down-{date}-{time}-et
  // 例如：btc-updown-15m-1766599200 或 bitcoin-up-or-down-december-24-12pm-et
  
  // 处理 updown 格式：btc-updown-15m-1766599200 或 eth-updown-1h-1766599200
  const updownMatch = slug.match(/^([a-z]+)-updown-([0-9]+[a-z]+)-/i);
  if (updownMatch) {
    const crypto = updownMatch[1];
    const period = updownMatch[2];
    // 提取币种首字母大写（btc -> BTC, eth -> ETH）
    const cryptoUpper = crypto.toUpperCase();
    return `${cryptoUpper}-${period}`;
  }
  
  // 处理 up-or-down 格式：bitcoin-up-or-down-december-24-12pm-et 或 ethereum-up-or-down-december-24-12pm-et
  // 这种格式通常是 1h 周期
  if (slug.includes('-up-or-down-')) {
    const cryptoMatch = slug.match(/^([a-z]+)-up-or-down-/i);
    if (cryptoMatch) {
      const crypto = cryptoMatch[1];
      // bitcoin -> BTC, ethereum -> ETH
      const cryptoUpper = crypto === 'bitcoin' ? 'BTC' : crypto === 'ethereum' ? 'ETH' : crypto === 'solana' ? 'SOL' : crypto === 'ripple' ? 'XRP' : crypto.toUpperCase();
      return `${cryptoUpper}-1h`;
    }
  }
  
  // 如果都不匹配，尝试提取币种和周期
  // 简单处理：提取前3-4个字符作为币种，查找数字+字母作为周期
  const periodMatch = slug.match(/(\d+[a-z]+)/i);
  const cryptoMatch = slug.match(/^([a-z]{3,4})/i);
  
  if (cryptoMatch && periodMatch) {
    const crypto = cryptoMatch[1].toUpperCase();
    const period = periodMatch[1];
    return `${crypto}-${period}`;
  }
  
  // 如果无法解析，返回原值（去掉时间戳部分）
  return slug.replace(/-\d+$/, '').replace(/-updown-/, '-').replace(/-up-or-down-.*/, '-1h');
}

