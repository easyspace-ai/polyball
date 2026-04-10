package api

import (
	"net/http"

	"polymarket-trader/db"
	"polymarket-trader/models"
	"polymarket-trader/monitor"

	"github.com/gin-gonic/gin"
)

func GetPositions(c *gin.Context) {
	var positions []models.Position
	db.DB.Order("created_at desc").Find(&positions)
	c.JSON(http.StatusOK, positions)
}

func GetPositionsSummary(c *gin.Context) {
	var positions []models.Position
	db.DB.Where("status = ?", "open").Find(&positions)

	var cfg models.UserConfig
	db.DB.First(&cfg, 1)

	totalCost := 0.0
	totalValue := 0.0
	for _, p := range positions {
		totalCost += p.AmountUSDC
		totalValue += p.Shares * p.CurrentPrice / 100
	}

	pnl := totalValue - totalCost
	pnlPct := 0.0
	if totalCost > 0 {
		pnlPct = pnl / totalCost
	}

	var stoppedCount int64
	db.DB.Model(&models.Position{}).Where("status = ?", "stopped").Count(&stoppedCount)

	tpProgress := 0.0
	if cfg.GlobalTPPct > 0 && totalCost > 0 {
		tpProgress = pnlPct / cfg.GlobalTPPct
	}

	c.JSON(http.StatusOK, gin.H{
		"total_cost":       totalCost,
		"total_value":      totalValue,
		"pnl_usdc":         pnl,
		"pnl_pct":          pnlPct,
		"open_count":       len(positions),
		"stopped_count":    stoppedCount,
		"global_tp_target": cfg.GlobalTPPct,
		"tp_progress":      tpProgress,
	})
}

func StartMonitor(c *gin.Context) {
	monitor.GlobalEngine.Start()
	c.JSON(http.StatusOK, gin.H{"status": "running"})
}

func StopMonitor(c *gin.Context) {
	monitor.GlobalEngine.Stop()
	c.JSON(http.StatusOK, gin.H{"status": "stopped"})
}

func GetMonitorStatus(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"running": monitor.GlobalEngine.IsRunning()})
}
