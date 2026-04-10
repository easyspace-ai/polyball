package api

import (
	"net/http"

	"polymarket-trader/polymarket"

	"github.com/gin-gonic/gin"
)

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
