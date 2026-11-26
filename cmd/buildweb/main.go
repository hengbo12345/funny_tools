package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var vaultModuleOrder = []string{
	"i18n.js",
	"crypto.js",
	"vault.js",
	"fileio.js",
	"security.js",
	"app.js",
}

var toolboxModuleOrder = []string{
	filepath.Join("vendor", "qrcode.js"),
	filepath.Join("lib", "algorithms.js"),
	filepath.Join("lib", "dom.js"),
	filepath.Join("tools", "encode_tools.js"),
	filepath.Join("tools", "text_tools.js"),
	filepath.Join("tools", "crypto_tools.js"),
	filepath.Join("tools", "convert_tools.js"),
	"app.js",
}

var (
	importBlockRe = regexp.MustCompile(`(?ms)^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*\n?`)
	importSideRe  = regexp.MustCompile(`(?m)^import\s+['"][^'"]+['"];?\s*\n?`)
	exportDeclRe  = regexp.MustCompile(`(?m)^export\s+(default\s+)?`)
	urlRe         = regexp.MustCompile(`https?://[^\s"'<>` + "`" + `)]+`)
)

var forbiddenJSPatterns = []string{
	"innerHTML",
	"outerHTML",
	"insertAdjacentHTML",
	"document.write",
	"localStorage",
	"sessionStorage",
	"indexedDB",
	"document.cookie",
	"fetch(",
	"XMLHttpRequest",
	"WebSocket",
	"eval(",
	"new Function",
	"</script>",
}

type buildConfig struct {
	srcDir      string
	outPath     string
	commit      string
	buildDate   string
	moduleOrder []string
}

func main() {
	var target string
	var srcDir string
	var outPath string
	var commit string
	var buildDate string

	flag.StringVar(&target, "target", "all", "build target: all, vault, or toolbox")
	flag.StringVar(&srcDir, "src", "", "source directory override (single target only)")
	flag.StringVar(&outPath, "out", "", "output HTML path override (single target only)")
	flag.StringVar(&commit, "commit", "", "commit ID embedded in the bundle")
	flag.StringVar(&buildDate, "build-date", "", "build timestamp embedded in the bundle")
	flag.Parse()

	explicitTarget := false
	flag.Visit(func(f *flag.Flag) {
		if f.Name == "target" {
			explicitTarget = true
		}
	})

	if !explicitTarget && (srcDir != "" || outPath != "") {
		target = "vault"
	}

	var jobs []buildConfig
	switch target {
	case "vault":
		jobs = []buildConfig{resolveVaultConfig(srcDir, outPath, commit, buildDate)}
	case "toolbox":
		jobs = []buildConfig{resolveToolboxConfig(srcDir, outPath, commit, buildDate)}
	case "all":
		if srcDir != "" || outPath != "" {
			fmt.Fprintln(os.Stderr, "Error: -src and -out require -target vault or -target toolbox")
			os.Exit(1)
		}
		jobs = []buildConfig{
			resolveVaultConfig("", "", commit, buildDate),
			resolveToolboxConfig("", "", commit, buildDate),
		}
	default:
		fmt.Fprintf(os.Stderr, "Error: unknown target %q (expected all, vault, or toolbox)\n", target)
		os.Exit(1)
	}

	for _, cfg := range jobs {
		size, err := buildWebBundle(cfg)
		if err != nil {
			fmt.Fprintln(os.Stderr, "Error:", err)
			os.Exit(1)
		}
		fmt.Printf("Built %s (%d bytes) — static security audit PASSED\n", cfg.outPath, size)
	}
}

func resolveVaultConfig(srcDir, outPath, commit, buildDate string) buildConfig {
	if srcDir == "" {
		srcDir = filepath.Join("web", "src")
	}
	if outPath == "" {
		outPath = filepath.Join("dist", "passportvault.html")
	}
	return buildConfig{
		srcDir:      srcDir,
		outPath:     outPath,
		commit:      commit,
		buildDate:   buildDate,
		moduleOrder: vaultModuleOrder,
	}
}

func resolveToolboxConfig(srcDir, outPath, commit, buildDate string) buildConfig {
	if srcDir == "" {
		srcDir = filepath.Join("web", "toolbox")
	}
	if outPath == "" {
		outPath = filepath.Join("dist", "toolbox.html")
	}
	return buildConfig{
		srcDir:      srcDir,
		outPath:     outPath,
		commit:      commit,
		buildDate:   buildDate,
		moduleOrder: toolboxModuleOrder,
	}
}

func buildWebBundle(cfg buildConfig) (int, error) {
	modules := cfg.moduleOrder
	if len(modules) == 0 {
		modules = vaultModuleOrder
	}

	indexPath := filepath.Join(cfg.srcDir, "index.html")
	cssPath := filepath.Join(cfg.srcDir, "styles.css")

	indexBytes, err := os.ReadFile(indexPath)
	if err != nil {
		return 0, fmt.Errorf("read index.html: %w", err)
	}
	cssBytes, err := os.ReadFile(cssPath)
	if err != nil {
		return 0, fmt.Errorf("read styles.css: %w", err)
	}

	var jsBuf strings.Builder
	jsBuf.WriteString("(() => {\n'use strict';\n")
	for _, mod := range modules {
		modPath := filepath.Join(cfg.srcDir, mod)
		raw, err := os.ReadFile(modPath)
		if err != nil {
			return 0, fmt.Errorf("read %s: %w", mod, err)
		}
		stripped := stripModuleSyntax(string(raw))
		jsBuf.WriteString("\n// === ")
		jsBuf.WriteString(filepath.ToSlash(mod))
		jsBuf.WriteString(" ===\n")
		jsBuf.WriteString(stripped)
		if !strings.HasSuffix(stripped, "\n") {
			jsBuf.WriteByte('\n')
		}
	}
	jsBuf.WriteString("\n})();\n")
	bundledJS := jsBuf.String()

	commit := strings.TrimSpace(cfg.commit)
	if commit == "" {
		commit = detectGitCommit()
	}
	buildDate := strings.TrimSpace(cfg.buildDate)
	if buildDate == "" {
		buildDate = time.Now().UTC().Format("2006-01-02T15:04:05Z")
	}
	versionLiteralBytes, err := json.Marshal(fmt.Sprintf("%s (%s)", commit, buildDate))
	if err != nil {
		return 0, err
	}

	html := string(indexBytes)
	const cssMarker = "/*__INLINE_CSS__*/"
	const jsMarker = "/*__INLINE_JS__*/"
	const versionMarker = `/*__VERSION_META__*/"dev"`

	if !strings.Contains(html, cssMarker) {
		return 0, errors.New("index.html missing CSS placeholder")
	}
	if !strings.Contains(html, jsMarker) {
		return 0, errors.New("index.html missing JS placeholder")
	}
	if !strings.Contains(html, versionMarker) {
		return 0, errors.New("index.html missing version placeholder")
	}

	html = strings.Replace(html, cssMarker, strings.TrimSpace(string(cssBytes)), 1)
	html = strings.Replace(html, versionMarker, string(versionLiteralBytes), 1)
	html = strings.Replace(html, jsMarker, bundledJS, 1)

	if err := auditBundle(html, bundledJS); err != nil {
		return 0, fmt.Errorf("static security audit failed: %w", err)
	}

	outDir := filepath.Dir(cfg.outPath)
	if err := os.MkdirAll(outDir, 0755); err != nil {
		return 0, fmt.Errorf("create output directory: %w", err)
	}
	if err := os.WriteFile(cfg.outPath, []byte(html), 0644); err != nil {
		return 0, fmt.Errorf("write output HTML: %w", err)
	}
	return len(html), nil
}

func stripModuleSyntax(src string) string {
	out := importBlockRe.ReplaceAllString(src, "")
	out = importSideRe.ReplaceAllString(out, "")
	out = exportDeclRe.ReplaceAllString(out, "")
	return strings.TrimSpace(out) + "\n"
}

func auditBundle(html string, bundledJS string) error {
	if !strings.Contains(html, `http-equiv="Content-Security-Policy"`) ||
		!strings.Contains(html, `default-src 'none'`) {
		return errors.New("missing strict Content-Security-Policy meta tag")
	}

	for _, pattern := range forbiddenJSPatterns {
		if strings.Contains(bundledJS, pattern) {
			return fmt.Errorf("forbidden pattern %q found in bundled JS", pattern)
		}
	}

	matches := urlRe.FindAllString(html, -1)
	for _, m := range matches {
		if m != "http://www.w3.org/2000/svg" {
			return fmt.Errorf("unexpected external URL %q found in HTML bundle", m)
		}
	}
	return nil
}

func detectGitCommit() string {
	cmd := exec.Command("git", "rev-parse", "--short", "HEAD")
	out, err := cmd.Output()
	if err != nil {
		return "unknown"
	}
	rev := strings.TrimSpace(string(out))
	if rev == "" {
		return "unknown"
	}
	return rev
}
