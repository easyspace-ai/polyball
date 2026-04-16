package api

import (
	"net/http"

	"polymarket-trader/config"
	"polymarket-trader/db"
	"polymarket-trader/models"
	"polymarket-trader/polymarket"

	"github.com/gin-gonic/gin"
)

func GetTomorrowMarkets(c *gin.Context) {
	markets, err := polymarket.GlobalClient.FetchUpcomingBasketball(config.Global.AllowedSports, config.Global.GammaTagID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if markets == nil {
		markets = []models.Market{}
	}

	for _, m := range markets {
		db.DB.Where("id = ?", m.ID).Assign(m).FirstOrCreate(&models.Market{})
	}

	c.JSON(http.StatusOK, markets)
}

// GetAllMarkets 获取所有篮球赛事（测试用，不过滤价格和开赛状态）
func GetAllMarkets(c *gin.Context) {
	markets, err := polymarket.GlobalClient.FetchAllBasketball(config.Global.AllowedSports, config.Global.GammaTagID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if markets == nil {
		markets = []models.Market{}
	}

	for _, m := range markets {
		db.DB.Where("id = ?", m.ID).Assign(m).FirstOrCreate(&models.Market{})
	}

	c.JSON(http.StatusOK, markets)
}

func GetOrderBook(c *gin.Context) {
	id := c.Param("id")

	var market models.Market
	if err := db.DB.First(&market, "id = ?", id).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "market not found"})
		return
	}

	tokenID := market.TokenIDYes
	if tokenID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "no token ID for market"})
		return
	}

	book, err := polymarket.GlobalClient.FetchOrderBook(tokenID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, book)
}
