package polymarket

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"
)

type L2Credentials struct {
	APIKey     string `json:"apiKey"`
	Secret     string `json:"secret"`
	Passphrase string `json:"passphrase"`
	Address    string `json:"address"`
}

type Client struct {
	httpClient *http.Client
	clobURL    string
	gammaURL   string
	mu         sync.RWMutex
	creds      *L2Credentials
}

var GlobalClient *Client

func NewClient(clobURL, gammaURL string) *Client {
	GlobalClient = &Client{
		httpClient: &http.Client{Timeout: 30 * time.Second},
		clobURL:    clobURL,
		gammaURL:   gammaURL,
	}
	return GlobalClient
}

func (c *Client) SetCredentials(creds *L2Credentials) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.creds = creds
}

func (c *Client) GetCredentials() *L2Credentials {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.creds
}

func (c *Client) HasCredentials() bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.creds != nil
}

func (c *Client) buildHMACSignature(secret, timestamp, method, path string, body []byte) (string, error) {
	message := timestamp + method + path
	if len(body) > 0 {
		message += string(body)
	}
	secretBytes, err := base64.StdEncoding.DecodeString(secret)
	if err != nil {
		return "", fmt.Errorf("decode secret: %w", err)
	}
	mac := hmac.New(sha256.New, secretBytes)
	mac.Write([]byte(message))
	return base64.StdEncoding.EncodeToString(mac.Sum(nil)), nil
}

func (c *Client) authenticatedRequest(method, path string, body []byte) (*http.Request, error) {
	creds := c.GetCredentials()
	if creds == nil {
		return nil, fmt.Errorf("no L2 credentials set")
	}

	fullURL := c.clobURL + path

	var reqBody io.Reader
	if body != nil {
		reqBody = bytes.NewReader(body)
	}
	req, err := http.NewRequest(method, fullURL, reqBody)
	if err != nil {
		return nil, err
	}

	ts := strconv.FormatInt(time.Now().Unix(), 10)
	sig, err := c.buildHMACSignature(creds.Secret, ts, method, path, body)
	if err != nil {
		return nil, err
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("POLY_ADDRESS", creds.Address)
	req.Header.Set("POLY_SIGNATURE", sig)
	req.Header.Set("POLY_TIMESTAMP", ts)
	req.Header.Set("POLY_API_KEY", creds.APIKey)
	req.Header.Set("POLY_PASSPHRASE", creds.Passphrase)

	return req, nil
}

func (c *Client) DoAuthenticated(method, path string, body interface{}) ([]byte, error) {
	var bodyBytes []byte
	if body != nil {
		var err error
		bodyBytes, err = json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("marshal body: %w", err)
		}
	}
	return c.doWithRetry(func() (*http.Response, error) {
		req, err := c.authenticatedRequest(method, path, bodyBytes)
		if err != nil {
			return nil, err
		}
		return c.httpClient.Do(req)
	})
}

func (c *Client) DoPublic(method, fullURL string) ([]byte, error) {
	return c.doWithRetry(func() (*http.Response, error) {
		req, err := http.NewRequest(method, fullURL, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		return c.httpClient.Do(req)
	})
}

func (c *Client) doWithRetry(fn func() (*http.Response, error)) ([]byte, error) {
	maxRetries := 5
	for attempt := 0; attempt <= maxRetries; attempt++ {
		resp, err := fn()
		if err != nil {
			if attempt == maxRetries {
				return nil, fmt.Errorf("request failed after %d retries: %w", maxRetries, err)
			}
			backoff := time.Duration(math.Pow(2, float64(attempt))) * time.Second
			log.Printf("request error (attempt %d/%d), retrying in %v: %v", attempt+1, maxRetries, backoff, err)
			time.Sleep(backoff)
			continue
		}
		defer resp.Body.Close()

		data, err := io.ReadAll(resp.Body)
		if err != nil {
			return nil, fmt.Errorf("read response: %w", err)
		}

		if resp.StatusCode == 429 {
			if attempt == maxRetries {
				return nil, fmt.Errorf("rate limited after %d retries", maxRetries)
			}
			backoff := time.Duration(math.Pow(2, float64(attempt))) * time.Second
			log.Printf("rate limited (attempt %d/%d), retrying in %v", attempt+1, maxRetries, backoff)
			time.Sleep(backoff)
			continue
		}

		if resp.StatusCode >= 400 {
			return nil, fmt.Errorf("API error %d: %s", resp.StatusCode, string(data))
		}

		return data, nil
	}
	return nil, fmt.Errorf("exhausted retries")
}
