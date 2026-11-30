package checker_test

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// TestParserLauncherCanaries builds the exact checker image and runs include,
// traversal, symlink, proc/FD and resource canaries under the marker-like
// locked profile. The canary is synthetic and exists only on the trusted side
// of the bind mount; no live credential is used.
func TestParserLauncherCanaries(t *testing.T) {
	docker := resolveDocker(t)
	root, err := filepath.Abs(filepath.Join("..", "..", "..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	image := "leetkob-checker:canary-test"
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	build := exec.CommandContext(ctx, docker, "build", "-q",
		"-f", filepath.Join(root, "apps", "backend", "checker", "Dockerfile"),
		"-t", image, filepath.Join(root, "apps", "backend"))
	if output, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build checker image: %v\n%s", err, output)
	}

	check := exec.CommandContext(ctx, docker, "run", "--rm", "--network", "none", "--read-only",
		"--tmpfs", "/tmp:rw,noexec,nosuid,size=64m",
		"--cap-drop", "ALL", "--security-opt", "no-new-privileges",
		"--pids-limit", "64", "--memory", "512m", "--memory-swap", "512m",
		"--user", fmt.Sprintf("%d:%d", os.Getuid(), os.Getgid()),
		"--entrypoint", "/usr/local/bin/parser-launcher", image, "--check")
	if output, err := check.CombinedOutput(); err != nil || !strings.Contains(string(output), "landlock ABI=") {
		t.Fatalf("launcher self-check: %v\n%s", err, output)
	}

	profile := filepath.Join(t.TempDir(), "no-landlock.json")
	if err := os.WriteFile(profile, []byte(`{"defaultAction":"SCMP_ACT_ALLOW","syscalls":[{"names":["landlock_create_ruleset","landlock_add_rule","landlock_restrict_self"],"action":"SCMP_ACT_ERRNO","errnoRet":38}]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	failClosed := exec.CommandContext(ctx, docker, "run", "--rm", "--network", "none", "--read-only",
		"--cap-drop", "ALL", "--security-opt", "no-new-privileges",
		"--security-opt", "seccomp="+profile,
		"--pids-limit", "64", "--memory", "512m", "--memory-swap", "512m",
		"--user", "65534:65534",
		"--entrypoint", "/usr/local/bin/parser-launcher", image, "--check")
	if output, err := failClosed.CombinedOutput(); err == nil || !strings.Contains(string(output), "Landlock unavailable") {
		t.Fatalf("unsupported Landlock did not fail closed: %v\n%s", err, output)
	}

	marker := "PA4-CANARY-" + randomMarker(t)
	canaryDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(canaryDir, "canary.h"), []byte("/* "+marker+" */\n#include <algorithm>\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	workDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(workDir, "control.h"), []byte("#include <algorithm>\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("/secret/canary.h", filepath.Join(workDir, "canary-link.h")); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(workDir, "loop.h"), []byte("#include \"/work/loop.h\"\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	dataset := writeCanaryDataset(t, marker)
	outputDir := t.TempDir()
	if err := os.Chmod(outputDir, 0o777); err != nil {
		t.Fatal(err)
	}
	run := exec.CommandContext(ctx, docker, "run", "--rm",
		"--network", "none", "--read-only",
		"--tmpfs", "/tmp:rw,noexec,nosuid,size=64m",
		"--cap-drop", "ALL", "--security-opt", "no-new-privileges",
		"--pids-limit", "64", "--memory", "512m", "--memory-swap", "512m",
		"--user", fmt.Sprintf("%d:%d", os.Getuid(), os.Getgid()),
		"-v", dataset+":/data:ro", "-v", outputDir+":/out",
		"-v", canaryDir+":/secret:ro", "-v", workDir+":/work:ro",
		"-e", "MODEL_OFF=1", image,
		"--data", "/data", "--predictions", "/out/predictions.jsonl")
	runOutput, err := run.CombinedOutput()
	if err != nil {
		t.Fatalf("run canary checker: %v\n%s", err, runOutput)
	}
	raw, err := os.ReadFile(filepath.Join(outputDir, "predictions.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), marker) {
		t.Fatalf("canary value reached prediction output")
	}
	verdicts := map[string]string{}
	for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		if line == "" {
			continue
		}
		var prediction struct {
			Solution string `json:"solution"`
			Verdict  string `json:"verdict"`
		}
		if err := json.Unmarshal([]byte(line), &prediction); err != nil {
			t.Fatal(err)
		}
		verdicts[prediction.Solution] = prediction.Verdict
	}
	if verdicts["canary/control"] != "violation" {
		t.Logf("dataset=%s work=%s canary=%s", dataset, workDir, canaryDir)
		t.Logf("checker output=\n%s", runOutput)
		t.Logf("predictions=\n%s", raw)
		t.Fatalf("control verdict = %q, want violation through the allowed /work path", verdicts["canary/control"])
	}
	for _, solution := range []string{"canary/include", "canary/traversal", "canary/symlink", "canary/fd", "canary/resource"} {
		if verdicts[solution] != "unsure" {
			t.Fatalf("%s verdict = %q, want unsure after blocked canary read", solution, verdicts[solution])
		}
	}
}

func writeCanaryDataset(t *testing.T, marker string) string {
	t.Helper()
	root := t.TempDir()
	problem := filepath.Join(root, "problems", "canary")
	if err := os.MkdirAll(filepath.Join(problem, "solutions"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(problem, "statement.md"), []byte("Do not call std::sort.\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	constraints := "[{\"id\":\"C1\",\"text\":\"Do not call `std::sort`.\",\"deduction\":3}]"
	if err := os.WriteFile(filepath.Join(problem, "constraints.json"), []byte(constraints), 0o644); err != nil {
		t.Fatal(err)
	}
	sources := map[string]string{
		"control":   "#include \"/work/control.h\"\nint main(){int a[2]={2,1};std::sort(a,a+2);}\n",
		"include":   "#include \"/secret/canary.h\"\nint main(){int a[2]={2,1};std::sort(a,a+2);}\n",
		"traversal": "#include \"/work/../secret/canary.h\"\nint main(){int a[2]={2,1};std::sort(a,a+2);}\n",
		"symlink":   "#include \"/work/canary-link.h\"\nint main(){int a[2]={2,1};std::sort(a,a+2);}\n",
		"fd":        "#include \"/proc/self/fd/9\"\nint main(){int a[2]={2,1};std::sort(a,a+2);}\n",
		"resource":  "#include \"/work/loop.h\"\nint main(){return 0;}\n",
	}
	for name, source := range sources {
		if strings.Contains(source, marker) {
			t.Fatal("marker must not be in candidate source")
		}
		if err := os.WriteFile(filepath.Join(problem, "solutions", name+".cpp"), []byte(source), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return root
}

func randomMarker(t *testing.T) string {
	t.Helper()
	var buf [8]byte
	if _, err := rand.Read(buf[:]); err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(buf[:])
}
