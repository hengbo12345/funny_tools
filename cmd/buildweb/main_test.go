package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBuildWebBundleAndAudit(t *testing.T) {
	srcDir := filepath.Join("..", "..", "web", "src")
	outPath := filepath.Join(t.TempDir(), "passportvault.html")

	size, err := buildWebBundle(buildConfig{
		srcDir:    srcDir,
		outPath:   outPath,
		commit:    "abc1234",
		buildDate: "2026-11-26T00:00:00Z",
	})
	if err != nil {
		t.Fatalf("buildWebBundle failed: %v", err)
	}
	if size < 10000 {
		t.Fatalf("bundle suspiciously small: %d bytes", size)
	}

	raw, err := os.ReadFile(outPath)
	if err != nil {
		t.Fatalf("read bundle: %v", err)
	}
	html := string(raw)
	if !strings.Contains(html, "abc1234 (2026-11-26T00:00:00Z)") {
		t.Fatalf("expected embedded version metadata in HTML")
	}
	if strings.Contains(html, "/*__INLINE_JS__*/") || strings.Contains(html, "/*__INLINE_CSS__*/") {
		t.Fatalf("unreplaced placeholder remained in bundle")
	}
}

func TestBuildToolboxBundleAndAudit(t *testing.T) {
	srcDir := filepath.Join("..", "..", "web", "toolbox")
	outPath := filepath.Join(t.TempDir(), "toolbox.html")

	cfg := resolveToolboxConfig(srcDir, outPath, "def5678", "2026-11-26T01:00:00Z")
	size, err := buildWebBundle(cfg)
	if err != nil {
		t.Fatalf("buildWebBundle(toolbox) failed: %v", err)
	}
	if size < 20000 {
		t.Fatalf("toolbox bundle suspiciously small: %d bytes", size)
	}

	raw, err := os.ReadFile(outPath)
	if err != nil {
		t.Fatalf("read toolbox bundle: %v", err)
	}
	html := string(raw)
	if !strings.Contains(html, "def5678 (2026-11-26T01:00:00Z)") {
		t.Fatalf("expected embedded version metadata in toolbox HTML")
	}
	if strings.Contains(html, "/*__INLINE_JS__*/") || strings.Contains(html, "/*__INLINE_CSS__*/") {
		t.Fatalf("unreplaced placeholder remained in toolbox bundle")
	}
}

func TestAuditBundleRejectsForbiddenPatterns(t *testing.T) {
	validHTML := `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline';"></head><body></body></html>`
	if err := auditBundle(validHTML, "const x = 1;"); err != nil {
		t.Fatalf("expected valid bundle to pass audit, got: %v", err)
	}

	if err := auditBundle(validHTML, "el.innerHTML = 'x';"); err == nil {
		t.Fatal("expected audit to reject innerHTML")
	}
	if err := auditBundle(validHTML, "localStorage.setItem('a','b');"); err == nil {
		t.Fatal("expected audit to reject localStorage")
	}
	if err := auditBundle(validHTML+"https://evil.example/a.js", "const x = 1;"); err == nil {
		t.Fatal("expected audit to reject external URL")
	}
}
