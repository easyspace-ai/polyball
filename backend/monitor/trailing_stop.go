package monitor

import (
	"polymarket-trader/db"
	"polymarket-trader/models"
)

func CheckTrailingStop(pos *models.Position, currentPrice float64, cfg *models.UserConfig) bool {
	if currentPrice > pos.HighWatermark {
		pos.HighWatermark = currentPrice
		db.DB.Model(pos).Update("high_watermark", currentPrice)
	}

	stopPrice := pos.HighWatermark * (1 - pos.StopLossPct)
	return currentPrice <= stopPrice
}
