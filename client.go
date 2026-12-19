package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

type Client struct {
	baseURL string
	apiKey  string
	http    *http.Client
}

const sagaGatewayURL = "https://api.saga-gateway.id"

func NewClientFromEnv() (*Client, error) {
	key := strings.TrimSpace(os.Getenv("SAGA_GATEWAY_API_KEY"))
	return &Client{
		baseURL: sagaGatewayURL,
		apiKey:  key,
		http:    &http.Client{Timeout: 30 * time.Second},
	}, nil
}

func (c *Client) requireAPIKey() error {
	if c.apiKey == "" {
		return fmt.Errorf("SAGA_GATEWAY_API_KEY wajib (pakai tool get_api_key dengan nomor WA + password, lalu set env)")
	}
	return nil
}

func (c *Client) doJSON(ctx context.Context, method, path string, query url.Values, body any) (map[string]any, error) {
	u := c.baseURL + path
	if len(query) > 0 {
		u += "?" + query.Encode()
	}

	var r io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		r = bytes.NewReader(b)
	}

	req, err := http.NewRequestWithContext(ctx, method, u, r)
	if err != nil {
		return nil, err
	}
	if c.apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+c.apiKey)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()

	raw, _ := io.ReadAll(io.LimitReader(res.Body, 2<<20))
	out := map[string]any{}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &out); err != nil {
			// return raw text when not json
			out["raw"] = string(raw)
		}
	}
	out["_http_status"] = res.StatusCode
	if res.StatusCode >= 400 {
		msg := ""
		if m, ok := out["message"]; ok {
			msg = fmt.Sprint(m)
		} else if m, ok := out["raw"]; ok {
			msg = fmt.Sprint(m)
		}
		return out, fmt.Errorf("saga-gateway %d: %s", res.StatusCode, msg)
	}
	return out, nil
}

func (c *Client) Send(ctx context.Context, payload map[string]any) (map[string]any, error) {
	if err := c.requireAPIKey(); err != nil {
		return nil, err
	}
	return c.doJSON(ctx, http.MethodPost, "/whatsapp/send", nil, payload)
}

func (c *Client) Statistic(ctx context.Context) (map[string]any, error) {
	if err := c.requireAPIKey(); err != nil {
		return nil, err
	}
	return c.doJSON(ctx, http.MethodGet, "/whatsapp/statistic", nil, nil)
}

func (c *Client) MessageLogs(ctx context.Context, q, direction string, limit int) (map[string]any, error) {
	if err := c.requireAPIKey(); err != nil {
		return nil, err
	}
	v := url.Values{}
	if q != "" {
		v.Set("q", q)
	}
	if direction != "" {
		v.Set("direction", direction)
	}
	if limit > 0 {
		v.Set("limit", fmt.Sprint(limit))
	}
	v.Set("order_by", "desc")
	return c.doJSON(ctx, http.MethodGet, "/message-logs", v, nil)
}

func (c *Client) Login(ctx context.Context, phoneNumber, password string) (map[string]any, error) {
	return c.doJSON(ctx, http.MethodPost, "/auth/login", nil, map[string]any{
		"phone_number": phoneNumber,
		"password":     password,
	})
}

func (c *Client) ScanWhatsApp(ctx context.Context, mode string) (map[string]any, error) {
	if err := c.requireAPIKey(); err != nil {
		return nil, err
	}
	return c.doJSON(ctx, http.MethodPost, "/whatsapp/scan", nil, map[string]any{"mode": mode})
}

func (c *Client) CheckRegisteredWA(ctx context.Context, phone string) (map[string]any, error) {
	if err := c.requireAPIKey(); err != nil {
		return nil, err
	}
	v := url.Values{}
	v.Set("to", phone)
	res, err := c.doJSON(ctx, http.MethodGet, "/contacts/check-registered-whatsapp", v, nil)
	if err != nil && res != nil {
		// backend may return non-2xx for "not registered"; keep response readable
		if msg, _ := res["message"].(string); msg != "" {
			return res, nil
		}
	}
	return res, err
}
