package api

import (
	"net/http"
	"strings"

	"polymarket-trader/polymarket"

	"github.com/gin-gonic/gin"
)

func forwardClobL1Response(c *gin.Context, body []byte, status int) {
	if status == http.StatusForbidden {
		c.JSON(http.StatusBadGateway, gin.H{
			"error":    "Polymarket CLOB 返回 403：经 HTTP_PROXY_URL 访问常被 Cloudflare/代理拦截。请在 backend/.env 设置 POLYMARKET_USE_HTTP_PROXY=false，让 CLOB/Gamma 直连（依赖本机网络或系统 TUN）；或换可用代理。",
			"upstream": strings.TrimSpace(string(body)),
		})
		return
	}
	c.Data(status, "application/json", body)
}

type ClobL1AuthRequest struct {
	Address   string `json:"address" binding:"required"`
	Signature string `json:"signature" binding:"required"`
	Timestamp string `json:"timestamp" binding:"required"`
	Nonce     string `json:"nonce"`
}

func ClobDeriveAPIKey(c *gin.Context) {
	var req ClobL1AuthRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	nonce := req.Nonce
	if nonce == "" {
		nonce = "0"
	}
	body, status, err := polymarket.GlobalClient.ClobAuthL1("GET", "/auth/derive-api-key", nil, req.Address, req.Signature, req.Timestamp, nonce)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": err.Error()})
		return
	}
	forwardClobL1Response(c, body, status)
}

func ClobCreateAPIKey(c *gin.Context) {
	var req ClobL1AuthRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	nonce := req.Nonce
	if nonce == "" {
		nonce = "0"
	}
	// CLOB expects a JSON body on create (official clob-client uses POST with payload).
	body, status, err := polymarket.GlobalClient.ClobAuthL1("POST", "/auth/api-key", []byte("{}"), req.Address, req.Signature, req.Timestamp, nonce)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": err.Error()})
		return
	}
	forwardClobL1Response(c, body, status)
}

type CredentialsRequest struct {
	APIKey     string `json:"apiKey" binding:"required"`
	Secret     string `json:"secret" binding:"required"`
	Passphrase string `json:"passphrase" binding:"required"`
	Address    string `json:"address" binding:"required"`
}

func SetCredentials(c *gin.Context) {
	var req CredentialsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	polymarket.GlobalClient.SetCredentials(&polymarket.L2Credentials{
		APIKey:     req.APIKey,
		Secret:     req.Secret,
		Passphrase: req.Passphrase,
		Address:    req.Address,
	})

	c.JSON(http.StatusOK, gin.H{"status": "ok", "address": req.Address})
}

func GetBalance(c *gin.Context) {
	if !polymarket.GlobalClient.HasCredentials() {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "no credentials set"})
		return
	}

	result, err := polymarket.GlobalClient.GetBalanceAllowance("COLLATERAL", "")
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if result == nil {
		result = map[string]interface{}{}
	}
	// 统一给前端的 balance 字段（CLOB 可能用不同 key）
	if _, ok := result["balance"]; !ok {
		if v, ok := result["available"]; ok {
			result["balance"] = v
		}
	}

	c.JSON(http.StatusOK, result)
}

func GetWalletStatus(c *gin.Context) {
	creds := polymarket.GlobalClient.GetCredentials()
	if creds == nil {
		c.JSON(http.StatusOK, gin.H{"connected": false})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"connected": true,
		"address":   creds.Address,
	})
}
