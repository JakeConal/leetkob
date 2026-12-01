package checker_test

import (
	"archive/tar"
	"bytes"
	"context"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checker/schema"
)

// TestMarkingImageProxyAndOffline qualifies the production image on an
// unfamiliar, synthetic dataset. The Docker network has no external egress.
func TestMarkingImageProxyAndOffline(t *testing.T) {
	if os.Getenv("LEETKOB_MARKING_IMAGE_TEST") != "1" {
		t.Skip("set LEETKOB_MARKING_IMAGE_TEST=1 to qualify the marking image")
	}
	docker := os.Getenv("LEETKOB_MARKING_DOCKER")
	if docker == "" {
		var err error
		docker, err = exec.LookPath("docker")
		if err != nil {
			t.Fatal("Docker is required for explicit marking image qualification")
		}
	}
	if !filepath.IsAbs(docker) {
		t.Fatal("use an absolute Docker executable path")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Minute)
	defer cancel()
	runDocker := func(stdin io.Reader, args ...string) string {
		t.Helper()
		cmd := exec.CommandContext(ctx, docker, args...)
		cmd.Stdin = stdin
		output, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("docker %s: %v\n%s", args[0], err, output)
		}
		return strings.TrimSpace(string(output))
	}
	run := func(args ...string) string {
		t.Helper()
		return runDocker(nil, args...)
	}
	cleanup := func(args ...string) {
		t.Helper()
		cleanupCtx, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		if output, err := exec.CommandContext(cleanupCtx, docker, args...).CombinedOutput(); err != nil {
			t.Errorf("cleanup docker %s: %v\n%s", args[0], err, output)
		}
	}

	backend, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	tag := "leetkob-checker:marking-qualification"
	run("build", "-q", "-f", filepath.Join(backend, "checker", "Dockerfile"), "-t", tag, backend)
	t.Logf("image=%s engine=%s", run("image", "inspect", "--format", "{{.Id}}", tag),
		run("info", "--format", "{{.ServerVersion}} {{.KernelVersion}}"))

	name := "leetkob-marking-" + randomMarker(t)
	volume := name + "-files"
	run("volume", "create", volume)
	defer cleanup("volume", "rm", volume)
	mount := func(subdir, destination string, readOnly bool) string {
		option := "type=volume,src=" + volume + ",dst=" + destination + ",volume-nocopy"
		if subdir != "" {
			option += ",volume-subpath=" + subdir
		}
		if readOnly {
			option += ",readonly"
		}
		return option
	}
	// Seed only synthetic test files into a private Linux volume. The checker
	// gets the input read-only and can write only its own per-run output.
	const seedVolume = `umask 077
tar --no-same-owner --no-same-permissions -xf - -C /fixture
mkdir /fixture/ca /fixture/offline /fixture/proxied /fixture/bypass
chmod 0500 /fixture/bin/proxy-fixture
chown -R 65534:65534 /fixture/data /fixture/bin /fixture/ca /fixture/offline /fixture/proxied /fixture/bypass`
	runDocker(markingFixtureArchive(t, ctx), "run", "--rm", "-i", "--network", "none", "--read-only",
		"--cap-drop", "ALL", "--cap-add", "CHOWN", "--security-opt", "no-new-privileges", "--user", "0:0",
		"--mount", mount("", "/fixture", false), "--entrypoint", "/bin/sh", tag, "-ec", seedVolume)

	base := []string{"run", "--rm", "--read-only", "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m",
		"--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "64",
		"--memory", "512m", "--memory-swap", "512m", "--user", "65534:65534"}
	readArtifact := func(subdir, filename string) string {
		t.Helper()
		args := append(append([]string{}, base...), "--network", "none", "--mount", mount(subdir, "/out", true),
			"--entrypoint", "/bin/cat", tag, "/out/"+filename)
		return run(args...)
	}
	runImage := func(network, out string, extra ...string) []schema.Prediction {
		t.Helper()
		args := append(append([]string{}, base...), "--network", network,
			"--mount", mount("data", "/data", true), "--mount", mount(out, "/out", false), "-e", "RUN_TIMEOUT_SECONDS=20")
		args = append(args, extra...)
		started := time.Now()
		output := run(append(args, tag, "--data", "/data", "--predictions", "/out/predictions.jsonl")...)
		t.Logf("network=%s elapsed=%s\n%s", network, time.Since(started).Round(time.Millisecond), output)
		return decodePredictions(t, readArtifact(out, predictionsFile))
	}
	offline := runImage("none", "offline", "-e", "MODEL_OFF=1")
	assertMarkingPredictions(t, offline, schema.VerdictUnsure)

	network := name
	run("network", "create", "--internal", network)
	defer cleanup("network", "rm", network)
	fixture := network + "-proxy"
	run("run", "-d", "--name", fixture, "--network", network, "--network-alias", "marker-proxy",
		"--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", "65534:65534",
		"--mount", mount("bin", "/fixture-bin", true), "--mount", mount("ca", "/fixture-out", false),
		"-e", "LEETKOB_MARKING_PROXY_FIXTURE=1", "--entrypoint", "/fixture-bin/proxy-fixture", tag,
		"-test.run=^TestMarkingProxyFixtureProcess$")
	defer cleanup("rm", "-f", fixture)
	for deadline := time.Now().Add(10 * time.Second); ; {
		if strings.Contains(run("logs", fixture), "fixture-ready") {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("synthetic model proxy did not start")
		}
		time.Sleep(150 * time.Millisecond)
	}

	modelArgs := []string{"-e", "MODEL_OFF=0", "-e", "MODEL_URL=https://" + markingHost + "/v1/chat/completions",
		"-e", "MODEL_NAME=synthetic-fixture", "-e", "MODEL_TOKEN=" + markingFakeToken,
		"-e", "MODEL_TIMEOUT_SECONDS=3",
		"-e", "MODEL_INPUT_MICRO_USD_PER_TOKEN=1", "-e", "MODEL_OUTPUT_MICRO_USD_PER_TOKEN=1",
		"-e", "MODEL_CALL_LOG=/out/calls.jsonl", "-e", "HTTPS_PROXY=http://marker-proxy:8080",
		"--mount", mount("ca", "/fixture-out", true), "-e", "SSL_CERT_FILE=/fixture-out/model-ca.pem"}
	online := runImage(network, "proxied", modelArgs...)
	assertMarkingPredictions(t, online, schema.VerdictPass)
	bypassDenied := runImage(network, "bypass", append(modelArgs, "-e", "NO_PROXY="+markingHost)...)
	assertMarkingPredictions(t, bypassDenied, schema.VerdictUnsure)
	if log := readArtifact("bypass", "calls.jsonl"); !strings.Contains(log, "marking proxy required") {
		t.Fatalf("NO_PROXY must refuse a direct connection: %s", log)
	}
	trace := run("logs", fixture)
	if strings.Count(trace, "CONNECT "+markingHost+":443") != 1 ||
		strings.Count(trace, "synthetic-model-request") != 1 || strings.Contains(trace, "blocked-proxy-request") {
		t.Fatalf("expected one allowed tunnel, one synthetic model request and no other destinations:\n%s", trace)
	}
	t.Logf("proxy trace:\n%s", trace)
}

func markingFixtureArchive(t *testing.T, ctx context.Context) io.Reader {
	t.Helper()
	root := t.TempDir()
	writeMarkingDataset(t, filepath.Join(root, "data"))
	bin := filepath.Join(root, "bin")
	if err := os.Mkdir(bin, 0o700); err != nil {
		t.Fatal(err)
	}
	goBinary := filepath.Join(runtime.GOROOT(), "bin", "go")
	if runtime.GOOS == "windows" {
		goBinary += ".exe"
	}
	build := exec.CommandContext(ctx, goBinary, "test", "-c", "-o", filepath.Join(bin, "proxy-fixture"), ".")
	build.Env = append(os.Environ(), "GOOS=linux", "CGO_ENABLED=0")
	if output, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build local proxy fixture: %v\n%s", err, output)
	}
	var archive bytes.Buffer
	writer := tar.NewWriter(&archive)
	if err := writer.AddFS(os.DirFS(root)); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return &archive
}

func writeMarkingDataset(t *testing.T, root string) {
	t.Helper()
	problem := filepath.Join(root, "problems", "unfamiliar-readings")
	solutions := filepath.Join(problem, "solutions")
	if err := os.MkdirAll(solutions, 0o700); err != nil {
		t.Fatal(err)
	}
	for path, content := range map[string]string{
		filepath.Join(problem, "statement.md"): "Report the total of two sensor readings using a loop.",
		filepath.Join(problem, "constraints.json"): `[
			{"id":"C1","text":"Do not call \u0060std::sort\u0060."},
			{"id":"C2","text":"Use a loop to total the two sensor readings."}
		]`,
		filepath.Join(solutions, "reading.cpp"): "#include <algorithm>\nint main() {\n  int readings[] = {2, 1};\n  std::sort(readings, readings + 2);\n  int total = 0;\n  for (int reading : readings) total += reading;\n  return total;\n}\n",
	} {
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
}

func assertMarkingPredictions(t *testing.T, got []schema.Prediction, semanticVerdict schema.Verdict) {
	t.Helper()
	if len(got) != 2 {
		t.Fatalf("want exactly two valid JSONL pairs, got %+v", got)
	}
	const solution = "unfamiliar-readings/reading"
	hard, semanticPair := got[0], got[1]
	if hard.Solution != solution || hard.Constraint != "C1" || hard.Verdict != schema.VerdictViolation ||
		len(hard.Evidence) != 1 || hard.Evidence[0].Line != 4 ||
		hard.Evidence[0].Text != "  std::sort(readings, readings + 2);" {
		t.Fatalf("hard rule has wrong verdict or evidence: %+v", hard)
	}
	if semanticPair.Solution != solution || semanticPair.Constraint != "C2" ||
		semanticPair.Verdict != semanticVerdict || len(semanticPair.Evidence) != 0 {
		t.Fatalf("semantic pair = %+v, want %s with no evidence", semanticPair, semanticVerdict)
	}
}
