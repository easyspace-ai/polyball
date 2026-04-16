package models

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"gorm.io/gorm"
)

// Account 账户模型，存储交易账户信息
// 私钥使用 AES-GCM 加密存储
type Account struct {
	ID       uint   `gorm:"primaryKey" json:"id"`
	Name     string `gorm:"not null" json:"name"`
	IsActive bool   `gorm:"default:false" json:"is_active"`

	// 代理钱包地址 (用于接收资金和查询余额)
	ProxyAddress string `gorm:"not null;index" json:"proxy_address"`

	// 私钥 (加密存储，仅后端自动交易使用)
	EncryptedPrivateKey string `gorm:"not null" json:"-"` // 不在 JSON 中暴露

	// API Credentials (从 Polymarket CLOB API 获取)
	APIKey        string `gorm:"not null" json:"-"`
	APISecret     string `gorm:"not null" json:"-"` // base64 encoded
	APIPassphrase string `gorm:"not null" json:"-"`

	// 上次使用时间
	LastUsedAt *time.Time `json:"last_used_at"`

	CreatedAt time.Time      `json:"created_at"`
	UpdatedAt time.Time      `json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// AccountResponse 返回给前端的账户信息（不包含敏感数据）
type AccountResponse struct {
	ID            uint       `json:"id"`
	Name          string     `json:"name"`
	IsActive      bool       `json:"is_active"`
	ProxyAddress  string     `json:"proxy_address"`
	LastUsedAt    *time.Time `json:"last_used_at"`
	CreatedAt     time.Time  `json:"created_at"`
}

// ToResponse 转换为响应格式（脱敏）
func (a *Account) ToResponse() AccountResponse {
	return AccountResponse{
		ID:           a.ID,
		Name:         a.Name,
		IsActive:     a.IsActive,
		ProxyAddress: a.ProxyAddress,
		LastUsedAt:   a.LastUsedAt,
		CreatedAt:    a.CreatedAt,
	}
}

// APICredentials API 凭证（用于前端直连）
type APICredentials struct {
	APIKey        string `json:"api_key"`
	APISecret     string `json:"api_secret"`
	APIPassphrase string `json:"api_passphrase"`
	ProxyAddress  string `json:"proxy_address"`
}

// ToAPICredentials 转换为 API 凭证（给前端使用）
func (a *Account) ToAPICredentials() APICredentials {
	return APICredentials{
		APIKey:        a.APIKey,
		APISecret:     a.APISecret,
		APIPassphrase: a.APIPassphrase,
		ProxyAddress:  a.ProxyAddress,
	}
}

// 加密相关函数

// getEncryptionKey 从环境变量或生成默认密钥
func getEncryptionKey() ([]byte, error) {
	key := os.Getenv("ACCOUNT_ENCRYPTION_KEY")
	if key == "" {
		// 如果没有设置环境变量，使用基于机器指纹的默认密钥
		// 注意：这不如环境变量安全，但对于自用项目足够
		defaultKey := generateDefaultKey()
		return defaultKey, nil
	}

	// 如果提供的是 hex 字符串，解码它
	if len(key) == 64 {
		return hex.DecodeString(key)
	}

	// 否则使用 SHA256 哈希
	hash := sha256.Sum256([]byte(key))
	return hash[:], nil
}

// generateDefaultKey 生成基于机器信息的默认密钥
func generateDefaultKey() []byte {
	// 组合一些机器特定信息
	info := os.Getenv("HOME") + os.Getenv("USER") + "polyball-salt"
	hash := sha256.Sum256([]byte(info))
	return hash[:]
}

// EncryptPrivateKey 加密私钥
func EncryptPrivateKey(privateKey string) (string, error) {
	key, err := getEncryptionKey()
	if err != nil {
		return "", fmt.Errorf("get encryption key: %w", err)
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return "", fmt.Errorf("create cipher: %w", err)
	}

	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("create GCM: %w", err)
	}

	nonce := make([]byte, gcm.NonceSize())
	if _, err = io.ReadFull(rand.Reader, nonce); err != nil {
		return "", fmt.Errorf("generate nonce: %w", err)
	}

	ciphertext := gcm.Seal(nonce, nonce, []byte(privateKey), nil)
	return base64.StdEncoding.EncodeToString(ciphertext), nil
}

// DecryptPrivateKey 解密私钥
func DecryptPrivateKey(encrypted string) (string, error) {
	key, err := getEncryptionKey()
	if err != nil {
		return "", fmt.Errorf("get encryption key: %w", err)
	}

	ciphertext, err := base64.StdEncoding.DecodeString(encrypted)
	if err != nil {
		return "", fmt.Errorf("decode base64: %w", err)
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return "", fmt.Errorf("create cipher: %w", err)
	}

	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("create GCM: %w", err)
	}

	if len(ciphertext) < gcm.NonceSize() {
		return "", errors.New("ciphertext too short")
	}

	nonce, ciphertext := ciphertext[:gcm.NonceSize()], ciphertext[gcm.NonceSize():]
	plaintext, err := gcm.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return "", fmt.Errorf("decrypt: %w", err)
	}

	return string(plaintext), nil
}

// BeforeCreate 在创建前加密私钥
func (a *Account) BeforeCreate(tx *gorm.DB) error {
	if a.EncryptedPrivateKey != "" && !isEncrypted(a.EncryptedPrivateKey) {
		encrypted, err := EncryptPrivateKey(a.EncryptedPrivateKey)
		if err != nil {
			return fmt.Errorf("encrypt private key: %w", err)
		}
		a.EncryptedPrivateKey = encrypted
	}
	return nil
}

// BeforeUpdate 在更新前加密私钥
func (a *Account) BeforeUpdate(tx *gorm.DB) error {
	if a.EncryptedPrivateKey != "" && !isEncrypted(a.EncryptedPrivateKey) {
		encrypted, err := EncryptPrivateKey(a.EncryptedPrivateKey)
		if err != nil {
			return fmt.Errorf("encrypt private key: %w", err)
		}
		a.EncryptedPrivateKey = encrypted
	}
	return nil
}

// isEncrypted 检查私钥是否已加密
func isEncrypted(privateKey string) bool {
	// 如果已经是 base64 并且能解码，认为是加密的
	decoded, err := base64.StdEncoding.DecodeString(privateKey)
	if err != nil {
		return false
	}
	// 检查是否有 GCM nonce 前缀 (12 bytes for AES-GCM)
	return len(decoded) > 12
}

// DecryptPrivateKeyForUse 解密私钥供使用（内部方法，谨慎使用）
func (a *Account) DecryptPrivateKeyForUse() (string, error) {
	return DecryptPrivateKey(a.EncryptedPrivateKey)
}