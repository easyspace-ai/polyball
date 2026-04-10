package models

import "time"

type TradeLog struct {
	ID        uint      `json:"id" gorm:"primaryKey;autoIncrement"`
	MarketID  string    `json:"market_id"`
	Action    string    `json:"action"`
	Detail    string    `json:"detail"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
}
