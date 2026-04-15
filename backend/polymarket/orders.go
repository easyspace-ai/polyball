package polymarket

import (
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
)

type SignedOrder struct {
	Order     json.RawMessage `json:"order"`
	Signature string          `json:"signature"`
	OrderType string          `json:"orderType"`
	Owner     string          `json:"owner"`
}

type PostOrderResponse struct {
	Success      bool     `json:"success"`
	ErrorMsg     string   `json:"errorMsg"`
	OrderID      string   `json:"orderID"`
	TakingAmount string   `json:"takingAmount"`
	MakingAmount string   `json:"makingAmount"`
	Status       string   `json:"status"`
	TransHashes  []string `json:"transactionsHashes"`
	TradeIDs     []string `json:"tradeIDs"`
}

type HeartbeatResponse struct {
	HeartbeatID string `json:"heartbeat_id"`
}

func (c *Client) PostSignedOrder(signedOrder *SignedOrder) (*PostOrderResponse, error) {
	data, err := c.DoAuthenticated("POST", "/order", signedOrder)
	if err != nil {
		return nil, fmt.Errorf("post order: %w", err)
	}
	var resp PostOrderResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, fmt.Errorf("unmarshal order response: %w", err)
	}
	return &resp, nil
}

func (c *Client) PostSignedOrders(orders []SignedOrder) ([]PostOrderResponse, error) {
	data, err := c.DoAuthenticated("POST", "/orders", orders)
	if err != nil {
		return nil, fmt.Errorf("post batch orders: %w", err)
	}
	var resp []PostOrderResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, fmt.Errorf("unmarshal batch response: %w", err)
	}
	return resp, nil
}

func (c *Client) CancelAll() error {
	_, err := c.DoAuthenticated("DELETE", "/cancel-all", nil)
	return err
}

func (c *Client) PostHeartbeat(heartbeatID string) (*HeartbeatResponse, error) {
	body := map[string]string{}
	if heartbeatID != "" {
		body["heartbeat_id"] = heartbeatID
	}
	data, err := c.DoAuthenticated("POST", "/heartbeat", body)
	if err != nil {
		return nil, fmt.Errorf("heartbeat: %w", err)
	}
	var resp HeartbeatResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, fmt.Errorf("unmarshal heartbeat: %w", err)
	}
	return &resp, nil
}

func (c *Client) GetBalanceAllowance(assetType string, tokenID string) (map[string]interface{}, error) {
	q := url.Values{}
	q.Set("asset_type", assetType)
	if strings.TrimSpace(tokenID) != "" {
		q.Set("token_id", strings.TrimSpace(tokenID))
	}
	path := "/balance-allowance?" + q.Encode()
	data, err := c.DoAuthenticated("GET", path, nil)
	if err != nil {
		return nil, err
	}
	var result map[string]interface{}
	if err := json.Unmarshal(data, &result); err != nil {
		return nil, err
	}
	return result, nil
}
