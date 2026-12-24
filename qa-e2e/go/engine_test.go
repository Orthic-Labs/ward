package journeys

import (
	"strings"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/installed"
	"github.com/bogusyogi/rightkit/qa/go/owner"
	"github.com/bogusyogi/rightkit/qa/go/proc"
)

const (
	engineTimeout = 60 * time.Second
	// engineVersion is the version the installed engine must report.
	engineVersion = "0.1.2"
	// engineEnv names the installed engine where rightkit-qa.toml does not (Windows).
	engineEnv = "RIGHTKIT_QA_ENGINE"
)

func errorCode(body map[string]any) string {
	failure, _ := body["error"].(map[string]any)
	code, _ := failure["code"].(string)
	return code
}

// doctorAnswers checks what `doctor` says of the installed app, on either surface.
func doctorAnswers(t testing.TB, surface string, body map[string]any) {
	t.Helper()
	if body["ok"] != true {
		t.Errorf("%s: doctor does not say ok", surface)
	}
	if body["version"] != engineVersion {
		t.Errorf("%s: doctor reports version %v, not %s", surface, body["version"], engineVersion)
	}
	data, _ := body["app_data"].(string)
	if !strings.Contains(data, appID) || strings.Contains(data, devIdentity) {
		t.Errorf("%s: doctor's data folder is not the installed app's: %q", surface, data)
	}
}

// J-001: the installed engine answers its command table on the owner's real data under a snapshot and restore, as the
// sidecar the window supervises and as a command line whose exit codes are the contract. No command here writes.
func TestTheInstalledEngineAnswersAsASidecarAndAsACommandLine(t *testing.T) {
	needsJourneys(t)
	journey(t, "journey J-001", func(t *testing.T, _ *owner.Scenario) {
		engine := owner.InstalledEngine(t, repoRoot(t), engineEnv)

		s := installed.StartSidecar(t, engine, 30*time.Second)
		body, code := s.Ask(t, "doctor", engineTimeout)
		if code != "" {
			t.Fatalf("the sidecar refused doctor: %s", code)
		}
		doctorAnswers(t, "sidecar", body)
		if _, code := s.Ask(t, "frobnicate", engineTimeout); code == "" {
			t.Error("the sidecar did not refuse an unknown command with an error code")
		}
		s.EndInput(t, 5*time.Second)

		line := installed.CommandLine(t, engine, engineTimeout, "doctor", "--input", "{}")
		if line.Code != proc.Some(0) {
			t.Errorf("doctor ended with %v, not 0", line.Code)
		}
		doctorAnswers(t, "command line", line.JSON)

		line = installed.CommandLine(t, engine, engineTimeout, "frobnicate")
		if line.Code != proc.Some(2) || errorCode(line.JSON) != "unknown_command" {
			t.Errorf("an unknown command ended with %v and code %q, not 2 and unknown_command", line.Code, errorCode(line.JSON))
		}

		line = installed.CommandLine(t, engine, engineTimeout, "contract")
		if line.Code != proc.Some(0) {
			t.Errorf("contract ended with %v, not 0", line.Code)
		}
		if line.JSON["schema"] != "rightkit-agent-tools/app-contract/1" || line.JSON["contract_version"] != float64(2) {
			t.Errorf("contract is %v version %v", line.JSON["schema"], line.JSON["contract_version"])
		}

		if line = installed.CommandLine(t, engine, engineTimeout, "doctor", "--input", "{not json"); line.Code != proc.Some(2) {
			t.Errorf("malformed input ended with %v, not 2", line.Code)
		}
	})
}
