package api

import (
	"crypto/ecdsa"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"polymarket-trader/config"
	"polymarket-trader/db"
	"polymarket-trader/models"
	"polymarket-trader/polymarket"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// CreateAccountRequest 创建账号请求
type CreateAccountRequest struct {
	Name         string `json:"name" binding:"required"`
	PrivateKey   string `json:"privateKey" binding:"required"`
	ProxyAddress string `json:"proxyAddress" binding:"required"`
}

// UpdateAccountRequest 更新账号请求
type UpdateAccountRequest struct {
	Name         string `json:"name"`
	ProxyAddress string `json:"proxyAddress"`
	IsActive     *bool  `json:"isActive"`
}

// APICredentialsResponse API Credentials 响应
type APICredentialsResponse struct {
	APIKey        string `json:"apiKey"`
	APISecret     string `json:"apiSecret"`
	APIPassphrase string `json:"apiPassphrase"`
	ProxyAddress  string `json:"proxyAddress"`
}

// normalizePrivateKey 标准化私钥格式
func normalizePrivateKey(key string) (string, error) {
	key = strings.TrimPrefix(key, "0x")
	key = strings.TrimPrefix(key, "0X")

	if len(key) != 64 {
		return "", fmt.Errorf("invalid private key length: expected 64 hex chars, got %d", len(key))
	}

	if matched, _ := regexp.MatchString("^[0-9a-fA-F]{64}$", key); !matched {
		return "", fmt.Errorf("invalid private key format: must be hex")
	}

	return key, nil
}

// deriveAddressFromPrivateKey 从私钥派生地址
func deriveAddressFromPrivateKey(privateKey string) (string, error) {
	key, err := normalizePrivateKey(privateKey)
	if err != nil {
		return "", err
	}

	privateKeyECDSA, err := crypto.HexToECDSA(key)
	if err != nil {
		return "", fmt.Errorf("failed to parse private key: %w", err)
	}

	publicKey := privateKeyECDSA.Public().(*ecdsa.PublicKey)
	address := crypto.PubkeyToAddress(*publicKey).Hex()

	return address, nil
}

// CreateAccount 创建账号
func CreateAccount(c *gin.Context) {
	var req CreateAccountRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	_, err := normalizePrivateKey(req.PrivateKey)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("invalid private key: %v", err)})
		return
	}

	_, err = deriveAddressFromPrivateKey(req.PrivateKey)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("failed to derive address: %v", err)})
		return
	}

	if !common.IsHexAddress(req.ProxyAddress) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid proxy address format"})
		return
	}
	proxyAddress := common.HexToAddress(req.ProxyAddress).Hex()

	var existingAccount models.Account
	if result := db.DB.Where("name = ?", req.Name).First(&existingAccount); result.Error == nil {
		c.JSON(http.StatusConflict, gin.H{"error": "account name already exists"})
		return
	}

	normalizedKey, _ := normalizePrivateKey(req.PrivateKey)
	account := models.Account{
		Name:                req.Name,
		ProxyAddress:        proxyAddress,
		EncryptedPrivateKey: normalizedKey,
		APIKey:              "",
		APISecret:           "",
		APIPassphrase:       "",
		IsActive:            false,
	}

	if result := db.DB.Create(&account); result.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": fmt.Sprintf("failed to create account: %v", result.Error)})
		return
	}

	go func(accountID uint) {
		if err := fetchAndSaveAPIKey(accountID); err != nil {
			fmt.Printf("Failed to fetch API key for account %d: %v\n", accountID, err)
		}
	}(account.ID)

	c.JSON(http.StatusCreated, account.ToResponse())
}

// fetchAndSaveAPIKey 获取并保存 API Key
func fetchAndSaveAPIKey(accountID uint) error {
	var account models.Account
	if result := db.DB.First(&account, accountID); result.Error != nil {
		return fmt.Errorf("account not found: %w", result.Error)
	}

	privateKey, err := account.DecryptPrivateKeyForUse()
	if err != nil {
		return fmt.Errorf("decrypt private key: %w", err)
	}

	clobURL := config.Global.PolymarketAPIURL
	if clobURL == "" {
		clobURL = "https://clob.polymarket.com"
	}

	client := polymarket.NewClobClient(clobURL, 137, nil)

	if err := client.SetPrivateKey(privateKey); err != nil {
		return fmt.Errorf("set private key: %w", err)
	}

	creds, err := client.CreateApiKey()
	if err != nil {
		return fmt.Errorf("create API key: %w", err)
	}

	account.APIKey = creds.APIKey
	account.APISecret = creds.Secret
	account.APIPassphrase = creds.Passphrase
	account.IsActive = true

	if result := db.DB.Save(&account); result.Error != nil {
		return fmt.Errorf("save account: %w", result.Error)
	}

	fmt.Printf("Successfully fetched and saved API key for account %d\n", accountID)
	return nil
}

// GetAccounts 获取所有账号
func GetAccounts(c *gin.Context) {
	var accounts []models.Account
	if result := db.DB.Find(&accounts); result.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	response := make([]models.AccountResponse, len(accounts))
	for i, account := range accounts {
		response[i] = account.ToResponse()
	}

	c.JSON(http.StatusOK, response)
}

// GetAccount 获取单个账号
func GetAccount(c *gin.Context) {
	id := c.Param("id")

	var account models.Account
	if result := db.DB.First(&account, id); result.Error != nil {
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "account not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	c.JSON(http.StatusOK, account.ToResponse())
}

// GetAccountCredentials 获取账号 API Credentials（给前端使用）
func GetAccountCredentials(c *gin.Context) {
	id := c.Param("id")

	var account models.Account
	if result := db.DB.First(&account, id); result.Error != nil {
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "account not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	if account.APIKey == "" {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"error": "API credentials not ready yet. Please wait a moment and try again.",
		})
		return
	}

	c.JSON(http.StatusOK, APICredentialsResponse{
		APIKey:        account.APIKey,
		APISecret:     account.APISecret,
		APIPassphrase: account.APIPassphrase,
		ProxyAddress:  account.ProxyAddress,
	})
}

// UpdateAccount 更新账号
func UpdateAccount(c *gin.Context) {
	id := c.Param("id")

	var account models.Account
	if result := db.DB.First(&account, id); result.Error != nil {
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "account not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	var req UpdateAccountRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if req.Name != "" {
		var existing models.Account
		if result := db.DB.Where("name = ? AND id != ?", req.Name, account.ID).First(&existing); result.Error == nil {
			c.JSON(http.StatusConflict, gin.H{"error": "account name already exists"})
			return
		}
		account.Name = req.Name
	}

	if req.ProxyAddress != "" {
		if !common.IsHexAddress(req.ProxyAddress) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid proxy address format"})
			return
		}
		account.ProxyAddress = common.HexToAddress(req.ProxyAddress).Hex()
	}

	if req.IsActive != nil {
		account.IsActive = *req.IsActive
	}

	if result := db.DB.Save(&account); result.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	c.JSON(http.StatusOK, account.ToResponse())
}

// DeleteAccount 删除账号
func DeleteAccount(c *gin.Context) {
	id := c.Param("id")

	var account models.Account
	if result := db.DB.First(&account, id); result.Error != nil {
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "account not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	if result := db.DB.Delete(&account); result.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "account deleted successfully"})
}

// SetActiveAccount 设置当前活动账号
func SetActiveAccount(c *gin.Context) {
	id := c.Param("id")

	if result := db.DB.Model(&models.Account{}).Update("is_active", false); result.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	var account models.Account
	if result := db.DB.First(&account, id); result.Error != nil {
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "account not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	account.IsActive = true
	if result := db.DB.Save(&account); result.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": result.Error.Error()})
		return
	}

	c.JSON(http.StatusOK, account.ToResponse())
}
