# Passport Vault

Portable encrypted JSON vault for passport/password entries.

This branch implements a new Go-based vault format. It does not migrate or read vaults created by the earlier PowerShell implementation.

## Requirements

- Go 1.22+ to build from source
- No runtime network access or third-party runtime dependencies

## Build

```powershell
go build -o passportvault.exe .\cmd\passportvault
```

Cross-compile examples:

```powershell
$env:GOOS = "windows"; $env:GOARCH = "amd64"; go build -o dist\passportvault-windows-amd64.exe .\cmd\passportvault
$env:GOOS = "linux";   $env:GOARCH = "amd64"; go build -o dist\passportvault-linux-amd64 .\cmd\passportvault
$env:GOOS = "darwin";  $env:GOARCH = "arm64"; go build -o dist\passportvault-darwin-arm64 .\cmd\passportvault
```

## Usage

Create a vault once:

```powershell
.\passportvault.exe init
```

Start the interactive session:

```powershell
.\passportvault.exe
```

The session unlocks the vault once, then returns to the main menu after each action until you choose quit. You can list, search, open an entry by number, reveal or copy a password, add, edit, delete, and change the master password without rerunning the program.

You can also start the same mode explicitly:

```powershell
.\passportvault.exe session
```

One-shot commands are still available for scripting:

```powershell
.\passportvault.exe add
.\passportvault.exe list
.\passportvault.exe search github
.\passportvault.exe show github
.\passportvault.exe -reveal show github
.\passportvault.exe edit github
.\passportvault.exe delete github
.\passportvault.exe change-password
.\passportvault.exe version
```

By default, the vault is stored as `passport-vault-go.dat` in the current directory.

Use `-vault` to choose a file:

```powershell
.\passportvault.exe -vault D:\Backup\passport-vault-go.dat init
```

Use `-key-file` to require a separate key file:

```powershell
.\passportvault.exe -key-file .\vault.key init
.\passportvault.exe -key-file .\vault.key add
```

The key file must already exist, be non-empty, and remain unchanged for the lifetime of the vault. Back it up separately from the vault file.

Generate a key file:

```powershell
$key = New-Object 'byte[]' 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $rng.GetBytes($key)
    [System.IO.File]::WriteAllBytes(".\vault.key", $key)
} finally {
    $rng.Dispose()
    [Array]::Clear($key, 0, $key.Length)
}
```

For scripts, set the master password through an environment variable instead of an interactive prompt:

```powershell
$env:PASSPORTVAULT_PASSWORD = "correct horse battery staple"
.\passportvault.exe list
Remove-Item Env:\PASSPORTVAULT_PASSWORD
```

## Security Notes

- The file is not KeePass `.kdbx` compatible.
- The Go vault format is new and intentionally does not migrate old PowerShell vaults.
- Default KDF is PBKDF2-HMAC-SHA256 with 600000 iterations.
- Encryption is AES-256-GCM with authenticated vault metadata.
- Password prompts are hidden on Windows and Unix-like terminals.
- Interactive copy uses the platform clipboard when available: `clip` on Windows, `pbcopy` on macOS, and `wl-copy`, `xclip`, or `xsel` on Linux.
- Losing the master password or required key file means the vault cannot be recovered.

## Future Plan

The code is split so `internal/vault` owns encryption, file format, and entry operations, while `cmd/passportvault` owns CLI behavior.

## Offline Web Version

An offline, zero-dependency single-file HTML interface is available in `web/src/` and builds into `dist/passportvault.html`:

```bash
go run ./cmd/buildweb
```

- **100% format compatible**: Opens and saves `passport-vault-go.dat` (including optional Key Files) interchangeably with the Go CLI.
- **Zero-persistence**: Runs strictly in memory using native hardware-accelerated WebCrypto (`PBKDF2-HMAC-SHA256` + `AES-256-GCM`) with no cookies, `localStorage`, `sessionStorage`, or `IndexedDB`.
- **Hardened runtime**: Strict CSP (`default-src 'none'`), zero `innerHTML`, non-extractable `CryptoKey`, idle auto-lock (encrypting unsaved edits before clearing memory), tab-switch privacy shield, and 30-second clipboard auto-clear.
- **Interactive workbench**: Two-column layout, instant search, unbiased password generator, Key File generator, light/dark themes, and bilingual (ZH/EN) UI.

Run the Go ↔ WebCrypto interop test suite (requires Node 22+):

```bash
node --test web/tests/interop_test.mjs
```
