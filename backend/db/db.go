package db

import (
	"log"
	"os"
	"path/filepath"

	"polymarket-trader/models"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

var DB *gorm.DB

func Init(dbPath string) {
	dir := filepath.Dir(dbPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		log.Fatalf("failed to create db directory: %v", err)
	}

	var err error
	DB, err = gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Warn),
	})
	if err != nil {
		log.Fatalf("failed to open database: %v", err)
	}

	DB.Exec("PRAGMA journal_mode=WAL")
	DB.Exec("PRAGMA busy_timeout=5000")

	if err := DB.AutoMigrate(
		&models.UserConfig{},
		&models.Account{},
		&models.Market{},
		&models.Position{},
		&models.TradeLog{},
	); err != nil {
		log.Fatalf("failed to migrate database: %v", err)
	}

	seedDefaultConfig()
}

func seedDefaultConfig() {
	var count int64
	DB.Model(&models.UserConfig{}).Count(&count)
	if count == 0 {
		DB.Create(&models.UserConfig{ID: 1})
	}
}
