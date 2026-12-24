package checks

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strings"
)

// The values this extension is allowed. A change here is a change of what the extension may do.
var (
	extensionSources     = []string{"background.ts", "content.ts", "popup.ts"}
	extensionCoreModules = []string{"background.js", "page.js", "wire.js", "popup.js"}
	extensionPermissions = []string{"activeTab", "alarms", "nativeMessaging", "webNavigation"}
	extensionMatches     = []string{"https://*/*"}
	forbiddenKeys        = []string{
		"host_permissions", "optional_permissions", "optional_host_permissions", "externally_connectable",
		"web_accessible_resources", "sandbox", "commands", "omnibox", "devtools_page",
	}
)

const (
	extensionCSP    = "default-src 'none'; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
	coreFolder      = "node_modules/@rightkit/vault-extension-core"
	nativeHostName  = "com.rightpass.vault"
	chromiumHost    = "native-host-manifests/com.rightpass.vault.json"
	firefoxHost     = "native-host-manifests/com.rightpass.vault.firefox.json"
	installerPath   = "__ABSOLUTE_PATH_TO_"
	remoteCodeRule  = "sources: no remote code, no dynamic code, no HTML injection"
	permissionsRule = "manifest: MV3, no incognito, exactly these permissions and no host permissions"
	allowedLimits   = "requestTimeoutMs: 15000, pollMinutes: 0.5, maxMatches: 50, maxChoices: 50, maxItemIdChars: 128"
)

// Comments are removed up to the end of the line in every form a browser takes for one, so that a comment never hides code.
var (
	blockComment    = regexp.MustCompile(`(?s)/\*.*?\*/`)
	lineComment     = regexp.MustCompile(`(^|[\n\r\x{2028}\x{2029}])[^\S\n\r]*//[^\n\r\x{2028}\x{2029}]*`)
	trailingComment = regexp.MustCompile(`\s//[^\S\n\r][^\n\r\x{2028}\x{2029}]*`)
)

// script compiles a pattern whose \s is every space a script may hold: Go's own leaves out the no-break space and others.
func script(pattern string) *regexp.Regexp {
	return regexp.MustCompile(strings.ReplaceAll(pattern, `\s`, `[\s\v\p{Z}\x{FEFF}]`))
}

func codeOnly(source string) string {
	source = blockComment.ReplaceAllString(source, "")
	source = lineComment.ReplaceAllString(source, "$1")
	return trailingComment.ReplaceAllString(source, "")
}

// rule is one check of the extension in a folder.
type rule struct {
	name string
	run  func(e extension) error
}

// extension reads the files of one extension folder.
type extension struct{ root string }

func (e extension) text(path string) (string, error) {
	text, err := os.ReadFile(filepath.Join(e.root, filepath.FromSlash(path)))
	return string(text), err
}

func (e extension) object(path string) (map[string]any, error) {
	text, err := e.text(path)
	if err != nil {
		return nil, err
	}
	var value map[string]any
	if err := json.Unmarshal([]byte(text), &value); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return value, nil
}

// want fails unless got is exactly value; an absent key is nil and equals nothing asked for here.
func want(what string, got, value any) error {
	if list, ok := value.([]string); ok {
		items := make([]any, len(list))
		for i, item := range list {
			items[i] = item
		}
		value = items
	}
	if !reflect.DeepEqual(got, value) {
		return fmt.Errorf("%s is %v, not %v", what, got, value)
	}
	return nil
}

func absent(object map[string]any, keys ...string) error {
	for _, key := range keys {
		if _, found := object[key]; found {
			return fmt.Errorf("%s is there", key)
		}
	}
	return nil
}

func first(errs ...error) error {
	for _, err := range errs {
		if err != nil {
			return err
		}
	}
	return nil
}

func table(object map[string]any, key string) map[string]any {
	found, _ := object[key].(map[string]any)
	return found
}

// bans is a rule that no shipped source, the app's or the core's, matches any of the patterns.
func bans(patterns map[string]string) func(e extension) error {
	compiled := map[string]*regexp.Regexp{}
	for what, pattern := range patterns {
		compiled[what] = script(pattern)
	}
	return func(e extension) error {
		var paths []string
		for _, name := range extensionSources {
			paths = append(paths, "src/"+name)
		}
		for _, name := range extensionCoreModules {
			paths = append(paths, coreFolder+"/dist/"+name)
		}
		for _, path := range paths {
			text, err := e.text(path)
			if err != nil {
				return err
			}
			code := codeOnly(text)
			for what, pattern := range compiled {
				if pattern.MatchString(code) {
					return fmt.Errorf("%s: %s", path, what)
				}
			}
		}
		return nil
	}
}

var (
	remoteOrUnsafe = regexp.MustCompile(`unsafe-eval|unsafe-inline|wasm-unsafe-eval|https?:|\*`)
	moduleSyntax   = script(`(^|[\n\r\x{2028}\x{2029}])\s*(import|export)\b`)
	pageRule       = regexp.MustCompile(`pageRules\.(\w+)`)
	touchesPage    = regexp.MustCompile(`onMessage|sendMessage|addEventListener|querySelector|elementFromPoint|document\.forms|\.value\b`)
	coreDefaults   = regexp.MustCompile(`export const BACKGROUND_DEFAULTS = \{([^}]*)\}`)
)

// extensionRules are what no browser test is needed to prove, and what a careless edit could break without a type error.
var extensionRules = []rule{
	{permissionsRule, func(e extension) error {
		m, err := e.object("manifest.json")
		if err != nil {
			return err
		}
		list, _ := m["permissions"].([]any)
		var permissions []string
		for _, entry := range list {
			permissions = append(permissions, fmt.Sprint(entry))
		}
		slices.Sort(permissions)
		if !slices.Equal(permissions, extensionPermissions) {
			return fmt.Errorf("the permissions are %v, not %v", permissions, extensionPermissions)
		}
		return first(want("manifest_version", m["manifest_version"], float64(3)),
			want("incognito", m["incognito"], "not_allowed"), absent(m, forbiddenKeys...))
	}},
	{"manifest: strict extension CSP, no remote code", func(e extension) error {
		m, err := e.object("manifest.json")
		if err != nil {
			return err
		}
		csp, _ := table(m, "content_security_policy")["extension_pages"].(string)
		if remoteOrUnsafe.MatchString(csp) {
			return fmt.Errorf("the CSP allows remote or unsafe code: %s", csp)
		}
		return want("the CSP", csp, extensionCSP)
	}},
	{"manifest: one content script, top frame only, isolated world, no about:blank", func(e extension) error {
		m, err := e.object("manifest.json")
		if err != nil {
			return err
		}
		scripts, _ := m["content_scripts"].([]any)
		if len(scripts) != 1 {
			return fmt.Errorf("%d content scripts", len(scripts))
		}
		only, _ := scripts[0].(map[string]any)
		return first(want("matches", only["matches"], extensionMatches),
			want("all_frames", only["all_frames"], false),
			want("match_about_blank", only["match_about_blank"], false),
			want("match_origin_as_fallback", only["match_origin_as_fallback"], false),
			want("js", only["js"], []string{"content.js"}),
			// The default is the isolated world; MAIN is never named.
			absent(only, "world", "css"))
	}},
	{"manifest: the background is a module and the popup is the only page", func(e extension) error {
		m, err := e.object("manifest.json")
		if err != nil {
			return err
		}
		background := table(m, "background")
		return first(want("background.type", background["type"], "module"),
			want("background.service_worker", background["service_worker"], "background.js"),
			want("action.default_popup", table(m, "action")["default_popup"], "popup.html"),
			absent(m, "options_ui", "chrome_url_overrides"))
	}},
	{remoteCodeRule, bans(map[string]string{
		"eval":           `\beval\s*\(`,
		"new Function":   `new\s+Function\b`,
		"importScripts":  `\bimportScripts\b`,
		"dynamic import": `\bimport\s*\(`,
		"html injection": `\b(innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write`,
		"a URL":          `https?://`,
		"script element": `createElement\(\s*["']script["']`,
		"network":        `\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon`,
	})},
	{"sources: no persistence of any kind (no chrome.storage, no web storage, no IndexedDB, no cookies)", bans(map[string]string{
		"persistence": `\.storage\b|localStorage|sessionStorage|indexedDB|caches\b|document\.cookie|\.cookies\b`,
	})},
	{"sources: nothing injects into the page's own world", bans(map[string]string{
		"page world": `executeScript|registerContentScripts|\.scripting\b|world\s*:`,
	})},
	{"content script: a classic script that only starts the core's page agent, with the runtime and the banner", func(e extension) error {
		text, err := e.text("src/content.ts")
		if err != nil {
			return err
		}
		code := codeOnly(text)
		if moduleSyntax.MatchString(code) {
			return fmt.Errorf("it imports or exports")
		}
		var used []string
		for _, match := range pageRule.FindAllStringSubmatch(code, -1) {
			if match[1] != "pageNotice" {
				used = append(used, match[1])
			}
		}
		if !slices.Equal(used, []string{"startPageAgent"}) {
			return fmt.Errorf("it uses %v of the page rules", used)
		}
		if !strings.Contains(code, "pageRules.startPageAgent({ runtime: api.runtime, showBanner });") {
			return fmt.Errorf("it does not start the page agent with the runtime and the banner")
		}
		if found := touchesPage.FindString(code); found != "" {
			return fmt.Errorf("it touches the page or the background: %s", found)
		}
		return nil
	}},
	{"background: it only starts the core's background controller, with this app's names, limits and words", func(e extension) error {
		text, err := e.text("src/background.ts")
		if err != nil {
			return err
		}
		core, err := e.text(coreFolder + "/dist/background.js")
		if err != nil {
			return err
		}
		// background.ts passes no limits, so the installed core's defaults are what this extension runs with.
		limits := coreDefaults.FindStringSubmatch(codeOnly(core))
		if limits == nil {
			return fmt.Errorf("the core names no background defaults")
		}
		return first(want("the core's limits", strings.TrimSuffix(strings.Join(strings.Fields(limits[1]), " "), ","), allowedLimits), want("the background", strings.Join(strings.Fields(codeOnly(text)), " "), strings.Join([]string{
			`import { startBackground } from "@rightkit/vault-extension-core";`,
			`import { ADDRESS_LABELS, CARD_LABELS } from "./copy.ts";`,
			`const api: ExtApi = globalThis.browser ?? globalThis.chrome;`,
			`startBackground(api, { hostName: "com.rightpass.vault", popupPage: "popup.html",`,
			`pollAlarm: "rp-lock-poll",`,
			`badge: { locked: "LOCK", unconfirmed: "!", pending: "1" }, cardLabels: CARD_LABELS, addressLabels: ADDRESS_LABELS, });`,
		}, " ")))
	}},
	{"native host manifests: this extension's own ids, one family each, the path left to the installer", func(e extension) error {
		m, err := e.object("manifest.json")
		if err != nil {
			return err
		}
		chromium, err := e.object(chromiumHost)
		if err != nil {
			return err
		}
		firefox, err := e.object(firefoxHost)
		if err != nil {
			return err
		}
		for _, host := range []map[string]any{chromium, firefox} {
			if path, _ := host["path"].(string); !strings.HasPrefix(path, installerPath) {
				return fmt.Errorf("the host's path is not left to the installer: %q", path)
			}
		}
		// Chromium names an extension by the first 16 bytes of the SHA-256 of its public key, written with the letters a to p.
		key, _ := m["key"].(string)
		public, err := base64.StdEncoding.DecodeString(key)
		if err != nil || len(public) == 0 {
			return fmt.Errorf("the manifest holds no readable public key")
		}
		digest := sha256.Sum256(public)
		var id strings.Builder
		for _, b := range digest[:16] {
			id.WriteByte('a' + b>>4)
			id.WriteByte('a' + b&0xf)
		}
		gecko, _ := table(table(m, "browser_specific_settings"), "gecko")["id"].(string)
		if gecko == "" {
			return fmt.Errorf("the manifest names no Firefox id")
		}
		return first(want("the Chromium host's name", chromium["name"], nativeHostName),
			want("the Firefox host's name", firefox["name"], nativeHostName),
			want("allowed_origins", chromium["allowed_origins"], []string{"chrome-extension://" + id.String() + "/"}),
			want("allowed_extensions", firefox["allowed_extensions"], []string{gecko}),
			absent(chromium, "allowed_extensions"), absent(firefox, "allowed_origins"))
	}},
}
