package models

import "time"

type Position struct {
	ID            uint       `json:"id" gorm:"primaryKey;autoIncrement"`
	MarketID      string     `json:"market_id" gorm:"uniqueIndex;not null"`
	MarketName    string     `json:"market_name" gorm:"not null"`
	Outcome       string     `json:"outcome" gorm:"not null"`
	OpenPrice     float64    `json:"open_price" gorm:"not null"`
	AmountUSDC    float64    `json:"amount_usdc" gorm:"not null"`
	Shares        float64    `json:"shares" gorm:"not null"`
	StopLossPct   float64    `json:"stop_loss_pct" gorm:"not null"`
	HighWatermark float64    `json:"high_watermark" gorm:"not null"`
	CurrentPrice  float64    `json:"current_price"`
	Status        string     `json:"status" gorm:"default:'open'"`
	OrderID       string     `json:"order_id"`
	TokenID       string     `json:"token_id"`
	TickSize      string     `json:"tick_size" gorm:"default:'0.01'"`
	NegRisk       bool       `json:"neg_risk" gorm:"default:false"`
	BoughtAt      *time.Time `json:"bought_at"`
	ClosedAt      *time.Time `json:"closed_at"`
	PnlUSDC       float64    `json:"pnl_usdc" gorm:"default:0"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}
