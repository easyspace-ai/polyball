package main

import (
	"log"

	"polymarket-trader/api"
	"polymarket-trader/config"
	"polymarket-trader/db"
	"polymarket-trader/polymarket"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")

	cfg := config.Load()

	db.Init(cfg.DBPath)

	polymarket.NewClient(cfg.PolymarketAPIURL, cfg.PolymarketGammaURL, cfg.HTTPProxyURL, cfg.PolymarketUseHTTPProxy, cfg.HTTPClientTimeout)

	log.Printf("Polymarket HTTP 超时: %s (可调 HTTP_CLIENT_TIMEOUT_SEC)", cfg.HTTPClientTimeout)
	if cfg.HTTPProxyURL == "" {
		log.Printf("Polymarket 出站: 未设置 HTTP_PROXY_URL，走系统环境变量或直连")
	} else if cfg.PolymarketUseHTTPProxy {
		log.Printf("Polymarket 出站: CLOB + Gamma 经 HTTP_PROXY_URL=%s", cfg.HTTPProxyURL)
	} else {
		log.Printf("Polymarket 出站: CLOB + Gamma 直连（不走 HTTP_PROXY_URL）；仅其它域名会走代理 — 当前几乎等同全程直连")
	}

	r := api.SetupRouter()

	log.Printf("server starting on :%s", cfg.Port)
	if err := r.Run(":" + cfg.Port); err != nil {
		log.Fatalf("server failed: %v", err)
	}
}
