package journeys

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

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

// installedEngine is the engine inside the installed app: engineEnv, or the [engine] binary of rightkit-qa.toml.
func installedEngine(t testing.TB) string {
	t.Helper()
	engine := os.Getenv(engineEnv)
	if engine == "" {
		text, err := os.ReadFile(filepath.Join(repoRoot(t), "rightkit-qa.toml"))
		must(t, "read the QA config", err)
		config, err := owner.ParseTOML(string(text))
		must(t, "parse the QA config", err)
		section, _ := config["engine"].(map[string]any)
		binaries, _ := section["binary"].(map[string]any)
		engine, _ = binaries[runtime.GOOS].(string)
	}
	if engine == "" {
		t.Fatalf("BLOCKED: set %s to the installed engine", engineEnv)
	}
	_, err := os.Stat(engine)
	must(t, "find the installed engine", err)
	return engine
}

// answer is what one engine command printed and how it ended.
type answer struct {
	code proc.OptI32
	json map[string]any
}

// commandLine runs one engine command as a process of its own. A process it leaves behind fails the journey.
func commandLine(t testing.TB, engine string, args ...string) answer {
	t.Helper()
	what := strings.Join(args, " ")
	command := proc.NewCommand(engine).Args(args...).Stdin(proc.StdioNull).Stdout(proc.StdioPiped).Stderr(proc.StdioPiped)
	child, err := proc.Owned(command).KillOnParentExit(true).Spawn(t)
	must(t, "start the engine for "+what, err)
	stdout := proc.CaptureOutput(child.TakeStdout(), 1<<20)
	stderr := proc.CaptureOutput(child.TakeStderr(), 1<<20)
	status := ended(t, child, what, engineTimeout)
	out := stdout.FinishWithin(proc.DrainWait)
	stderr.FinishWithin(proc.DrainWait)
	must(t, "read the answer to "+what, stdout.TakeError())
	got := answer{code: status.Code()}
	// Malformed input may be answered with a usage text; the steps that need the JSON check it.
	if err := json.Unmarshal(out.Bytes, &got.json); err != nil {
		got.json = nil
	}
	return got
}

// ended waits for the engine to exit by itself, and fails when it does not or when it leaves a process behind.
func ended(t testing.TB, child *proc.Child, what string, limit time.Duration) proc.ExitStatus {
	t.Helper()
	exited, err := child.WaitExitedTimeout(limit)
	must(t, "wait for the engine after "+what, err)
	left, listed := child.TreeMembers()
	status, err := child.TerminateTree()
	must(t, "end the engine after "+what, err)
	must(t, "list what the engine left after "+what, listed)
	if !exited {
		t.Fatalf("%s: the engine did not exit within %v", what, limit)
	}
	if len(left) > 0 {
		t.Fatalf("%s: the engine left processes behind: %v", what, left)
	}
	return status
}

// sidecar is a running `--stdio` engine: one JSON frame a line in each direction.
type sidecar struct {
	child  *proc.Child
	stdin  io.WriteCloser
	frames chan map[string]any
	last   int
}

func startSidecar(t testing.TB, engine string) *sidecar {
	t.Helper()
	command := proc.NewCommand(engine).Arg("--stdio").Stdin(proc.StdioPiped).Stdout(proc.StdioPiped).Stderr(proc.StdioNull)
	child, err := proc.Owned(command).KillOnParentExit(true).Spawn(t)
	must(t, "start the sidecar", err)
	s := &sidecar{child: child, stdin: child.TakeStdin(), frames: make(chan map[string]any, 1024)}
	stdout := child.TakeStdout()
	go func() {
		defer close(s.frames)
		lines := bufio.NewScanner(stdout)
		lines.Buffer(nil, 16<<20)
		for lines.Scan() {
			var frame map[string]any
			// A line that is not a frame is log noise.
			if json.Unmarshal(lines.Bytes(), &frame) == nil {
				s.frames <- frame
			}
		}
	}()
	_, err = s.await(30*time.Second, func(f map[string]any) bool { return f["type"] == "hello" })
	must(t, "the sidecar's hello", err)
	return s
}

func (s *sidecar) await(limit time.Duration, want func(map[string]any) bool) (map[string]any, error) {
	deadline := time.After(limit)
	for {
		select {
		case frame, open := <-s.frames:
			if !open {
				return nil, errors.New("the sidecar closed its output")
			}
			if want(frame) {
				return frame, nil
			}
		case <-deadline:
			return nil, fmt.Errorf("no answer within %v", limit)
		}
	}
}

// call sends one command and returns the response with its id.
func (s *sidecar) call(t testing.TB, method string) map[string]any {
	t.Helper()
	s.last++
	id := float64(s.last)
	frame, err := json.Marshal(map[string]any{"type": "request", "id": s.last, "method": method, "params": map[string]any{}})
	must(t, "write the request for "+method, err)
	_, err = s.stdin.Write(append(frame, '\n'))
	must(t, "send "+method, err)
	found, err := s.await(engineTimeout, func(f map[string]any) bool { return f["type"] == "response" && f["id"] == id })
	must(t, "the sidecar's answer to "+method, err)
	return found
}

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
		engine := installedEngine(t)

		s := startSidecar(t, engine)
		found := s.call(t, "doctor")
		if found["ok"] != true {
			t.Fatalf("the sidecar refused doctor: %s", errorCode(found))
		}
		body, _ := found["result"].(map[string]any)
		doctorAnswers(t, "sidecar", body)
		if found := s.call(t, "frobnicate"); found["ok"] == true || errorCode(found) == "" {
			t.Error("the sidecar did not refuse an unknown command with an error code")
		}
		must(t, "close the sidecar's input", s.stdin.Close())
		ended(t, s.child, "the sidecar's end of input", 5*time.Second)

		line := commandLine(t, engine, "doctor", "--input", "{}")
		if line.code != proc.Some(0) {
			t.Errorf("doctor ended with %v, not 0", line.code)
		}
		doctorAnswers(t, "command line", line.json)

		line = commandLine(t, engine, "frobnicate")
		if line.code != proc.Some(2) || errorCode(line.json) != "unknown_command" {
			t.Errorf("an unknown command ended with %v and code %q, not 2 and unknown_command", line.code, errorCode(line.json))
		}

		line = commandLine(t, engine, "contract")
		if line.code != proc.Some(0) {
			t.Errorf("contract ended with %v, not 0", line.code)
		}
		if line.json["schema"] != "rightkit-agent-tools/app-contract/1" || line.json["contract_version"] != float64(2) {
			t.Errorf("contract is %v version %v", line.json["schema"], line.json["contract_version"])
		}

		if line = commandLine(t, engine, "doctor", "--input", "{not json"); line.code != proc.Some(2) {
			t.Errorf("malformed input ended with %v, not 2", line.code)
		}
	})
}
