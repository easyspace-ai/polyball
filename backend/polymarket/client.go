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
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

// 与浏览器访问 polymarket.com 接近，降低部分 CDN 对「脚本客户端」的 403。
func setPolymarketBrowserHeaders(req *http.Request) {
	req.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Accept-Language", "en-US,en;q=0.9")
	req.Header.Set("Origin", "https://polymarket.com")
	req.Header.Set("Referer", "https://polymarket.com/")
}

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

func hostnameFromAPIBase(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" {
		return ""
	}
	return u.Hostname()
}

func isPolymarketAPIHost(host, clobHost, gammaHost string) bool {
	h := strings.ToLower(host)
	if clobHost != "" && h == strings.ToLower(clobHost) {
		return true
	}
	if gammaHost != "" && h == strings.ToLower(gammaHost) {
		return true
	}
	return strings.HasSuffix(h, ".polymarket.com")
}

func newHTTPClient(proxyURL string, useHTTPProxyForPolymarket bool, clobHost, gammaHost string, requestTimeout time.Duration) *http.Client {
	var fixed *url.URL
	if proxyURL != "" {
		u, err := url.Parse(proxyURL)
		if err != nil {
			log.Printf("invalid HTTP_PROXY_URL %q, using environment proxy only: %v", proxyURL, err)
		} else {
			fixed = u
		}
	}

	tlsRoundTrip := requestTimeout / 2
	if tlsRoundTrip < 15*time.Second {
		tlsRoundTrip = 15 * time.Second
	}
	if tlsRoundTrip > 120*time.Second {
		tlsRoundTrip = 120 * time.Second
	}
	dialTimeout := requestTimeout / 3
	if dialTimeout < 10*time.Second {
		dialTimeout = 10 * time.Second
	}

	transport := &http.Transport{
		Proxy: func(req *http.Request) (*url.URL, error) {
			h := req.URL.Hostname()
			if fixed != nil && !useHTTPProxyForPolymarket && isPolymarketAPIHost(h, clobHost, gammaHost) {
				return nil, nil
			}
			if fixed != nil {
				return fixed, nil
			}
			return http.ProxyFromEnvironment(req)
		},
		DialContext: (&net.Dialer{
			Timeout:   dialTimeout,
			KeepAlive: 30 * time.Second,
		}).DialContext,
		TLSHandshakeTimeout:   tlsRoundTrip,
		ResponseHeaderTimeout: tlsRoundTrip,
		ExpectContinueTimeout: 1 * time.Second,
		MaxIdleConns:          100,
		IdleConnTimeout:       90 * time.Second,
	}

	return &http.Client{
		Timeout:   requestTimeout,
		Transport: transport,
	}
}

func NewClient(clobURL, gammaURL, proxyURL string, useHTTPProxyForPolymarket bool, requestTimeout time.Duration) *Client {
	GlobalClient = &Client{
		httpClient: newHTTPClient(proxyURL, useHTTPProxyForPolymarket, hostnameFromAPIBase(clobURL), hostnameFromAPIBase(gammaURL), requestTimeout),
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
	setPolymarketBrowserHeaders(req)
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
		setPolymarketBrowserHeaders(req)
		return c.httpClient.Do(req)
	})
}

// ClobAuthL1 forwards wallet-signed L1 headers to the CLOB API (used by the frontend via this backend so traffic uses the configured HTTP proxy).
func (c *Client) ClobAuthL1(method, path string, body []byte, address, signature, timestamp, nonce string) ([]byte, int, error) {
	fullURL := c.clobURL + path
	var bodyReader io.Reader
	if len(body) > 0 {
		bodyReader = bytes.NewReader(body)
	}
	req, err := http.NewRequest(method, fullURL, bodyReader)
	if err != nil {
		return nil, 0, err
	}
	if len(body) > 0 {
		req.Header.Set("Content-Type", "application/json")
	}
	setPolymarketBrowserHeaders(req)
	req.Header.Set("POLY_ADDRESS", address)
	req.Header.Set("POLY_SIGNATURE", signature)
	req.Header.Set("POLY_TIMESTAMP", timestamp)
	req.Header.Set("POLY_NONCE", nonce)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, resp.StatusCode, err
	}
	return data, resp.StatusCode, nil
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
