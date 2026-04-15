package config

import (
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	PolymarketAPIURL   string
	PolymarketGammaURL string
	HTTPProxyURL       string
	// PolymarketUseHTTPProxy: when false, requests to CLOB/Gamma hosts ignore HTTP_PROXY_URL (direct). Helps when the proxy gets 403 from Cloudflare.
	PolymarketUseHTTPProxy bool
	HTTPClientTimeout      time.Duration
	DBPath                 string
	Port                   string
	AllowedSports          []string
	// GammaTagID 可选，如 100381（运动类）；设置后 events/markets 请求会带 tag_id，提高命中率
	GammaTagID string
}

var Global *Config

func Load() *Config {
	proxy := strings.TrimSpace(os.Getenv("HTTP_PROXY_URL"))
	if proxy == "" || proxy == "off" || proxy == "none" || proxy == "disable" {
		proxy = ""
	}

	Global = &Config{
		PolymarketAPIURL:       getEnv("POLYMARKET_API_URL", "https://clob.polymarket.com"),
		PolymarketGammaURL:     getEnv("POLYMARKET_GAMMA_URL", "https://gamma-api.polymarket.com"),
		HTTPProxyURL:           proxy,
		PolymarketUseHTTPProxy: parseBoolDefault(os.Getenv("POLYMARKET_USE_HTTP_PROXY"), true),
		HTTPClientTimeout:      durationSecondsEnv("HTTP_CLIENT_TIMEOUT_SEC", 90),
		DBPath:                 getEnv("DB_PATH", "./data/trader.db"),
		Port:                   getEnv("PORT", "6666"),
		AllowedSports:          strings.Split(getEnv("ALLOWED_SPORTS", "basketball_nba,basketball_ncaa"), ","),
		GammaTagID:             strings.TrimSpace(os.Getenv("GAMMA_TAG_ID")),
	}
	return Global
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func durationSecondsEnv(key string, defaultSec int) time.Duration {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return time.Duration(defaultSec) * time.Second
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < 15 {
		return time.Duration(defaultSec) * time.Second
	}
	return time.Duration(n) * time.Second
}

func parseBoolDefault(v string, defaultVal bool) bool {
	v = strings.ToLower(strings.TrimSpace(v))
	if v == "" {
		return defaultVal
	}
	switch v {
	case "0", "false", "no", "off", "disable":
		return false
	case "1", "true", "yes", "on":
		return true
	default:
		return defaultVal
	}
}
