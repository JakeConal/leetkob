package sandbox

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestAttachDrainsBothStreamsBeforeWait(t *testing.T) {
	// A trusted CLI stub exits before its last output reaches the readers.
	// The delayed writer owns only its inherited pipes. No Docker daemon or student code.
	stub := filepath.Join(t.TempDir(), "emit")
	if err := os.WriteFile(stub, []byte("#!/bin/sh\n(sleep 0.1; printf result; printf warning >&2) &\n"), 0700); err != nil {
		t.Fatal(err)
	}
	c := Controller{Docker: stub}
	stdout, stderr, wall, limited, err := c.attach(t.Context(), "fixture", 5*time.Second, 13, nil)
	if err != nil || wall || limited || string(stdout) != "result" || string(stderr) != "warning" {
		t.Fatalf("stdout=%q stderr=%q wall=%t limited=%t err=%v", stdout, stderr, wall, limited, err)
	}
}
