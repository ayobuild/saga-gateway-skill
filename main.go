package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/mark3labs/mcp-go/mcp"
	"github.com/mark3labs/mcp-go/server"
)

func main() {
	log.SetOutput(os.Stderr)

	client, err := NewClientFromEnv()
	if err != nil {
		log.Fatal(err)
	}

	s := server.NewMCPServer("saga-gateway-skill", "0.1.0")

	sendTool := mcp.NewTool("send_whatsapp",
		mcp.WithDescription("Kirim pesan WhatsApp via Saga Gateway. Respons 200 = masuk antrean (bukan pasti terkirim). Untuk blast: gunakan isBroadcast=true + senderNumbers."),
		mcp.WithString("type", mcp.Description("text|media|vcard"), mcp.DefaultString("text")),
		mcp.WithString("to", mcp.Description("Nomor tujuan (08xx/628xx/+62) atau JID grup. Kosongkan bila isBroadcast=true.")),
		mcp.WithString("text", mcp.Description("Isi pesan (type=text). Mendukung {name} dan metadata key.")),
		mcp.WithString("url", mcp.Description("URL media (type=media).")),
		mcp.WithString("mediaType", mcp.Description("image|video|document|audio (type=media).")),
		mcp.WithString("caption", mcp.Description("Caption media (type=media), wajib walau string kosong.")),
		mcp.WithString("contactName", mcp.Description("Nama kontak (type=vcard).")),
		mcp.WithString("contactPhone", mcp.Description("Nomor kontak (type=vcard).")),
		mcp.WithBoolean("isBroadcast", mcp.Description("true untuk blast banyak nomor.")),
		mcp.WithArray("senderNumbers", mcp.Description("Daftar nomor tujuan untuk blast (1-250)."), mcp.WithStringItems()),
		mcp.WithObject("metadata", mcp.Description("Key-value untuk placeholder {key} di text/caption.")),
	)
	s.AddTool(sendTool, func(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		payload := map[string]any{}
		putStr := func(key string) {
			if v := req.GetString(key, ""); v != "" {
				payload[key] = v
			}
		}
		putStr("type")
		putStr("to")
		putStr("text")
		putStr("url")
		putStr("mediaType")
		// caption boleh kosong tapi perlu dikirim jika user set? handle explicit
		args := req.GetArguments()
		if _, ok := args["caption"]; ok {
			payload["caption"] = req.GetString("caption", "")
		}
		putStr("contactName")
		putStr("contactPhone")
		if v, ok := args["isBroadcast"]; ok {
			if b, ok := v.(bool); ok {
				payload["isBroadcast"] = b
			}
		}
		if v, ok := args["senderNumbers"]; ok {
			payload["senderNumbers"] = v
		}
		if v, ok := args["metadata"]; ok {
			payload["metadata"] = v
		}

		res, err := client.Send(ctx, payload)
		return toolResult("send_whatsapp", payload, res, err)
	})

	statTool := mcp.NewTool("get_session_statistic",
		mcp.WithDescription("Cek status device/session saga-gateway (status_device open/close/connecting, dll)."),
	)
	s.AddTool(statTool, func(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		res, err := client.Statistic(ctx)
		return toolResult("get_session_statistic", nil, res, err)
	})

	logsTool := mcp.NewTool("get_message_logs",
		mcp.WithDescription("Ambil message logs untuk verifikasi hasil kirim."),
		mcp.WithString("q", mcp.Description("Filter nomor/keyword.")),
		mcp.WithString("direction", mcp.Description("incoming|outgoing")),
		mcp.WithNumber("limit", mcp.Description("Jumlah data (default 10).")),
	)
	s.AddTool(logsTool, func(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		q := req.GetString("q", "")
		direction := req.GetString("direction", "")
		limit := req.GetInt("limit", 10)
		res, err := client.MessageLogs(ctx, q, direction, limit)
		return toolResult("get_message_logs", map[string]any{"q": q, "direction": direction, "limit": limit}, res, err)
	})

	scanTool := mcp.NewTool("scan_whatsapp",
		mcp.WithDescription("Tautkan nomor WhatsApp ke gateway (QR atau pairing code). Untuk mode qr, gambar QR (data URL) otomatis disimpan sebagai PNG dan field code diganti path file. Setelah scan/pairing, cek status dengan get_session_statistic."),
		mcp.WithString("mode", mcp.Description("qr|pairing"), mcp.Required()),
		mcp.WithString("save_path", mcp.Description("Path file PNG untuk QR (mode=qr). Default: <temp>/saga-gateway-qr.png")),
	)
	s.AddTool(scanTool, func(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		mode := req.GetString("mode", "")
		savePath := req.GetString("save_path", "")
		res, err := client.ScanWhatsApp(ctx, mode)
		out := map[string]any{"mode": mode}
		if err == nil && res != nil {
			if code, ok := res["code"].(string); ok && strings.HasPrefix(code, "data:image") {
				p, perr := saveDataURL(code, savePath)
				if perr != nil {
					out["qr_save_error"] = perr.Error()
				} else {
					out["qr_saved_to"] = p
					res["code"] = "saved:" + p
				}
			}
		}
		return toolResult("scan_whatsapp", out, res, err)
	})

	checkTool := mcp.NewTool("check_whatsapp_number",
		mcp.WithDescription("Cek apakah nomor terdaftar di WhatsApp (preflight sebelum kirim)."),
		mcp.WithString("phone_number", mcp.Description("Nomor yang dicek (08xx/628xx/+62)."), mcp.Required()),
	)
	s.AddTool(checkTool, func(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		phone := req.GetString("phone_number", "")
		res, err := client.CheckRegisteredWA(ctx, phone)
		return toolResult("check_whatsapp_number", map[string]any{"phone_number": phone}, res, err)
	})

	apiKeyTool := mcp.NewTool("get_api_key",
		mcp.WithDescription("Ambil API key Saga Gateway pakai nomor WA + password (untuk setup env SAGA_GATEWAY_API_KEY). Password tidak disimpan."),
		mcp.WithString("phone_number", mcp.Description("Nomor WhatsApp akun Saga Gateway (08xx/628xx/+62)."), mcp.Required()),
		mcp.WithString("password", mcp.Description("Password akun Saga Gateway."), mcp.Required()),
	)
	s.AddTool(apiKeyTool, func(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		phone := req.GetString("phone_number", "")
		password := req.GetString("password", "")
		res, err := client.Login(ctx, phone, password)
		return toolResult("get_api_key", map[string]any{"phone_number": phone, "password": "***"}, res, err)
	})

	if err := server.ServeStdio(s); err != nil {
		log.Fatal(err)
	}
}

func saveDataURL(dataURL, path string) (string, error) {
	i := strings.Index(dataURL, "base64,")
	if i == -1 {
		return "", fmt.Errorf("bukan data URL base64")
	}
	raw, err := base64.StdEncoding.DecodeString(dataURL[i+len("base64,"):])
	if err != nil {
		return "", err
	}
	if path == "" {
		path = filepath.Join(os.TempDir(), "saga-gateway-qr.png")
	}
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		return "", err
	}
	return path, nil
}

func toolResult(name string, req any, res map[string]any, err error) (*mcp.CallToolResult, error) {
	out := map[string]any{"tool": name}
	if req != nil {
		out["request"] = req
	}
	if res != nil {
		out["response"] = res
	}
	if err != nil {
		out["error"] = err.Error()
		b, _ := json.MarshalIndent(out, "", "  ")
		return mcp.NewToolResultError(string(b)), nil
	}
	b, _ := json.MarshalIndent(out, "", "  ")
	return mcp.NewToolResultText(string(b)), nil
}
