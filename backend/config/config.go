package config

import (
	"os"
	"strings"
)

type Config struct {
	PolymarketAPIURL  string
	PolymarketGammaURL string
	DBPath            string
	Port              string
	AllowedSports     []string
}

var Global *Config

func Load() *Config {
	Global = &Config{
		PolymarketAPIURL:   getEnv("POLYMARKET_API_URL", "https://clob.polymarket.com"),
		PolymarketGammaURL: getEnv("POLYMARKET_GAMMA_URL", "https://gamma-api.polymarket.com"),
		DBPath:             getEnv("DB_PATH", "./data/trader.db"),
		Port:               getEnv("PORT", "6666"),
		AllowedSports:      strings.Split(getEnv("ALLOWED_SPORTS", "basketball_nba,basketball_ncaa"), ","),
	}
	return Global
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
