package checks

import (
	"encoding/json"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// The App Group and the keychain group are written in the Swift configuration and in each target's entitlements. If one
// differs, the app and its AutoFill extension cannot share the vault. Keep the macOS app identity in Tauri only.
func TestTheAppleIdentifiersAgree(t *testing.T) {
	const team = "6KLGD3LLKF."
	project := read(t, repo(t, "apple/project.yml"))
	var bundles []string
	for _, found := range regexp.MustCompile(`PRODUCT_BUNDLE_IDENTIFIER: (\S+)`).FindAllStringSubmatch(project, -1) {
		bundles = append(bundles, found[1])
	}
	var desktop struct {
		Identifier string `json:"identifier"`
	}
	if err := json.Unmarshal([]byte(read(t, repo(t, "src-tauri/tauri.conf.json"))), &desktop); err != nil {
		t.Fatalf("read Tauri release identity: %v", err)
	}
	const app = "com.orthiclabs.ward"
	if desktop.Identifier != app {
		t.Fatalf("macOS Tauri upgrade identity changed: got %q; want %s", desktop.Identifier, app)
	}
	if want := []string{app, app + ".autofill", app + ".autofill"}; !slices.Equal(bundles, want) {
		t.Errorf("the Xcode bundle IDs are %v; want one iOS host and two provider targets: %v", bundles, want)
	}
	apps := regexp.MustCompile(`(?m)^    type: application\s*$`).FindAllString(project, -1)
	if len(apps) != 1 || !strings.Contains(project, "  Ward-iOS:\n    type: application\n    platform: iOS") {
		t.Error("Xcode must define only the iOS app; the shipping macOS app is Tauri")
	}
	if !strings.Contains(project, "  WardAutoFill-macOS:\n    type: app-extension\n    platform: macOS") {
		t.Error("the macOS provider must remain an extension-only build target")
	}
	iosGroup, macGroup, keychain := "group."+app, team+"group."+app, app+".shared"
	// RightKit writes each platform's form (`platformAppGroupID`); the configuration gives it the group id and the team.
	configuration := read(t, repo(t, "apple/Sources/WardProviderCore/ProviderConfiguration.swift"))
	for _, c := range []struct{ name, pattern, want string }{
		{"the keychain group", `keychainAccessGroup: "([^"]+)"`, team + keychain},
		{"the App Group", `appGroupID: platformAppGroupID\("([^"]+)", teamID: "[^"]+"\)`, iosGroup},
		{"the App Group's team", `appGroupID: platformAppGroupID\("[^"]+", teamID: "([^"]+)"\)`, strings.TrimSuffix(team, ".")},
	} {
		if found := regexp.MustCompile(c.pattern).FindStringSubmatch(configuration); found == nil || found[1] != c.want {
			t.Errorf("%s in the Swift configuration is %q, not %s", c.name, found, c.want)
		}
	}

	groups := regexp.MustCompile(`<string>([^<]+)</string>`)
	// The iPhone app signs in at Ward's site, which it names; its extension and the Mac's do not.
	for file, first := range map[string][]string{
		"apple/App/iOS/Ward.entitlements":                 {"webcredentials:ward.orthiclabs.com", iosGroup},
		"apple/Extension/iOS/WardAutoFill.entitlements":   {iosGroup},
		"apple/Extension/macOS/WardAutoFill.entitlements": {macGroup},
	} {
		var named []string
		for _, found := range groups.FindAllStringSubmatch(read(t, repo(t, file)), -1) {
			named = append(named, found[1])
		}
		if want := append(first, "$(AppIdentifierPrefix)"+keychain); !slices.Equal(named, want) {
			t.Errorf("%s names %v, not %v", file, named, want)
		}
	}
}
