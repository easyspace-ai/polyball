package api

import (
	"net/http"

	"polymarket-trader/db"
	"polymarket-trader/models"

	"github.com/gin-gonic/gin"
)

func GetConfig(c *gin.Context) {
	var cfg models.UserConfig
	if err := db.DB.First(&cfg, 1).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, cfg)
}

func UpdateConfig(c *gin.Context) {
	var updates map[string]interface{}
	if err := c.ShouldBindJSON(&updates); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if err := db.DB.Model(&models.UserConfig{}).Where("id = 1").Updates(updates).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	var cfg models.UserConfig
	db.DB.First(&cfg, 1)
	c.JSON(http.StatusOK, cfg)
}
