// Package obsidian provides a Go client for the Obsidian Local REST API plugin.
package obsidian

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/security"
)

// Client represents a connection to the Obsidian Local REST API.
type Client struct {
	baseURL    string
	apiKey     string
	httpClient *http.Client
}

var clientCache sync.Map

func clientCacheKey(baseURL, apiKey string) string {
	return fmt.Sprintf("%s|%x", baseURL, sha256.Sum256([]byte(apiKey)))
}

func normalizeObsidianHost(host string) (string, error) {
	host = strings.TrimSpace(host)
	if host == "" {
		host = "127.0.0.1"
	}
	if strings.Contains(host, "://") {
		return "", fmt.Errorf("Obsidian host must be a hostname or IP address, not a URL")
	}
	if strings.ContainsAny(host, "/?#") {
		return "", fmt.Errorf("Obsidian host must not contain path, query, or fragment data")
	}
	if strings.HasPrefix(host, "[") || strings.HasSuffix(host, "]") {
		if !strings.HasPrefix(host, "[") || !strings.HasSuffix(host, "]") {
			return "", fmt.Errorf("invalid bracketed Obsidian host")
		}
		host = strings.TrimSuffix(strings.TrimPrefix(host, "["), "]")
	}
	if strings.Contains(host, ":") && net.ParseIP(host) == nil {
		return "", fmt.Errorf("Obsidian host must not include a port; use the port setting instead")
	}
	if ip := net.ParseIP(host); ip != nil && obsidianBlockedHostIP(ip) {
		return "", fmt.Errorf("Obsidian host %s is blocked (SSRF protection)", ip)
	}
	return host, nil
}

func obsidianBlockedHostIP(ip net.IP) bool {
	if ipv4 := ip.To4(); ipv4 != nil {
		ip = ipv4
	}
	return ip.IsUnspecified() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast()
}

// NewClient creates a new Obsidian client from configuration.
func NewClient(cfg config.ObsidianConfig, vault *security.Vault) (*Client, error) {
	if !cfg.Enabled {
		return nil, fmt.Errorf("Obsidian integration is disabled")
	}

	scheme := "http"
	if cfg.UseHTTPS {
		scheme = "https"
	}

	port := cfg.Port
	if port == 0 {
		port = 27124
	}

	host, err := normalizeObsidianHost(cfg.Host)
	if err != nil {
		return nil, err
	}

	baseURL := fmt.Sprintf("%s://%s", scheme, net.JoinHostPort(host, strconv.Itoa(port)))

	apiKey := cfg.APIKey
	if apiKey == "" && vault != nil {
		key, err := vault.ReadSecret("obsidian_api_key")
		if err == nil && key != "" {
			apiKey = key
		}
	}

	if apiKey == "" {
		return nil, fmt.Errorf("Obsidian API key is required (set in vault as 'obsidian_api_key')")
	}

	security.RegisterSensitive(apiKey)
	cacheKey := fmt.Sprintf("%s|%t|%d|%d", clientCacheKey(baseURL, apiKey), cfg.InsecureSSL, cfg.ConnectTimeout, cfg.RequestTimeout)
	if client, ok := clientCache.Load(cacheKey); ok {
		return client.(*Client), nil
	}

	tlsConfig := &tls.Config{
		InsecureSkipVerify: cfg.InsecureSSL,
	}

	connectTimeout := cfg.ConnectTimeout
	if connectTimeout == 0 {
		connectTimeout = 10
	}

	requestTimeout := cfg.RequestTimeout
	if requestTimeout == 0 {
		requestTimeout = 30
	}

	dialer := &net.Dialer{
		Timeout:   time.Duration(connectTimeout) * time.Second,
		KeepAlive: 30 * time.Second,
	}

	client := &Client{
		baseURL: baseURL,
		apiKey:  apiKey,
		httpClient: &http.Client{
			Timeout:       time.Duration(requestTimeout) * time.Second,
			CheckRedirect: security.SameOriginRedirect,
			Transport: &http.Transport{
				TLSClientConfig:       tlsConfig,
				DialContext:           dialer.DialContext,
				TLSHandshakeTimeout:   10 * time.Second,
				ResponseHeaderTimeout: 30 * time.Second,
			},
		},
	}
	clientCache.Store(cacheKey, client)
	return client, nil
}

// request performs an HTTP request to the Obsidian Local REST API.
func (c *Client) request(ctx context.Context, method, endpoint string, body io.Reader, headers map[string]string) (*http.Response, error) {
	fullURL := c.baseURL + endpoint

	req, err := http.NewRequestWithContext(ctx, method, fullURL, body)
	if err != nil {
		return nil, fmt.Errorf("create request: %w", err)
	}

	req.Header.Set("Authorization", "Bearer "+c.apiKey)
	if method != http.MethodGet && method != http.MethodDelete {
		req.Header.Set("Content-Type", "text/markdown")
	}
	req.Header.Set("Accept", "application/vnd.olrapi.note+json")

	for k, v := range headers {
		req.Header.Set(k, v)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("execute request: %w", err)
	}

	return resp, nil
}

// getJSON performs a GET request with JSON accept header and decodes the response.
func (c *Client) getJSON(ctx context.Context, endpoint string, result interface{}) error {
	resp, err := c.request(ctx, http.MethodGet, endpoint, nil, map[string]string{
		"Accept": "application/json",
	})
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return fmt.Errorf("read response body: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("API error %d: %s", resp.StatusCode, string(body))
	}

	if result != nil && len(body) > 0 {
		if err := json.Unmarshal(body, result); err != nil {
			return fmt.Errorf("decode response: %w", err)
		}
	}

	return nil
}

// postJSON performs a POST request with JSON body and decodes the response.
func (c *Client) postJSON(ctx context.Context, endpoint string, reqBody, result interface{}) error {
	var bodyReader io.Reader
	if reqBody != nil {
		jsonBody, err := json.Marshal(reqBody)
		if err != nil {
			return fmt.Errorf("marshal request body: %w", err)
		}
		bodyReader = bytes.NewReader(jsonBody)
	}

	resp, err := c.request(ctx, http.MethodPost, endpoint, bodyReader, map[string]string{
		"Content-Type": "application/json",
		"Accept":       "application/json",
	})
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return fmt.Errorf("read response body: %w", err)
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("API error %d: %s", resp.StatusCode, string(body))
	}

	if result != nil && len(body) > 0 {
		if err := json.Unmarshal(body, result); err != nil {
			return fmt.Errorf("decode response: %w", err)
		}
	}

	return nil
}

// ErrUnexpectedStatus identifies a response other than the plugin's public status.
var ErrUnexpectedStatus = errors.New("unexpected Obsidian REST API status response")

// Ping checks if the Obsidian Local REST API is reachable (unauthenticated).
func (c *Client) Ping(ctx context.Context) (*ServerStatus, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/", nil)
	if err != nil {
		return nil, fmt.Errorf("create ping request: %w", err)
	}
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("ping Obsidian: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, ErrUnexpectedStatus
	}
	const limit = 1 << 20
	body, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, fmt.Errorf("read ping response: %w", err)
	}

	var status ServerStatus
	if len(body) > limit || json.Unmarshal(body, &status) != nil ||
		!strings.EqualFold(status.Status, "OK") ||
		!strings.EqualFold(status.Service, "Obsidian Local REST API") ||
		status.Versions["self"] == "" || status.Versions["obsidian"] == "" {
		return nil, ErrUnexpectedStatus
	}
	status.Online = true
	return &status, nil
}

// Close releases client resources.
func (c *Client) Close() error {
	return nil
}

// encodePath URL-encodes a vault path for use in API endpoints.
func encodePath(path string) string {
	return url.PathEscape(path)
}

// itoa converts an integer to string.
func itoa(i int) string {
	return strconv.Itoa(i)
}
