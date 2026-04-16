package polymarket

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"polymarket-trader/models"
)

// flexFloat accepts JSON numbers or quoted numeric strings (Gamma API mixes both).
type flexFloat float64

func (f *flexFloat) UnmarshalJSON(b []byte) error {
	b = bytes.TrimSpace(b)
	if len(b) == 0 || string(b) == "null" {
		*f = 0
		return nil
	}
	if b[0] == '"' {
		var s string
		if err := json.Unmarshal(b, &s); err != nil {
			return err
		}
		s = strings.TrimSpace(s)
		if s == "" {
			*f = 0
			return nil
		}
		v, err := strconv.ParseFloat(s, 64)
		if err != nil {
			*f = 0
			return nil
		}
		*f = flexFloat(v)
		return nil
	}
	var v float64
	if err := json.Unmarshal(b, &v); err != nil {
		return err
	}
	*f = flexFloat(v)
	return nil
}

// flexBool accepts JSON bool, number, or string (Gamma 偶发混用).
type flexBool bool

func (b *flexBool) UnmarshalJSON(data []byte) error {
	data = bytes.TrimSpace(data)
	if len(data) == 0 || string(data) == "null" {
		*b = false
		return nil
	}
	if data[0] == '"' {
		var s string
		if err := json.Unmarshal(data, &s); err != nil {
			*b = false
			return nil
		}
		*b = flexBool(strings.EqualFold(s, "true") || s == "1")
		return nil
	}
	var v bool
	if err := json.Unmarshal(data, &v); err == nil {
		*b = flexBool(v)
		return nil
	}
	var n float64
	if err := json.Unmarshal(data, &n); err == nil {
		*b = flexBool(n != 0)
		return nil
	}
	*b = false
	return nil
}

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
	ID              string    `json:"id"`
	Question        string    `json:"question"`
	Slug            string    `json:"slug"`
	OutcomeYes      string    `json:"clobTokenIds"`
	Active          flexBool  `json:"active"`
	Closed          flexBool  `json:"closed"`
	OutcomePrices   string    `json:"outcomePrices"`
	BestBid         flexFloat `json:"bestBid"`
	BestAsk         flexFloat `json:"bestAsk"`
	Spread          flexFloat `json:"spread"`
	Volume          flexFloat `json:"volume"`
	Liquidity       flexFloat `json:"liquidity"`
	StartDate       string    `json:"startDate"`
	GameStartTime   string    `json:"gameStartTime"`
	NegRisk         flexBool  `json:"neg_risk"`
	NegRiskCamel    flexBool  `json:"negRisk"`
	MinimumTickSize string    `json:"minimum_tick_size"`
}

type OrderBookResponse struct {
	Market  string           `json:"market"`
	AssetID string           `json:"asset_id"`
	Bids    []OrderBookEntry `json:"bids"`
	Asks    []OrderBookEntry `json:"asks"`
}

type OrderBookEntry struct {
	Price string `json:"price"`
	Size  string `json:"size"`
}

// decodeGammaEvents accepts a top-level JSON array or a wrapped object (data/events).
func decodeGammaEvents(data []byte) ([]GammaEvent, error) {
	data = bytes.TrimSpace(data)
	if len(data) == 0 {
		return nil, fmt.Errorf("unmarshal events: empty response")
	}
	if data[0] == '[' {
		var events []GammaEvent
		if err := json.Unmarshal(data, &events); err != nil {
			return nil, fmt.Errorf("unmarshal events: %w", err)
		}
		return events, nil
	}
	var wrap struct {
		Events []GammaEvent `json:"events"`
		Data   []GammaEvent `json:"data"`
	}
	if err := json.Unmarshal(data, &wrap); err != nil {
		return nil, fmt.Errorf("unmarshal events: %w", err)
	}
	if len(wrap.Events) > 0 {
		return wrap.Events, nil
	}
	if len(wrap.Data) > 0 {
		return wrap.Data, nil
	}
	return []GammaEvent{}, nil
}

func decodeGammaMarkets(data []byte) ([]GammaMarket, error) {
	data = bytes.TrimSpace(data)
	if len(data) == 0 {
		return nil, fmt.Errorf("unmarshal markets: empty response")
	}
	if data[0] == '[' {
		var ms []GammaMarket
		if err := json.Unmarshal(data, &ms); err != nil {
			return nil, fmt.Errorf("unmarshal markets: %w", err)
		}
		return ms, nil
	}
	var wrap struct {
		Markets []GammaMarket `json:"markets"`
		Data    []GammaMarket `json:"data"`
	}
	if err := json.Unmarshal(data, &wrap); err != nil {
		return nil, fmt.Errorf("unmarshal markets: %w", err)
	}
	if len(wrap.Markets) > 0 {
		return wrap.Markets, nil
	}
	if wrap.Data != nil {
		return wrap.Data, nil
	}
	return []GammaMarket{}, nil
}

const (
	upcomingPageSize   = 100
	upcomingMaxPages   = 25
	upcomingHorizonDay = 60 // 未来未开赛窗口（天）
)

// FetchUpcomingBasketball 分页拉取 Gamma events，保留开赛时间晚于「现在」的篮球相关市场（尚未开赛），
// 不再限制「仅明天」。价格在 A/B/C 区间外也会列出（zone 为空字符串）。结果按开赛时间升序。
// gammaTagID 非空时附带 tag_id（见 GAMMA_TAG_ID）。并合并 GET /markets 结果作补充。
func (c *Client) FetchUpcomingBasketball(allowedSports []string, gammaTagID string) ([]models.Market, error) {
	now := time.Now()
	horizon := now.Add(upcomingHorizonDay * 24 * time.Hour)
	seen := make(map[string]struct{})
	out := make([]models.Market, 0, 256)

	for page := 0; page < upcomingMaxPages; page++ {
		params := url.Values{}
		params.Set("active", "true")
		params.Set("closed", "false")
		params.Set("limit", strconv.Itoa(upcomingPageSize))
		params.Set("offset", strconv.Itoa(page*upcomingPageSize))
		if gammaTagID != "" {
			params.Set("tag_id", gammaTagID)
		}

		fullURL := fmt.Sprintf("%s/events?%s", c.gammaURL, params.Encode())
		data, err := c.DoPublic("GET", fullURL)
		if err != nil {
			return nil, fmt.Errorf("fetch events (offset=%d): %w", page*upcomingPageSize, err)
		}

		events, err := decodeGammaEvents(data)
		if err != nil {
			return nil, err
		}
		if len(events) == 0 {
			break
		}

		for _, event := range events {
			if !isBasketball(event, allowedSports) {
				continue
			}
			for _, gm := range event.Markets {
				if bool(gm.Closed) {
					continue
				}
				if _, dup := seen[gm.ID]; dup {
					continue
				}
				startTime, perr := parseEventMarketStart(gm.GameStartTime, gm.StartDate, event.StartDate)
				if perr != nil || startTime.IsZero() {
					continue
				}
				if !startTime.After(now) {
					continue
				}
				if !startTime.Before(horizon) {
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

				seen[gm.ID] = struct{}{}
				out = append(out, models.Market{
					ID:           gm.ID,
					Name:         gm.Question,
					StartTime:    startTime,
					OpenPrice:    yesPriceCents,
					CurrentPrice: yesPriceCents,
					Spread:       float64(gm.Spread) * 100,
					DepthYes:     float64(gm.Liquidity),
					DepthNo:      float64(gm.Liquidity),
					Zone:         zone,
					TokenIDYes:   tokenYes,
					TokenIDNo:    tokenNo,
					TickSize:     tickSize,
					NegRisk:      bool(gm.NegRisk || gm.NegRiskCamel),
					Slug:         gm.Slug,
					FetchedAt:    time.Now(),
				})
			}
		}

		if len(events) < upcomingPageSize {
			break
		}
	}

	if err := c.mergeGammaMarketsList(allowedSports, gammaTagID, seen, &out, now, horizon); err != nil {
		log.Printf("gamma /markets merge: %v", err)
	}

	sort.Slice(out, func(i, j int) bool {
		return out[i].StartTime.Before(out[j].StartTime)
	})

	return out, nil
}

func (c *Client) mergeGammaMarketsList(allowedSports []string, gammaTagID string, seen map[string]struct{}, out *[]models.Market, now, horizon time.Time) error {
	for page := 0; page < upcomingMaxPages; page++ {
		params := url.Values{}
		params.Set("active", "true")
		params.Set("closed", "false")
		params.Set("limit", strconv.Itoa(upcomingPageSize))
		params.Set("offset", strconv.Itoa(page*upcomingPageSize))
		if gammaTagID != "" {
			params.Set("tag_id", gammaTagID)
		}
		fullURL := fmt.Sprintf("%s/markets?%s", c.gammaURL, params.Encode())
		data, err := c.DoPublic("GET", fullURL)
		if err != nil {
			return err
		}
		list, err := decodeGammaMarkets(data)
		if err != nil {
			return err
		}
		if len(list) == 0 {
			break
		}
		for _, gm := range list {
			if bool(gm.Closed) {
				continue
			}
			if !isBasketballMarketText(gm.Question, gm.Slug, allowedSports) {
				continue
			}
			if _, dup := seen[gm.ID]; dup {
				continue
			}
			startTime, perr := parseEventMarketStart(gm.GameStartTime, gm.StartDate, "")
			if perr != nil || startTime.IsZero() {
				continue
			}
			if !startTime.After(now) || !startTime.Before(horizon) {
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
			seen[gm.ID] = struct{}{}
			*out = append(*out, models.Market{
				ID:           gm.ID,
				Name:         gm.Question,
				StartTime:    startTime,
				OpenPrice:    yesPriceCents,
				CurrentPrice: yesPriceCents,
				Spread:       float64(gm.Spread) * 100,
				DepthYes:     float64(gm.Liquidity),
				DepthNo:      float64(gm.Liquidity),
				Zone:         zone,
				TokenIDYes:   tokenYes,
				TokenIDNo:    tokenNo,
				TickSize:     tickSize,
				NegRisk:      bool(gm.NegRisk || gm.NegRiskCamel),
				Slug:         gm.Slug,
				FetchedAt:    time.Now(),
			})
		}
		if len(list) < upcomingPageSize {
			break
		}
	}
	return nil
}

func isBasketballMarketText(question, slug string, allowed []string) bool {
	q := strings.ToLower(strings.TrimSpace(question) + " " + strings.TrimSpace(slug))
	if strings.Contains(q, "nba") || strings.Contains(q, "ncaa") || strings.Contains(q, "basketball") || strings.Contains(q, "wnba") {
		return true
	}
	for _, sport := range allowed {
		sp := strings.ToLower(strings.TrimSpace(sport))
		if sp != "" && strings.Contains(q, sp) {
			return true
		}
	}
	return false
}

// parseEventMarketStart 先解析完整时间；若只有日期则按 UTC 当日 23:59:59 处理，避免「仅日期」被当成 0 点已过而过滤掉。
func parseEventMarketStart(gameStart, marketStart, eventStart string) (time.Time, error) {
	order := []string{strings.TrimSpace(gameStart), strings.TrimSpace(marketStart), strings.TrimSpace(eventStart)}
	for _, t := range order {
		if t == "" {
			continue
		}
		for _, layout := range []string{
			time.RFC3339,
			"2006-01-02T15:04:05Z",
			"2006-01-02T15:04:05.000Z",
			"2006-01-02T15:04:05.000000Z",
		} {
			if parsed, err := time.Parse(layout, t); err == nil {
				return parsed, nil
			}
		}
	}
	for _, t := range order {
		if t == "" {
			continue
		}
		if len(t) == 10 && t[4] == '-' && t[7] == '-' {
			if d, err := time.Parse("2006-01-02", t); err == nil {
				return time.Date(d.Year(), d.Month(), d.Day(), 23, 59, 59, 0, time.UTC), nil
			}
		}
	}
	return time.Time{}, fmt.Errorf("no parseable time found")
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

// FetchAllBasketball 拉取所有篮球赛事（测试用，不过滤时间、价格、开赛状态）
func (c *Client) FetchAllBasketball(allowedSports []string, gammaTagID string) ([]models.Market, error) {
	seen := make(map[string]struct{})
	out := make([]models.Market, 0, 256)

	for page := 0; page < upcomingMaxPages; page++ {
		params := url.Values{}
		params.Set("active", "true")
		params.Set("closed", "false")
		params.Set("limit", strconv.Itoa(upcomingPageSize))
		params.Set("offset", strconv.Itoa(page*upcomingPageSize))
		if gammaTagID != "" {
			params.Set("tag_id", gammaTagID)
		}

		fullURL := fmt.Sprintf("%s/events?%s", c.gammaURL, params.Encode())
		data, err := c.DoPublic("GET", fullURL)
		if err != nil {
			return nil, fmt.Errorf("fetch events (offset=%d): %w", page*upcomingPageSize, err)
		}

		events, err := decodeGammaEvents(data)
		if err != nil {
			return nil, err
		}
		if len(events) == 0 {
			break
		}

		for _, event := range events {
			if !isBasketball(event, allowedSports) {
				continue
			}
			for _, gm := range event.Markets {
				if bool(gm.Closed) {
					continue
				}
				if _, dup := seen[gm.ID]; dup {
					continue
				}

				tokenIDs := parseTokenIDs(gm.OutcomeYes)
				prices := parseOutcomePrices(gm.OutcomePrices)
				var yesPrice float64
				if len(prices) > 0 {
					yesPrice = prices[0]
				}
				yesPriceCents := yesPrice * 100
				// 不过滤价格区间，保留所有价格
				zone := classifyZone(yesPriceCents)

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

				seen[gm.ID] = struct{}{}
				out = append(out, models.Market{
					ID:           gm.ID,
					Name:         gm.Question,
					// 不过滤时间，保留所有赛事
					StartTime:    time.Now(), // 用于占位，不过滤则不关心具体时间
					OpenPrice:    yesPriceCents,
					CurrentPrice: yesPriceCents,
					Spread:       float64(gm.Spread) * 100,
					DepthYes:     float64(gm.Liquidity),
					DepthNo:      float64(gm.Liquidity),
					Zone:         zone,
					TokenIDYes:   tokenYes,
					TokenIDNo:    tokenNo,
					TickSize:     tickSize,
					NegRisk:      bool(gm.NegRisk || gm.NegRiskCamel),
					Slug:         gm.Slug,
					FetchedAt:    time.Now(),
				})
			}
		}

		if len(events) < upcomingPageSize {
			break
		}
	}

	return out, nil
}
