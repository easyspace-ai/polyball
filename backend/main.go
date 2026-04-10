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
	if err := godotenv.Load("../.env"); err != nil {
		log.Println("no .env file found, using environment variables")
	}

	cfg := config.Load()

	db.Init(cfg.DBPath)

	polymarket.NewClient(cfg.PolymarketAPIURL, cfg.PolymarketGammaURL)

	r := api.SetupRouter()

	log.Printf("server starting on :%s", cfg.Port)
	if err := r.Run(":" + cfg.Port); err != nil {
		log.Fatalf("server failed: %v", err)
	}
}
