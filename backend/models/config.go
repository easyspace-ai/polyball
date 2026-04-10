package models

import "time"

type UserConfig struct {
	ID                  uint      `json:"id" gorm:"primaryKey;default:1"`
	DailyFundRatio      float64   `json:"daily_fund_ratio" gorm:"default:0.20"`
	StopLossPct         float64   `json:"stop_loss_pct" gorm:"default:0.10"`
	GlobalTPPct         float64   `json:"global_tp_pct" gorm:"default:0.30"`
	MaxSpreadCents      float64   `json:"max_spread_cents" gorm:"default:2.0"`
	MinDepthMultiplier  float64   `json:"min_depth_multiplier" gorm:"default:3.0"`
	RefreshIntervalSec  int       `json:"refresh_interval_sec" gorm:"default:5"`
	ZoneAMin            float64   `json:"zone_a_min" gorm:"default:70"`
	ZoneAMax            float64   `json:"zone_a_max" gorm:"default:80"`
	ZoneARatio          float64   `json:"zone_a_ratio" gorm:"default:0.20"`
	ZoneBMin            float64   `json:"zone_b_min" gorm:"default:60"`
	ZoneBMax            float64   `json:"zone_b_max" gorm:"default:70"`
	ZoneBRatio          float64   `json:"zone_b_ratio" gorm:"default:0.175"`
	ZoneCMin            float64   `json:"zone_c_min" gorm:"default:50"`
	ZoneCMax            float64   `json:"zone_c_max" gorm:"default:60"`
	ZoneCRatio          float64   `json:"zone_c_ratio" gorm:"default:0.125"`
	HeartbeatEnabled    bool      `json:"heartbeat_enabled" gorm:"default:true"`
	UpdatedAt           time.Time `json:"updated_at"`
}
