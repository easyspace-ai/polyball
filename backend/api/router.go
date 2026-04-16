package api

import (
	"polymarket-trader/ws"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
)

func SetupRouter() *gin.Engine {
	r := gin.Default()

	r.Use(cors.New(cors.Config{
		AllowOrigins: []string{
			"http://localhost:5173", "http://127.0.0.1:5173",
			"http://localhost:5174", "http://127.0.0.1:5174",
		},
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization"},
		AllowCredentials: true,
	}))

	api := r.Group("/api")
	{
		wallet := api.Group("/wallet")
		{
			wallet.POST("/credentials", SetCredentials)
			wallet.GET("/balance", GetBalance)
			wallet.GET("/status", GetWalletStatus)
			wallet.POST("/clob/derive-api-key", ClobDeriveAPIKey)
			wallet.POST("/clob/create-api-key", ClobCreateAPIKey)
		}

		config := api.Group("/config")
		{
			config.GET("", GetConfig)
			config.PUT("", UpdateConfig)
		}

		markets := api.Group("/markets")
		{
			markets.GET("/tomorrow", GetTomorrowMarkets)
			markets.GET("/all", GetAllMarkets)
			markets.GET("/:id/book", GetOrderBook)
		}

		orders := api.Group("/orders")
		{
			orders.POST("/buy", BuyOrder)
			orders.POST("/buy-batch", BuyBatchOrders)
			orders.POST("/sell", SellOrder)
			orders.POST("/sell-all", SellAll)
			orders.DELETE("/cancel-all", CancelAllOrders)
		}

		positions := api.Group("/positions")
		{
			positions.GET("", GetPositions)
			positions.GET("/summary", GetPositionsSummary)
		}

		monitor := api.Group("/monitor")
		{
			monitor.POST("/start", StartMonitor)
			monitor.POST("/stop", StopMonitor)
			monitor.GET("/status", GetMonitorStatus)
		}
	}

	r.GET("/ws", func(c *gin.Context) {
		ws.GlobalHub.HandleWS(c.Writer, c.Request)
	})

	return r
}
