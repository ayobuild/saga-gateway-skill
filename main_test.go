package main

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"
)

func TestSaveDataURL(t *testing.T) {
	want := []byte("png-bytes")
	dir := t.TempDir()
	path := filepath.Join(dir, "qr.png")

	got, err := saveDataURL("data:image/png;base64,"+base64.StdEncoding.EncodeToString(want), path)
	if err != nil {
		t.Fatal(err)
	}
	if got != path {
		t.Fatalf("path = %q, want %q", got, path)
	}
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(b) != string(want) {
		t.Fatalf("content = %q, want %q", b, want)
	}

	if _, err := saveDataURL("bukan-data-url", ""); err == nil {
		t.Fatal("expected error for non data URL")
	}
}
