package journeys

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"path/filepath"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/installed"
	"github.com/bogusyogi/rightkit/qa/go/proc"
	"github.com/bogusyogi/rightkit/qa/go/testrun"
)

const (
	engineTimeout = 60 * time.Second
	// engineVersion is the version the candidate engine must report.
	engineVersion = "0.1.2"
)

func errorCode(body map[string]any) string {
	failure, _ := body["error"].(map[string]any)
	code, _ := failure["code"].(string)
	return code
}

// doctorAnswers verifies the QA engine claim, on either surface.
func doctorAnswers(t testing.TB, surface, root string, body map[string]any) {
	t.Helper()
	if body["ok"] != true {
		t.Errorf("%s: doctor does not say ok", surface)
	}
	if body["version"] != engineVersion {
		t.Errorf("%s: doctor reports version %v, not %s", surface, body["version"], engineVersion)
	}
	data, _ := body["app_data"].(string)
	if body["identity"] != devIdentity {
		t.Fatalf("%s: expected tester identity", surface)
	}
	found, err := filepath.EvalSymlinks(data)
	must(t, "resolve the reported tester data folder", err)
	if found != root {
		t.Fatalf("%s: doctor did not report the proven tester data root", surface)
	}
}

// syntheticSidecar is the real engine over the window's stdio contract but with a proven tester identity and root.
type syntheticSidecar struct {
	client *installed.Client
	child  *proc.Child
	in     io.WriteCloser
}

func startSyntheticSidecar(t testing.TB, exe, root string) syntheticSidecar {
	t.Helper()
	return startSyntheticSidecarWithStore(t, exe, root, false)
}

func startSyntheticSidecarWithStore(t testing.TB, exe, root string, requireNative bool) syntheticSidecar {
	t.Helper()
	command := proc.NewCommand(exe).Args("--engine", "--stdio").Stdin(proc.StdioPiped).Stdout(proc.StdioPiped).Stderr(proc.StdioNull)
	const nativeStore = "RIGHTPASS_DEV_NATIVE_RECORD_STORE"
	if requireNative {
		command.Env(nativeStore, "1")
	} else {
		command.EnvRemove(nativeStore)
	}
	child, err := proc.Owned(command).KillOnParentExit(true).Spawn(t)
	must(t, "start the synthetic engine", err)
	in := child.TakeStdin()
	s := syntheticSidecar{client: installed.NewClient(child.TakeStdout(), in), child: child, in: in}
	ctx, cancel := context.WithTimeout(context.Background(), engineTimeout)
	defer cancel()
	_, err = s.client.Hello(ctx)
	must(t, "read the synthetic engine hello", err)
	body, code := s.call(t, "doctor", nil)
	if code != "" {
		t.Fatalf("the synthetic sidecar refused doctor: %s", code)
	}
	doctorAnswers(t, "sidecar", root, body)
	return s
}

func (s syntheticSidecar) call(t testing.TB, method string, params map[string]any) (map[string]any, string) {
	t.Helper()
	if params == nil {
		params = map[string]any{}
	}
	ctx, cancel := context.WithTimeout(context.Background(), engineTimeout)
	defer cancel()
	raw, err := s.client.Call(ctx, method, params)
	var refused *installed.WireError
	if errors.As(err, &refused) {
		return nil, refused.Code
	}
	if err != nil {
		// The wire response may contain fixture fields; report the type, not raw frames.
		t.Fatalf("%s did not produce an engine reply (%T)", method, err)
	}
	var reply map[string]any
	if err := json.Unmarshal(raw, &reply); err != nil {
		t.Fatalf("%s produced an unreadable engine reply (%T)", method, err)
	}
	return reply, ""
}

func (s syntheticSidecar) end(t testing.TB) {
	t.Helper()
	must(t, "close synthetic sidecar input", s.in.Close())
	installed.EndedClean(t, s.child, "synthetic sidecar's end of input", 5*time.Second)
}

// J-001: the candidate's real command table is exercised on a disposable profile only. This is not a witness for the
// installed package. No operator-supplied engine (including an old installed one) runs here.
func TestTheSyntheticEngineAnswersAsASidecarAndAsACommandLine(t *testing.T) {
	needsJourneys(t)
	testrun.HoldLock(t, runLock, appID+":J-001")
	engine := devEngine(t)
	root := testrun.ProveFolder(t, engine, testerProof(t, testrun.NewRun(t, runEnv)))
	s := startSyntheticSidecar(t, engine, root)
	if _, code := s.call(t, "frobnicate", nil); code == "" {
		t.Error("the sidecar did not refuse an unknown command with an error code")
	}
	s.end(t)

	line := installed.CommandLine(t, engine, engineTimeout, "--engine", "doctor", "--input", "{}")
	if line.Code != proc.Some(0) {
		t.Errorf("doctor ended with %v, not 0", line.Code)
	}
	doctorAnswers(t, "command line", root, line.JSON)

	line = installed.CommandLine(t, engine, engineTimeout, "--engine", "frobnicate")
	if line.Code != proc.Some(2) || errorCode(line.JSON) != "unknown_command" {
		t.Errorf("an unknown command ended with %v and code %q, not 2 and unknown_command", line.Code, errorCode(line.JSON))
	}

	line = installed.CommandLine(t, engine, engineTimeout, "--engine", "contract")
	if line.Code != proc.Some(0) {
		t.Errorf("contract ended with %v, not 0", line.Code)
	}
	if line.JSON["schema"] != "rightkit-agent-tools/app-contract/1" || line.JSON["contract_version"] != float64(2) {
		t.Errorf("contract is %v version %v", line.JSON["schema"], line.JSON["contract_version"])
	}

	if line = installed.CommandLine(t, engine, engineTimeout, "--engine", "doctor", "--input", "{not json"); line.Code != proc.Some(2) {
		t.Errorf("malformed input ended with %v, not 2", line.Code)
	}
}
