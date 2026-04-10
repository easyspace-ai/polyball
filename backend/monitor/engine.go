package monitor

import (
	"fmt"
	"log"
	"sync"
	"time"

	"polymarket-trader/db"
	"polymarket-trader/models"
	"polymarket-trader/polymarket"
	"polymarket-trader/ws"
)

type Engine struct {
	mu          sync.Mutex
	running     bool
	stopChan    chan struct{}
	heartbeatID string
}

var GlobalEngine = &Engine{}

func (e *Engine) Start() {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.running {
		return
	}

	e.running = true
	e.stopChan = make(chan struct{})
	go e.loop()
	go e.heartbeatLoop()
	log.Println("monitor engine started")
}

func (e *Engine) Stop() {
	e.mu.Lock()
	defer e.mu.Unlock()

	if !e.running {
		return
	}

	close(e.stopChan)
	e.running = false
	log.Println("monitor engine stopped")
}

func (e *Engine) IsRunning() bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.running
}

func (e *Engine) loop() {
	for {
		var cfg models.UserConfig
		db.DB.First(&cfg, 1)

		interval := time.Duration(cfg.RefreshIntervalSec) * time.Second
		if interval < time.Second {
			interval = 5 * time.Second
		}

		select {
		case <-e.stopChan:
			return
		case <-time.After(interval):
			e.tick(&cfg)
		}
	}
}

func (e *Engine) tick(cfg *models.UserConfig) {
	var positions []models.Position
	db.DB.Where("status = ?", "open").Find(&positions)

	if len(positions) == 0 {
		return
	}

	for i := range positions {
		pos := &positions[i]

		price, err := fetchCurrentPrice(pos.TokenID)
		if err != nil {
			log.Printf("failed to fetch price for %s: %v", pos.MarketID, err)
			continue
		}

		pos.CurrentPrice = price
		db.DB.Model(pos).Update("current_price", price)

		ws.GlobalHub.Broadcast(ws.Event{
			Type: "price_update",
			Data: map[string]interface{}{
				"market_id":     pos.MarketID,
				"current_price": price,
				"pnl":           (price - pos.OpenPrice) / 100 * pos.Shares,
			},
		})

		if CheckTrailingStop(pos, price, cfg) {
			executeStopLoss(pos)
		}
	}

	db.DB.Where("status = ?", "open").Find(&positions)
	if CheckGlobalTP(positions, cfg) {
		executeGlobalTP(positions)
	}
}

func (e *Engine) heartbeatLoop() {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-e.stopChan:
			return
		case <-ticker.C:
			if !polymarket.GlobalClient.HasCredentials() {
				continue
			}
			resp, err := polymarket.GlobalClient.PostHeartbeat(e.heartbeatID)
			if err != nil {
				log.Printf("heartbeat error: %v", err)
				continue
			}
			e.heartbeatID = resp.HeartbeatID
		}
	}
}

func executeStopLoss(pos *models.Position) {
	now := time.Now()
	pnl := (pos.CurrentPrice - pos.OpenPrice) / 100 * pos.Shares

	db.DB.Model(pos).Updates(map[string]interface{}{
		"status":    "stopped",
		"closed_at": now,
		"pnl_usdc":  pnl,
	})

	ws.GlobalHub.Broadcast(ws.Event{
		Type: "stop_loss_triggered",
		Data: map[string]interface{}{
			"market_id":   pos.MarketID,
			"market_name": pos.MarketName,
			"price":       pos.CurrentPrice,
			"pnl":         pnl,
		},
	})

	log.Printf("STOP LOSS triggered for %s at price %.2f (PnL: %.2f)", pos.MarketName, pos.CurrentPrice, pnl)

	db.DB.Create(&models.TradeLog{
		MarketID: pos.MarketID,
		Action:   "STOP_LOSS",
		Detail:   `{"price":` + formatFloat(pos.CurrentPrice) + `,"pnl":` + formatFloat(pnl) + `}`,
		Status:   "ok",
	})
}

func executeGlobalTP(positions []models.Position) {
	log.Println("GLOBAL TAKE PROFIT triggered - closing all positions")

	_ = polymarket.GlobalClient.CancelAll()

	for _, pos := range positions {
		if pos.Status != "open" {
			continue
		}
		now := time.Now()
		pnl := (pos.CurrentPrice - pos.OpenPrice) / 100 * pos.Shares
		db.DB.Model(&pos).Updates(map[string]interface{}{
			"status":    "closed",
			"closed_at": now,
			"pnl_usdc":  pnl,
		})

		db.DB.Create(&models.TradeLog{
			MarketID: pos.MarketID,
			Action:   "GLOBAL_TP",
			Detail:   `{"price":` + formatFloat(pos.CurrentPrice) + `,"pnl":` + formatFloat(pnl) + `}`,
			Status:   "ok",
		})
	}

	ws.GlobalHub.Broadcast(ws.Event{
		Type: "global_tp_triggered",
		Data: map[string]interface{}{"message": "global take profit executed"},
	})

	GlobalEngine.Stop()
}

func fetchCurrentPrice(tokenID string) (float64, error) {
	if tokenID == "" {
		return 0, nil
	}
	book, err := polymarket.GlobalClient.FetchOrderBook(tokenID)
	if err != nil {
		return 0, err
	}
	if len(book.Bids) > 0 {
		var price float64
		_, _ = parseFloatSafe(book.Bids[0].Price, &price)
		return price * 100, nil
	}
	return 0, nil
}

func parseFloatSafe(s string, out *float64) (int, error) {
	n, err := parseFloat(s)
	if err != nil {
		return 0, err
	}
	*out = n
	return 1, nil
}

func parseFloat(s string) (float64, error) {
	var f float64
	_, err := fmt.Sscanf(s, "%f", &f)
	return f, err
}

func formatFloat(f float64) string {
	return fmt.Sprintf("%.4f", f)
}
