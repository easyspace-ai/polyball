package polymarket

import (
	"encoding/json"
	"fmt"
	"log"
	"net/url"
	"strings"
	"time"

	"polymarket-trader/models"
)

type GammaEvent struct {
	ID        string        `json:"id"`
	Title     string        `json:"title"`
	Slug      string        `json:"slug"`
	StartDate string        `json:"startDate"`
	EndDate   string        `json:"endDate"`
	Active    bool          `json:"active"`
	Closed    bool          `json:"closed"`
	Tags      []GammaTag    `json:"tags"`
	Markets   []GammaMarket `json:"markets"`
}

type GammaTag struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Slug  string `json:"slug"`
}

type GammaMarket struct {
	ID               string  `json:"id"`
	Question         string  `json:"question"`
	Slug             string  `json:"slug"`
	OutcomeYes       string  `json:"clobTokenIds"`
	Active           bool    `json:"active"`
	Closed           bool    `json:"closed"`
	OutcomePrices    string  `json:"outcomePrices"`
	BestBid          float64 `json:"bestBid"`
	BestAsk          float64 `json:"bestAsk"`
	Spread           float64 `json:"spread"`
	Volume           float64 `json:"volume"`
	Liquidity        float64 `json:"liquidity"`
	StartDate        string  `json:"startDate"`
	GameStartTime    string  `json:"gameStartTime"`
	NegRisk          bool    `json:"neg_risk"`
	MinimumTickSize  string  `json:"minimum_tick_size"`
}

type OrderBookResponse struct {
	Market   string          `json:"market"`
	AssetID  string          `json:"asset_id"`
	Bids     []OrderBookEntry `json:"bids"`
	Asks     []OrderBookEntry `json:"asks"`
}

type OrderBookEntry struct {
	Price string `json:"price"`
	Size  string `json:"size"`
}

func (c *Client) FetchTomorrowBasketball(allowedSports []string) ([]models.Market, error) {
	tomorrow := time.Now().Add(24 * time.Hour)
	startOfDay := time.Date(tomorrow.Year(), tomorrow.Month(), tomorrow.Day(), 0, 0, 0, 0, time.UTC)
	endOfDay := startOfDay.Add(24 * time.Hour)

	params := url.Values{}
	params.Set("active", "true")
	params.Set("closed", "false")
	params.Set("limit", "100")
	params.Set("order", "start_date")

	fullURL := fmt.Sprintf("%s/events?%s", c.gammaURL, params.Encode())
	data, err := c.DoPublic("GET", fullURL)
	if err != nil {
		return nil, fmt.Errorf("fetch events: %w", err)
	}

	var events []GammaEvent
	if err := json.Unmarshal(data, &events); err != nil {
		return nil, fmt.Errorf("unmarshal events: %w", err)
	}

	var markets []models.Market
	for _, event := range events {
		if !isBasketball(event, allowedSports) {
			continue
		}

		for _, gm := range event.Markets {
			startTime, _ := parseTime(gm.GameStartTime, gm.StartDate, event.StartDate)
			if startTime.Before(startOfDay) || startTime.After(endOfDay) {
				continue
			}

			tokenIDs := parseTokenIDs(gm.OutcomeYes)
			prices := parseOutcomePrices(gm.OutcomePrices)

			var yesPrice float64
			if len(prices) > 0 {
				yesPrice = prices[0]
			}
			yesPriceCents := yesPrice * 100

			zone := classifyZone(yesPriceCents)
			if zone == "" {
				continue
			}

			var tokenYes, tokenNo string
			if len(tokenIDs) > 0 {
				tokenYes = tokenIDs[0]
			}
			if len(tokenIDs) > 1 {
				tokenNo = tokenIDs[1]
			}

			tickSize := gm.MinimumTickSize
			if tickSize == "" {
				tickSize = "0.01"
			}

			m := models.Market{
				ID:           gm.ID,
				Name:         gm.Question,
				StartTime:    startTime,
				OpenPrice:    yesPriceCents,
				CurrentPrice: yesPriceCents,
				Spread:       gm.Spread * 100,
				DepthYes:     gm.Liquidity,
				DepthNo:      gm.Liquidity,
				Zone:         zone,
				TokenIDYes:   tokenYes,
				TokenIDNo:    tokenNo,
				TickSize:     tickSize,
				NegRisk:      gm.NegRisk,
				Slug:         gm.Slug,
				FetchedAt:    time.Now(),
			}
			markets = append(markets, m)
		}
	}

	return markets, nil
}

func (c *Client) FetchOrderBook(tokenID string) (*OrderBookResponse, error) {
	fullURL := fmt.Sprintf("%s/book?token_id=%s", c.clobURL, tokenID)
	data, err := c.DoPublic("GET", fullURL)
	if err != nil {
		return nil, fmt.Errorf("fetch orderbook: %w", err)
	}
	var book OrderBookResponse
	if err := json.Unmarshal(data, &book); err != nil {
		return nil, fmt.Errorf("unmarshal orderbook: %w", err)
	}
	return &book, nil
}

func isBasketball(event GammaEvent, allowed []string) bool {
	for _, tag := range event.Tags {
		slug := strings.ToLower(tag.Slug)
		for _, sport := range allowed {
			if strings.Contains(slug, strings.ToLower(sport)) || strings.Contains(strings.ToLower(tag.Label), "basketball") || strings.Contains(strings.ToLower(tag.Label), "nba") || strings.Contains(strings.ToLower(tag.Label), "ncaa") {
				return true
			}
		}
	}
	title := strings.ToLower(event.Title)
	return strings.Contains(title, "nba") || strings.Contains(title, "ncaa") || strings.Contains(title, "basketball")
}

func classifyZone(priceCents float64) string {
	if priceCents >= 70 && priceCents < 80 {
		return "A"
	}
	if priceCents >= 60 && priceCents < 70 {
		return "B"
	}
	if priceCents >= 50 && priceCents < 60 {
		return "C"
	}
	return ""
}

func parseTime(times ...string) (time.Time, error) {
	for _, t := range times {
		if t == "" {
			continue
		}
		for _, layout := range []string{
			time.RFC3339,
			"2006-01-02T15:04:05Z",
			"2006-01-02T15:04:05.000Z",
			"2006-01-02",
		} {
			parsed, err := time.Parse(layout, t)
			if err == nil {
				return parsed, nil
			}
		}
	}
	return time.Time{}, fmt.Errorf("no parseable time found")
}

func parseTokenIDs(raw string) []string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	if strings.HasPrefix(raw, "[") {
		var ids []string
		if err := json.Unmarshal([]byte(raw), &ids); err != nil {
			log.Printf("parse tokenIDs: %v", err)
			return nil
		}
		return ids
	}
	return strings.Split(raw, ",")
}

func parseOutcomePrices(raw string) []float64 {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	if strings.HasPrefix(raw, "[") {
		var strs []string
		if err := json.Unmarshal([]byte(raw), &strs); err != nil {
			log.Printf("parse outcomePrices: %v", err)
			return nil
		}
		var prices []float64
		for _, s := range strs {
			var f float64
			fmt.Sscanf(s, "%f", &f)
			prices = append(prices, f)
		}
		return prices
	}
	return nil
}
