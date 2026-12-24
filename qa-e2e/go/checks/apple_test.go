package checks

import (
	"regexp"
	"slices"
	"strings"
	"testing"
)

// The App Group and the keychain group are written in the Swift configuration and in each target's entitlements. If one
// differs, the app and its AutoFill extension do not share the vault, and nothing says so until a device runs them.
func TestTheAppleIdentifiersAgree(t *testing.T) {
	const team = "6KLGD3LLKF."
	project := read(t, repo(t, "apple/project.yml"))
	var bundles []string
	for _, found := range regexp.MustCompile(`PRODUCT_BUNDLE_IDENTIFIER: (\S+)`).FindAllStringSubmatch(project, -1) {
		bundles = append(bundles, found[1])
	}
	if len(bundles) != 4 {
		t.Fatalf("the project names %d bundle ids, not one for each of its four targets", len(bundles))
	}
	app := bundles[0]
	if want := []string{app, app, app + ".autofill", app + ".autofill"}; !slices.Equal(bundles, want) {
		t.Errorf("the bundle ids are %v, not %v", bundles, want)
	}

	iosGroup, macGroup, keychain := "group."+app, team+"group."+app, app+".shared"
	// RightKit writes each platform's form (`platformAppGroupID`); the configuration gives it the group id and the team.
	configuration := read(t, repo(t, "apple/Sources/RightPassProviderCore/ProviderConfiguration.swift"))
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
	for file, group := range map[string]string{
		"apple/App/iOS/RightPass.entitlements":                 iosGroup,
		"apple/Extension/iOS/RightPassAutoFill.entitlements":   iosGroup,
		"apple/App/macOS/RightPass.entitlements":               macGroup,
		"apple/Extension/macOS/RightPassAutoFill.entitlements": macGroup,
	} {
		var named []string
		for _, found := range groups.FindAllStringSubmatch(read(t, repo(t, file)), -1) {
			named = append(named, found[1])
		}
		if want := []string{group, "$(AppIdentifierPrefix)" + keychain}; !slices.Equal(named, want) {
			t.Errorf("%s names %v, not %v", file, named, want)
		}
	}
}
