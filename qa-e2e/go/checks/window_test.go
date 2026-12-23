package checks

import (
	"crypto/sha256"
	"encoding/hex"
	"net/url"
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
	Title     string `json:"title"`
	Version   string `json:"version"`
	SHA256    string `json:"sha256"`
	Path      string `json:"path"`
	PublicURL string `json:"publicUrl"`
	Treatment string `json:"treatment"`
	Material  bool   `json:"material"`
}

type legalManifest struct {
	Schema            int             `json:"schema"`
	Suite             string          `json:"suite"`
	AppKey            string          `json:"appKey"`
	ProductName       string          `json:"productName"`
	Licensor          string          `json:"licensor"`
	EffectiveDate     string          `json:"effectiveDate"`
	AcceptanceVersion string          `json:"acceptanceVersion"`
	Profile           *string         `json:"profile"`
	Documents         []legalDocument `json:"documents"`
	Appendices        []struct {
		ID     string `json:"id"`
		Title  string `json:"title"`
		SHA256 string `json:"sha256"`
		Path   string `json:"path"`
	} `json:"appendices"`
}

var (
	appKey    = regexp.MustCompile(`^[a-z][a-z0-9-]{1,63}$`)
	plainDate = regexp.MustCompile(`^[0-9]{4}-[0-9]{2}-[0-9]{2}$`)
	fileHash  = regexp.MustCompile(`^[0-9a-fA-F]{64}$`)
	drivePath = regexp.MustCompile(`^[a-zA-Z]:/`)
	// How each document is put to the user. The four a user agrees to are material.
	treatments = map[string]string{
		"license": "agree", "eula": "agree", "acceptable_use": "agree", "product_schedule": "agree",
		"privacy_notice": "acknowledge", "third_party_notices": "notice",
	}
)

func blank(texts ...string) bool {
	return slices.ContainsFunc(texts, func(text string) bool { return strings.TrimSpace(text) == "" })
}

func safePath(path string) bool {
	path = strings.ReplaceAll(path, `\`, "/")
	return !blank(path) && !strings.HasPrefix(path, "/") && !drivePath.MatchString(path) &&
		!slices.Contains(strings.Split(path, "/"), "..") && !strings.Contains(path, "\x00")
}

// problem is why @rightkit/legal would refuse the manifest, or empty. RightPass sells licences, so all six documents are
// required.
func (m legalManifest) problem() string {
	switch {
	case m.Schema != 2:
		return "the schema is not 2"
	case m.Suite != "right-suite-desktop":
		return "the suite is not right-suite-desktop"
	case !appKey.MatchString(m.AppKey):
		return "the app key is invalid"
	case blank(m.ProductName, m.Licensor, m.AcceptanceVersion):
		return "a name or the acceptance version is empty"
	case !plainDate.MatchString(m.EffectiveDate):
		return "the date is not YYYY-MM-DD"
	case m.Profile != nil && *m.Profile != "proprietary":
		return "the profile is not proprietary"
	}
	roles, ids := map[string]bool{}, map[string]bool{}
	for _, d := range m.Documents {
		treatment, known := treatments[d.Role]
		address, err := url.Parse(d.PublicURL)
		switch {
		case !known || roles[d.Role]:
			return "an unknown or repeated role: " + d.Role
		case blank(d.ID, d.Title, d.Version) || ids[d.ID]:
			return d.Role + ": an empty field or a repeated id"
		case !fileHash.MatchString(d.SHA256):
			return d.Role + ": the hash is not SHA-256"
		case !safePath(d.Path):
			return d.Role + ": the path is not a safe relative one"
		case err != nil || address.Scheme != "https" || address.Host == "":
			return d.Role + ": the public address is not HTTPS"
		case d.Treatment != treatment || treatment == "agree" && !d.Material:
			return d.Role + ": put to the user in the wrong way"
		}
		roles[d.Role], ids[d.ID] = true, true
	}
	if len(roles) != len(treatments) {
		return "a required document is missing"
	}
	appendices := map[string]bool{}
	for _, a := range m.Appendices {
		if blank(a.ID, a.Title) || appendices[a.ID] || !fileHash.MatchString(a.SHA256) || !safePath(a.Path) {
			return "an invalid appendix: " + a.ID
		}
		appendices[a.ID] = true
	}
	return ""
}

// The version and digest the window asks for must be those of the manifest the shell compiles in. If they differ, the
// receipt service refuses every declaration and nobody can accept the terms. The digest is @rightkit/legal's: the material
// documents sorted by role, one `role|id|version|sha256` line each.
func TestTheGeneratedLegalContractIsTheBundledManifests(t *testing.T) {
	contract := parse[struct {
		AcceptanceVersion string `json:"acceptanceVersion"`
		MaterialSHA256    string `json:"materialSha256"`
	}](t, repo(t, "src/generated/legal-contract.json"))
	manifest := parse[legalManifest](t, repo(t, "legal/legal-manifest.json"))
	if problem := manifest.problem(); problem != "" {
		t.Fatalf("the manifest is not valid: %s", problem)
	}

	documents := slices.Clone(manifest.Documents)
	slices.SortFunc(documents, func(a, b legalDocument) int { return strings.Compare(a.Role, b.Role) })
	var lines []string
	for _, d := range documents {
		if d.Material {
			lines = append(lines, strings.Join([]string{d.Role, d.ID, d.Version, strings.ToLower(d.SHA256)}, "|"))
		}
	}
	digest := sha256.Sum256([]byte(strings.Join(lines, "\n")))
	if got := hex.EncodeToString(digest[:]); contract.MaterialSHA256 != got {
		t.Errorf("the contract's digest is %s, the manifest's %s", contract.MaterialSHA256, got)
	}
	if contract.AcceptanceVersion != manifest.AcceptanceVersion {
		t.Errorf("the contract's version is %s, the manifest's %s", contract.AcceptanceVersion, manifest.AcceptanceVersion)
	}
}
