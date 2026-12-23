package journeys

import (
	"runtime"
	"testing"
	"time"

	"github.com/bogusyogi/rightkit/qa/go/vaultscreen"
)

// recorded is a test that notes a failure instead of ending the real one.
type recorded struct {
	testing.TB
	failed bool
}

func (r *recorded) Helper() {}

func (r *recorded) Fatalf(string, ...any) {
	r.failed = true
	runtime.Goexit()
}

// Needs no app: a condition that never comes true must fail the step that waits for it.
func TestAConditionThatNeverComesTrueFailsTheJourney(t *testing.T) {
	step := &recorded{TB: t}
	passed := false
	done := make(chan struct{})
	go func() {
		defer close(done)
		must(step, "never", vaultscreen.WaitUntil("never", 300*time.Millisecond, func() (bool, error) { return false, nil }))
		passed = true
	}()
	<-done
	if !step.failed || passed {
		t.Fatal("a condition that never came true did not fail the step")
	}
}
