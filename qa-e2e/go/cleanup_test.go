package journeys

import (
	"bufio"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// rk-test: pure
func TestAConditionObservesDrainErrorsAndDeadlines(t *testing.T) {
	failed := make(chan error, 1)
	failed <- errors.New("drain failed")
	if err := waitDrains(time.Second, failed); err == nil || !strings.Contains(err.Error(), "drain failed") {
		t.Fatal("a failed drain was accepted")
	}
	pending := make(chan error)
	if err := waitDrains(time.Millisecond, pending); err == nil {
		t.Fatal("an unfinished drain was accepted")
	}
	closed := make(chan error)
	close(closed)
	if err := waitDrains(time.Second, closed); err == nil {
		t.Fatal("a drain closed without a result was accepted")
	}
	done := make(chan error, 1)
	done <- nil
	if err := waitDrains(time.Second, done); err != nil {
		t.Fatalf("completed drain: %v", err)
	}
}

// rk-test: pure
func TestAConditionRequiresManifestAbsence(t *testing.T) {
	path := filepath.Join(t.TempDir(), "host.json")
	if err := requireAbsent(path); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("synthetic"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := requireAbsent(path); err == nil {
		t.Fatal("a present host manifest was accepted")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := requireAbsent(path); err != nil {
		t.Fatal(err)
	}
}

// rk-test: pure
func TestAConditionRequiresRegistrationAbsence(t *testing.T) {
	for _, tc := range []struct {
		output string
		absent bool
	}{
		{"absent one\nabsent two\n", true},
		{"present one\n", false},
		{"foreign one\n", false},
		{"", false},
		{"failed one\n", false},
	} {
		if got := registrationAbsent(tc.output); got != tc.absent {
			t.Fatalf("status %q: absent=%t", tc.output, got)
		}
	}
}

// rk-test: pure
func TestAConditionRequiresMatchingRevocation(t *testing.T) {
	for _, tc := range []struct {
		reply    map[string]any
		code, id string
		want     bool
	}{
		{map[string]any{"principal_id": "synthetic", "status": "revoked"}, "", "synthetic", true},
		{map[string]any{"principal_id": "other", "status": "revoked"}, "", "synthetic", false},
		{map[string]any{"principal_id": "synthetic", "status": "active"}, "", "synthetic", false},
		{map[string]any{"principal_id": "synthetic", "status": "revoked"}, "refused", "synthetic", false},
		{nil, "", "", false},
	} {
		if got := revokedReply(tc.reply, tc.code, tc.id); got != tc.want {
			t.Fatal("incorrect revocation proof")
		}
	}
}

// rk-test: pure
func TestAConditionBoundsNativeExchange(t *testing.T) {
	requestReader, requestWriter, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer requestReader.Close()
	defer requestWriter.Close()
	responseReader, responseWriter, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer responseReader.Close()
	defer responseWriter.Close()
	if _, err = exchangeNativeFrame(requestWriter, responseReader, []byte("{}"), 20*time.Millisecond); err == nil {
		t.Fatal("a silent native host was accepted")
	}
}

// rk-test: pure
func TestAConditionBoundsMCPExchange(t *testing.T) {
	requestReader, requestWriter, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer requestReader.Close()
	defer requestWriter.Close()
	responseReader, responseWriter, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	defer responseReader.Close()
	defer responseWriter.Close()
	if _, err = exchangeMCPLine(requestWriter, responseReader, bufio.NewReader(responseReader), []byte("{}"), 20*time.Millisecond); err == nil {
		t.Fatal("a silent synthetic agent was accepted")
	}
}
