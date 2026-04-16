package polymarket

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/crypto"
)

// ClobClient 支持 L1(私钥签名) 和 L2(API Key HMAC) 认证的 CLOB 客户端
type ClobClient struct {
	httpClient *http.Client
	baseURL    string
	chainID    int

	// L1 认证 (私钥签名订单)
	privateKey *ecdsa.PrivateKey
	address  string

	// L2 认证 (API Key HMAC 签名请求)
	creds *L2Credentials
}

// NewClobClient 创建 CLOB 客户端
func NewClobClient(baseURL string, chainID int, httpClient *http.Client) *ClobClient {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 30 * time.Second}
	}

	return &ClobClient{
		httpClient: httpClient,
		baseURL:    strings.TrimSuffix(baseURL, "/"),
		chainID:    chainID,
	}
}

// SetPrivateKey 设置私钥 (L1 认证)
func (c *ClobClient) SetPrivateKey(privateKeyHex string) error {
	// 去掉 0x 前缀
	privateKeyHex = strings.TrimPrefix(privateKeyHex, "0x")
	privateKeyHex = strings.TrimPrefix(privateKeyHex, "0X")

	// 解码私钥
	privateKeyBytes, err := hex.DecodeString(privateKeyHex)
	if err != nil {
		return fmt.Errorf("invalid private key hex: %w", err)
	}

	// 解析私钥
	privateKey, err := crypto.ToECDSA(privateKeyBytes)
	if err != nil {
		return fmt.Errorf("invalid private key: %w", err)
	}

	c.privateKey = privateKey
	c.address = crypto.PubkeyToAddress(privateKey.PublicKey).Hex()

	return nil
}

// SetCredentials 设置 API Credentials (L2 认证)
func (c *ClobClient) SetCredentials(creds *L2Credentials) {
	c.creds = creds
}

// GetAddress 获取地址
func (c *ClobClient) GetAddress() string {
	return c.address
}

// HasL1Auth 是否有 L1 认证 (私钥)
func (c *ClobClient) HasL1Auth() bool {
	return c.privateKey != nil
}

// HasL2Auth 是否有 L2 认证 (API Key)
func (c *ClobClient) HasL2Auth() bool {
	return c.creds != nil
}

// ==================== L1 认证方法 (私钥签名) ====================

// CreateApiKey 创建或获取 API Key (使用 L1 认证)
func (c *ClobClient) CreateApiKey() (*L2Credentials, error) {
	if !c.HasL1Auth() {
		return nil, fmt.Errorf("L1 auth not available: private key not set")
	}

	// 构建 L1 认证头
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	nonce := "0"

	signature, err := c.signClobAuth(timestamp, nonce)
	if err != nil {
		return nil, fmt.Errorf("sign auth message: %w", err)
	}

	// 尝试 POST 创建 API Key
	resp, err := c.l1Request("POST", "/auth/api-key", nil, signature, timestamp, nonce)
	if err != nil {
		// 如果已存在，尝试 GET 获取
		resp, err = c.l1Request("GET", "/auth/derive-api-key", nil, signature, timestamp, nonce)
		if err != nil {
			return nil, fmt.Errorf("create/derive api key: %w", err)
		}
	}

	// 解析响应
	var result struct {
		ApiKey     string `json:"apiKey"`
		Secret     string `json:"secret"`
		Passphrase string `json:"passphrase"`
	}
	if err := json.Unmarshal(resp, &result); err != nil {
		return nil, fmt.Errorf("parse api key response: %w", err)
	}

	creds := &L2Credentials{
		APIKey:     result.ApiKey,
		Secret:     result.Secret,
		Passphrase: result.Passphrase,
		Address:    c.address,
	}

	// 设置到客户端
	c.SetCredentials(creds)

	return creds, nil
}

// signClobAuth 签名 CLOB 认证消息
func (c *ClobClient) signClobAuth(timestamp, nonce string) (string, error) {
	// CLOB EIP-712 签名
	// 实际实现需要根据 Polymarket CLOB 的具体 EIP-712 结构
	// 这里简化实现

	// 构建要签名的数据
	data := map[string]interface{}{
		"address":   c.address,
		"timestamp": timestamp,
		"nonce":     nonce,
		"message":   "This message attests that I control the given wallet",
	}

	// 计算消息哈希
	jsonData, _ := json.Marshal(data)
	hash := crypto.Keccak256Hash(jsonData)

	// 签名
	signature, err := crypto.Sign(hash.Bytes(), c.privateKey)
	if err != nil {
		return "", fmt.Errorf("sign message: %w", err)
	}

	// 转换为 Ethereum 签名格式 (v = 27 or 28)
	signature[64] += 27

	return hex.EncodeToString(signature), nil
}

// l1Request 发送 L1 认证请求
func (c *ClobClient) l1Request(method, path string, body interface{}, signature, timestamp, nonce string) ([]byte, error) {
	var bodyReader io.Reader
	if body != nil {
		bodyBytes, err := json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("marshal body: %w", err)
		}
		bodyReader = bytes.NewReader(bodyBytes)
	}

	req, err := http.NewRequest(method, c.baseURL+path, bodyReader)
	if err != nil {
		return nil, fmt.Errorf("create request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("POLY_ADDRESS", c.address)
	req.Header.Set("POLY_SIGNATURE", signature)
	req.Header.Set("POLY_TIMESTAMP", timestamp)
	req.Header.Set("POLY_NONCE", nonce)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("do request: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("API error %d: %s", resp.StatusCode, string(respBody))
	}

	return respBody, nil
}

// ==================== L2 认证方法 (API Key HMAC 签名) ====================

// buildHMACSignature 构建 HMAC 签名
func (c *ClobClient) buildHMACSignature(timestamp, method, path string, body []byte) (string, error) {
	if c.creds == nil {
		return "", fmt.Errorf("L2 credentials not set")
	}

	message := timestamp + method + path
	if len(body) > 0 {
		message += string(body)
	}

	// 解码 secret (base64)
	secretBytes, err := base64.StdEncoding.DecodeString(c.creds.Secret)
	if err != nil {
		return "", fmt.Errorf("decode secret: %w", err)
	}

	// HMAC-SHA256
	mac := hmac.New(sha256.New, secretBytes)
	mac.Write([]byte(message))
	signature := base64.StdEncoding.EncodeToString(mac.Sum(nil))

	return signature, nil
}

// l2Request 发送 L2 认证请求
func (c *ClobClient) l2Request(method, path string, body interface{}) ([]byte, error) {
	if c.creds == nil {
		return nil, fmt.Errorf("L2 credentials not set")
	}

	var bodyBytes []byte
	if body != nil {
		var err error
		bodyBytes, err = json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("marshal body: %w", err)
		}
	}

	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	signature, err := c.buildHMACSignature(timestamp, method, path, bodyBytes)
	if err != nil {
		return nil, fmt.Errorf("build HMAC signature: %w", err)
	}

	var bodyReader io.Reader
	if len(bodyBytes) > 0 {
		bodyReader = bytes.NewReader(bodyBytes)
	}

	req, err := http.NewRequest(method, c.baseURL+path, bodyReader)
	if err != nil {
		return nil, fmt.Errorf("create request: %w", err)
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("POLY_ADDRESS", c.creds.Address)
	req.Header.Set("POLY_SIGNATURE", signature)
	req.Header.Set("POLY_TIMESTAMP", timestamp)
	req.Header.Set("POLY_API_KEY", c.creds.APIKey)
	req.Header.Set("POLY_PASSPHRASE", c.creds.Passphrase)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("do request: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read response: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("API error %d: %s", resp.StatusCode, string(respBody))
	}

	return respBody, nil
}

// GetBalanceAllowance 获取余额 (L2 认证)
func (c *ClobClient) GetBalanceAllowance(assetType string) (map[string]interface{}, error) {
	path := "/balance-allowance"
	if assetType != "" {
		path += "?asset_type=" + assetType
	}

	data, err := c.l2Request("GET", path, nil)
	if err != nil {
		return nil, err
	}

	var result map[string]interface{}
	if err := json.Unmarshal(data, &result); err != nil {
		return nil, fmt.Errorf("unmarshal response: %w", err)
	}

	return result, nil
}

// PostOrder 提交订单 (L2 认证，但订单需要 L1 签名)
func (c *ClobClient) PostOrder(signedOrder *SignedOrder) (*PostOrderResponse, error) {
	data, err := c.l2Request("POST", "/order", signedOrder)
	if err != nil {
		return nil, fmt.Errorf("post order: %w", err)
	}

	var resp PostOrderResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, fmt.Errorf("unmarshal order response: %w", err)
	}

	return &resp, nil
}

// PostOrders 批量提交订单
func (c *ClobClient) PostOrders(orders []SignedOrder) ([]PostOrderResponse, error) {
	data, err := c.l2Request("POST", "/orders", orders)
	if err != nil {
		return nil, fmt.Errorf("post batch orders: %w", err)
	}

	var resp []PostOrderResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, fmt.Errorf("unmarshal batch response: %w", err)
	}

	return resp, nil
}

// CancelAll 取消所有订单
func (c *ClobClient) CancelAll() error {
	_, err := c.l2Request("DELETE", "/cancel-all", nil)
	return err
}

// CancelOrder 取消单个订单
func (c *ClobClient) CancelOrder(orderID string) error {
	_, err := c.l2Request("DELETE", "/order/"+orderID, nil)
	return err
}

// OpenOrder 未成交订单类型
type OpenOrder struct {
	ID            string `json:"id"`
	Status        string `json:"status"`
	Market        string `json:"market"`
	Side          string `json:"side"`
	Price         string `json:"price"`
	OriginalSize  string `json:"original_size"`
	RemainingSize string `json:"remaining_size"`
	CreatedAt     string `json:"created_at"`
}

// Trade 交易类型
type Trade struct {
	ID            string `json:"id"`
	Market        string `json:"market"`
	Side          string `json:"side"`
	Size          string `json:"size"`
	Price         string `json:"price"`
	Status        string `json:"status"`
	TransactionID string `json:"transaction_id"`
	CreatedAt     string `json:"created_at"`
}

// GetOpenOrders 获取未成交订单
func (c *ClobClient) GetOpenOrders() ([]OpenOrder, error) {
	data, err := c.l2Request("GET", "/orders", nil)
	if err != nil {
		return nil, err
	}

	var result struct {
		Data       []OpenOrder `json:"data"`
		NextCursor string      `json:"next_cursor"`
	}
	if err := json.Unmarshal(data, &result); err != nil {
		return nil, fmt.Errorf("unmarshal response: %w", err)
	}

	return result.Data, nil
}

// GetTrades 获取交易历史
func (c *ClobClient) GetTrades() ([]Trade, error) {
	data, err := c.l2Request("GET", "/trades", nil)
	if err != nil {
		return nil, err
	}

	var result struct {
		Data       []Trade `json:"data"`
		NextCursor string  `json:"next_cursor"`
	}
	if err := json.Unmarshal(data, &result); err != nil {
		return nil, fmt.Errorf("unmarshal response: %w", err)
	}

	return result.Data, nil
}