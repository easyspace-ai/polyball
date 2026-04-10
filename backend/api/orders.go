package api

import (
	"encoding/json"
	"net/http"
	"time"

	"polymarket-trader/db"
	"polymarket-trader/models"
	"polymarket-trader/polymarket"

	"github.com/gin-gonic/gin"
)

type BuyRequest struct {
	SignedOrder  polymarket.SignedOrder `json:"signedOrder" binding:"required"`
	MarketID    string                 `json:"marketId" binding:"required"`
	MarketName  string                 `json:"marketName" binding:"required"`
	Outcome     string                 `json:"outcome" binding:"required"`
	OpenPrice   float64                `json:"openPrice" binding:"required"`
	AmountUSDC  float64                `json:"amountUsdc" binding:"required"`
	Shares      float64                `json:"shares" binding:"required"`
	StopLossPct float64                `json:"stopLossPct" binding:"required"`
	TokenID     string                 `json:"tokenId"`
	TickSize    string                 `json:"tickSize"`
	NegRisk     bool                   `json:"negRisk"`
}

type BuyBatchRequest struct {
	Orders []BuyRequest `json:"orders" binding:"required"`
}

type SellRequest struct {
	SignedOrder polymarket.SignedOrder `json:"signedOrder" binding:"required"`
	PositionID uint                   `json:"positionId" binding:"required"`
}

func BuyOrder(c *gin.Context) {
	var req BuyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	resp, err := polymarket.GlobalClient.PostSignedOrder(&req.SignedOrder)
	if err != nil {
		logTrade(req.MarketID, "BUY", req, "error", err.Error())
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	if !resp.Success {
		logTrade(req.MarketID, "BUY", req, "error", resp.ErrorMsg)
		c.JSON(http.StatusBadRequest, gin.H{"error": resp.ErrorMsg, "response": resp})
		return
	}

	now := time.Now()
	position := models.Position{
		MarketID:      req.MarketID,
		MarketName:    req.MarketName,
		Outcome:       req.Outcome,
		OpenPrice:     req.OpenPrice,
		AmountUSDC:    req.AmountUSDC,
		Shares:        req.Shares,
		StopLossPct:   req.StopLossPct,
		HighWatermark: req.OpenPrice,
		CurrentPrice:  req.OpenPrice,
		Status:        "open",
		OrderID:       resp.OrderID,
		TokenID:       req.TokenID,
		TickSize:      req.TickSize,
		NegRisk:       req.NegRisk,
		BoughtAt:      &now,
	}
	db.DB.Create(&position)

	logTrade(req.MarketID, "BUY", req, "ok", resp.OrderID)

	c.JSON(http.StatusOK, gin.H{"position": position, "orderResponse": resp})
}

func BuyBatchOrders(c *gin.Context) {
	var req BuyBatchRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var results []gin.H
	for _, order := range req.Orders {
		resp, err := polymarket.GlobalClient.PostSignedOrder(&order.SignedOrder)
		if err != nil {
			logTrade(order.MarketID, "BUY", order, "error", err.Error())
			results = append(results, gin.H{"marketId": order.MarketID, "success": false, "error": err.Error()})
			continue
		}

		if !resp.Success {
			logTrade(order.MarketID, "BUY", order, "error", resp.ErrorMsg)
			results = append(results, gin.H{"marketId": order.MarketID, "success": false, "error": resp.ErrorMsg})
			continue
		}

		now := time.Now()
		position := models.Position{
			MarketID:      order.MarketID,
			MarketName:    order.MarketName,
			Outcome:       order.Outcome,
			OpenPrice:     order.OpenPrice,
			AmountUSDC:    order.AmountUSDC,
			Shares:        order.Shares,
			StopLossPct:   order.StopLossPct,
			HighWatermark: order.OpenPrice,
			CurrentPrice:  order.OpenPrice,
			Status:        "open",
			OrderID:       resp.OrderID,
			TokenID:       order.TokenID,
			TickSize:      order.TickSize,
			NegRisk:       order.NegRisk,
			BoughtAt:      &now,
		}
		db.DB.Create(&position)

		logTrade(order.MarketID, "BUY", order, "ok", resp.OrderID)
		results = append(results, gin.H{"marketId": order.MarketID, "success": true, "position": position})
	}

	c.JSON(http.StatusOK, gin.H{"results": results})
}

func SellOrder(c *gin.Context) {
	var req SellRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var pos models.Position
	if err := db.DB.First(&pos, req.PositionID).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "position not found"})
		return
	}

	resp, err := polymarket.GlobalClient.PostSignedOrder(&req.SignedOrder)
	if err != nil {
		logTrade(pos.MarketID, "SELL", req, "error", err.Error())
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	if !resp.Success {
		logTrade(pos.MarketID, "SELL", req, "error", resp.ErrorMsg)
		c.JSON(http.StatusBadRequest, gin.H{"error": resp.ErrorMsg})
		return
	}

	now := time.Now()
	pnl := (pos.CurrentPrice - pos.OpenPrice) / 100 * pos.Shares
	db.DB.Model(&pos).Updates(map[string]interface{}{
		"status":    "manual",
		"closed_at": now,
		"pnl_usdc":  pnl,
	})

	logTrade(pos.MarketID, "SELL", req, "ok", resp.OrderID)
	c.JSON(http.StatusOK, gin.H{"position": pos, "orderResponse": resp})
}

func SellAll(c *gin.Context) {
	err := polymarket.GlobalClient.CancelAll()
	if err != nil {
		logTrade("", "CANCEL", nil, "error", err.Error())
	}

	var positions []models.Position
	db.DB.Where("status = ?", "open").Find(&positions)

	var results []gin.H
	for _, pos := range positions {
		now := time.Now()
		pnl := (pos.CurrentPrice - pos.OpenPrice) / 100 * pos.Shares
		db.DB.Model(&pos).Updates(map[string]interface{}{
			"status":    "manual",
			"closed_at": now,
			"pnl_usdc":  pnl,
		})
		logTrade(pos.MarketID, "SELL", nil, "ok", "sell-all")
		results = append(results, gin.H{"marketId": pos.MarketID, "pnl": pnl})
	}

	c.JSON(http.StatusOK, gin.H{"cancelled": true, "closed": results})
}

func CancelAllOrders(c *gin.Context) {
	err := polymarket.GlobalClient.CancelAll()
	if err != nil {
		logTrade("", "CANCEL", nil, "error", err.Error())
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	logTrade("", "CANCEL", nil, "ok", "all orders cancelled")
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

func logTrade(marketID, action string, detail interface{}, status, msg string) {
	detailJSON, _ := json.Marshal(map[string]interface{}{"detail": detail, "msg": msg})
	db.DB.Create(&models.TradeLog{
		MarketID: marketID,
		Action:   action,
		Detail:   string(detailJSON),
		Status:   status,
	})
}
