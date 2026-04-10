package models

import "time"

type Market struct {
	ID           string    `json:"id" gorm:"primaryKey"`
	Name         string    `json:"name"`
	StartTime    time.Time `json:"start_time"`
	OpenPrice    float64   `json:"open_price"`
	CurrentPrice float64   `json:"current_price"`
	Spread       float64   `json:"spread"`
	DepthYes     float64   `json:"depth_yes"`
	DepthNo      float64   `json:"depth_no"`
	Zone         string    `json:"zone"`
	TokenIDYes   string    `json:"token_id_yes"`
	TokenIDNo    string    `json:"token_id_no"`
	TickSize     string    `json:"tick_size" gorm:"default:'0.01'"`
	NegRisk      bool      `json:"neg_risk" gorm:"default:false"`
	Slug         string    `json:"slug"`
	FetchedAt    time.Time `json:"fetched_at"`
}
