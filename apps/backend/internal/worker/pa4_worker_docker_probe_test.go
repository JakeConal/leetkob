package worker

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/analyzer"
)

func TestPA4WorkerDockerProbe(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	if err := analyzer.CheckDocker(ctx); err != nil {
		t.Skipf("Docker unavailable: %v", err)
	}
	dockerBinary := "/usr/bin/docker"
	if _, err := os.Stat(dockerBinary); err != nil {
		dockerBinary = "/usr/local/bin/docker"
	}
	if _, err := os.Stat(dockerBinary); err != nil {
		t.Skipf("docker CLI unavailable: %v", err)
	}
	if err := exec.CommandContext(ctx, dockerBinary, "image", "inspect", analyzer.DefaultImage).Run(); err != nil {
		t.Fatalf("analyzer image %q not built: %v", analyzer.DefaultImage, err)
	}

	binary := filepath.Join(t.TempDir(), "analyze-isolated")
	goBinary := filepath.Join(runtime.GOROOT(), "bin", "go")
	if runtime.GOOS == "windows" {
		goBinary += ".exe"
	}
	build := exec.CommandContext(ctx, goBinary, "build", "-o", binary, "../../cmd/analyze-isolated")
	if output, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build analyze-isolated: %v: %s", err, output)
	}
	t.Setenv("MODEL_OFF", "1")
	t.Setenv(EnvAnalyzer, binary)
	t.Setenv("PA4_SYNTHETIC_HOST_CANARY", "not-a-secret-pa4-canary")
	options := CheckOptionsFromEnv(nil)
	if options.Analyzer == nil || !options.ModelOff || options.Semantic != nil {
		t.Fatalf("worker options = %+v, want isolated analyzer and offline semantic mode", options)
	}
	pipeline := NewPipeline(options)

	trapSource := "#include <algorithm>\n#include <vector>\nint main() {\n  std::vector<int> values{2, 1};\n  std::sort(values.begin(), values.end());\n}\n"
	trap := pa4ProbeInput(trapSource)
	outcome, err := pipeline.Check(ctx, trap)
	if err != nil {
		t.Fatalf("worker hard-rule probe: %v", err)
	}
	if len(outcome.Findings) != 1 || outcome.Findings[0].Verdict != "violation" ||
		len(outcome.Findings[0].Evidence) != 1 || outcome.Findings[0].Evidence[0].Line != 5 {
		t.Fatalf("worker hard-rule finding = %+v, want violation on original line 5", outcome.Findings)
	}

	hostHeader := filepath.Join(t.TempDir(), "pa4-synthetic-canary.hpp")
	if err := os.WriteFile(hostHeader, []byte("int pa4_synthetic_host_canary = 271828;\n"), 0o600); err != nil {
		t.Fatalf("write synthetic host header: %v", err)
	}
	canarySource := "#include \"" + hostHeader + "\"\nint main() { return 0; }\n"
	canary, err := pipeline.Check(ctx, pa4ProbeInput(canarySource))
	if err != nil {
		t.Fatalf("worker include-canary probe: %v", err)
	}
	if len(canary.Findings) != 1 || canary.Findings[0].Verdict != "unsure" ||
		len(canary.Findings[0].Evidence) != 0 {
		t.Fatalf("host include canary finding = %+v, want evidence-free unsure", canary.Findings)
	}
	report := fmt.Sprintf("%+v", canary.Findings)
	if strings.Contains(report, "271828") ||
		strings.Contains(report, "not-a-secret-pa4-canary") ||
		strings.Contains(report, hostHeader) {
		t.Fatal("synthetic host canary appeared in the worker finding")
	}
}

func pa4ProbeInput(source string) postgres.CheckInput {
	return postgres.CheckInput{
		SubmissionID: "pa4-worker-probe",
		LabID:        "pa4-worker-probe",
		Statement:    "Inspect source for the configured standard-library call.",
		Source:       source,
		SourceSHA256: "synthetic",
		Generation:   1,
		Revision:     1,
		Counted:      true,
		State:        "judged",
		Verdict:      "AC",
		Constraints: []postgres.CheckConstraint{{
			ID: "C1", Text: "Do not call `std::sort`.", DeductionCents: 100, Revision: 1,
		}},
	}
}
