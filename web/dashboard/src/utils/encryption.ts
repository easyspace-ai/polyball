// 加密工具函数 - 使用 Web Crypto API 进行 AES-GCM 加密

/**
 * 获取加密密钥（从环境变量或使用默认密钥）
 * 注意：在生产环境中，应该使用更安全的方式管理密钥
 */
async function getEncryptionKey(): Promise<CryptoKey> {
  // 使用环境变量中的密钥，如果没有则使用默认密钥
  const keyMaterial = import.meta.env.VITE_ENCRYPTION_KEY || 'polymarket-default-encryption-key-2024';
  
  // 将字符串转换为 ArrayBuffer
  const encoder = new TextEncoder();
  const keyData = encoder.encode(keyMaterial);
  
  // 使用 PBKDF2 派生密钥
  const baseKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    'PBKDF2',
    false,
    ['deriveBits', 'deriveKey']
  );
  
  // 派生 AES-GCM 密钥
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(16), // 固定 salt（可以改进为随机 salt）
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );
  
  return key;
}

/**
 * 加密文本
 */
export async function encryptText(plaintext: string): Promise<string> {
  try {
    const key = await getEncryptionKey();
    const encoder = new TextEncoder();
    const data = encoder.encode(plaintext);
    
    // 生成随机 IV（初始化向量）
    const iv = crypto.getRandomValues(new Uint8Array(12));
    
    // 加密
    const encrypted = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv,
      },
      key,
      data
    );
    
    // 将 IV 和加密数据组合并转换为 base64
    const combined = new Uint8Array(iv.length + encrypted.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(encrypted), iv.length);
    
    // 转换为 base64 字符串
    const base64 = btoa(String.fromCharCode(...combined));
    return base64;
  } catch (error) {
    console.error('❌ Encryption failed:', error);
    throw new Error('Failed to encrypt data');
  }
}

/**
 * 解密文本
 */
export async function decryptText(ciphertext: string): Promise<string> {
  try {
    const key = await getEncryptionKey();
    
    // 从 base64 解码
    const combined = Uint8Array.from(atob(ciphertext), c => c.charCodeAt(0));
    
    // 提取 IV 和加密数据
    const iv = combined.slice(0, 12);
    const encrypted = combined.slice(12);
    
    // 解密
    const decrypted = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv,
      },
      key,
      encrypted
    );
    
    // 转换为字符串
    const decoder = new TextDecoder();
    return decoder.decode(decrypted);
  } catch (error) {
    console.error('❌ Decryption failed:', error);
    throw new Error('Failed to decrypt data');
  }
}

/**
 * 检查字符串是否是加密格式
 * 加密的字符串应该是 base64 格式，且不应该看起来像私钥（hex 字符串）
 */
export function isEncrypted(text: string): boolean {
  try {
    if (!text || text.length < 20) {
      return false;
    }
    
    // 如果以 0x 开头，肯定是私钥（未加密）
    if (text.startsWith('0x')) {
      return false;
    }
    
    // 检查是否是有效的 hex 字符串（64 个 hex 字符，典型的私钥格式）
    // 私钥通常是 64 个十六进制字符（不带 0x 前缀）
    const hexPattern = /^[0-9a-fA-F]{64}$/;
    if (hexPattern.test(text)) {
      return false; // 这是私钥格式，不是加密的
    }
    
    // 检查是否是有效的 base64 字符串
    // base64 字符串通常更长（加密后的数据 + IV）
    // 并且只包含 base64 字符
    const base64Pattern = /^[A-Za-z0-9+/=]+$/;
    if (!base64Pattern.test(text)) {
      return false; // 不是有效的 base64 格式
    }
    
    // 尝试解码 base64，如果成功且长度合理，可能是加密的
    const decoded = atob(text);
    // 加密后的数据应该至少包含 IV (12 bytes) + 一些加密数据
    // 所以解码后的长度应该 >= 12
    if (decoded.length >= 12) {
      return true;
    }
    
    return false;
  } catch {
    return false;
  }
}

