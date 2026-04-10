package monitor

import "polymarket-trader/models"

func CheckGlobalTP(positions []models.Position, cfg *models.UserConfig) bool {
	totalCost := 0.0
	totalValue := 0.0

	for _, p := range positions {
		if p.Status != "open" {
			continue
		}
		totalCost += p.AmountUSDC
		totalValue += p.Shares * p.CurrentPrice / 100
	}

	if totalCost == 0 {
		return false
	}

	return (totalValue-totalCost)/totalCost >= cfg.GlobalTPPct
}
