package checks

import (
	"crypto/sha256"
	"encoding/hex"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// Which windows may reach the vault and the clipboard, read from the app's own configuration and shell.
func TestOnlyTheMainWindowMayReachTheVaultOrTheClipboard(t *testing.T) {
	config := parse[struct {
		App struct {
			Windows []struct {
				Label string `json:"label"`
			} `json:"windows"`
		} `json:"app"`
	}](t, repo(t, "src-tauri/tauri.conf.json"))
	if len(config.App.Windows) != 1 || config.App.Windows[0].Label != "main" {
		t.Errorf("the app's windows are %v, not only main", config.App.Windows)
	}
	capability := parse[struct {
		Windows []string `json:"windows"`
	}](t, repo(t, "src-tauri/capabilities/default.json"))
	if !slices.Equal(capability.Windows, []string{"main"}) {
		t.Errorf("the capability is for %v, not only main", capability.Windows)
	}
	// The engine call and the secret clipboard are the shell's own commands: this guard limits them to the trusted windows.
	services, shell := read(t, repo(t, "src-tauri/src/services.rs")), read(t, repo(t, "src-tauri/src/lib.rs"))
	for _, c := range []struct{ text, pattern string }{
		{services, `TRUSTED_WINDOWS: [^=]*= &?\["main"\]`},
		{services, `ServiceTrust::for_labels\(TRUSTED_WINDOWS\)`},
		{services, `\.guard_shell_commands\(trust\(\)\)`},
		{shell, `rightkit_tauri_shell::handler!\[\]`},
	} {
		if !regexp.MustCompile(c.pattern).MatchString(c.text) {
			t.Errorf("the shell no longer holds %s", c.pattern)
		}
	}
}

type legalDocument struct {
	ID        string `json:"id"`
	Role      string `json:"role"`
	Version   string `json:"version"`
	SHA256    string `json:"sha256"`
	Treatment string `json:"treatment"`
	Material  bool   `json:"material"`
}

// The version and digest the window asks for must be those of the manifest the shell compiles in. If they differ, the
// receipt service refuses every declaration and nobody can accept the terms. The digest is @rightkit/legal's: the material
// documents sorted by role, one `role|id|version|sha256` line each.
func TestTheGeneratedLegalContractIsTheBundledManifests(t *testing.T) {
	contract := parse[struct {
		AcceptanceVersion string `json:"acceptanceVersion"`
		MaterialSHA256    string `json:"materialSha256"`
	}](t, repo(t, "src/generated/legal-contract.json"))
	manifest := parse[struct {
		Schema            int             `json:"schema"`
		AcceptanceVersion string          `json:"acceptanceVersion"`
		Documents         []legalDocument `json:"documents"`
	}](t, repo(t, "legal/legal-manifest.json"))
	if manifest.Schema != 2 || manifest.AcceptanceVersion == "" {
		t.Fatalf("not a manifest this digest is defined for: schema %d", manifest.Schema)
	}

	hash := regexp.MustCompile(`^[0-9a-fA-F]{64}$`)
	treatments := map[string]string{
		"license": "agree", "eula": "agree", "acceptable_use": "agree", "product_schedule": "agree",
		"privacy_notice": "acknowledge", "third_party_notices": "notice",
	}
	var lines []string
	seen := map[string]bool{}
	for _, d := range manifest.Documents {
		treatment, known := treatments[d.Role]
		if !known || seen[d.Role] || d.ID == "" || d.Version == "" || !hash.MatchString(d.SHA256) || d.Treatment != treatment {
			t.Fatalf("the manifest's document %q is not valid", d.Role)
		}
		seen[d.Role] = true
		if treatment == "agree" && !d.Material {
			t.Fatalf("%s is an agreement but not material", d.Role)
		}
		if d.Material {
			lines = append(lines, strings.Join([]string{d.Role, d.ID, d.Version, strings.ToLower(d.SHA256)}, "|"))
		}
	}
	if len(seen) != len(treatments) {
		t.Fatalf("the manifest holds %d of %d documents", len(seen), len(treatments))
	}
	// The role leads each line and is unique, so this is the order by role.
	slices.SortFunc(lines, func(a, b string) int {
		roleA, _, _ := strings.Cut(a, "|")
		roleB, _, _ := strings.Cut(b, "|")
		return strings.Compare(roleA, roleB)
	})
	digest := sha256.Sum256([]byte(strings.Join(lines, "\n")))
	if got := hex.EncodeToString(digest[:]); contract.MaterialSHA256 != got {
		t.Errorf("the contract's digest is %s, the manifest's %s", contract.MaterialSHA256, got)
	}
	if contract.AcceptanceVersion != manifest.AcceptanceVersion {
		t.Errorf("the contract's version is %s, the manifest's %s", contract.AcceptanceVersion, manifest.AcceptanceVersion)
	}
}
