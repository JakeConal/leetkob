package sandbox

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"testing"
	"time"
)

type pa4CaseEvidence struct {
	Solution         string            `json:"solution"`
	SourceSHA256     string            `json:"sourceSha256"`
	CompileSucceeded bool              `json:"compileSucceeded"`
	CompileContainer string            `json:"compileContainer"`
	CompileDuration  time.Duration     `json:"compileDuration"`
	TestRuns         []pa4TestEvidence `json:"testRuns"`
}

type pa4TestEvidence struct {
	ID             string        `json:"id"`
	InputSHA256    string        `json:"inputSha256"`
	ExpectedSHA256 string        `json:"expectedOutputSha256"`
	ActualSHA256   string        `json:"actualOutputSha256"`
	ActualOutput   string        `json:"actualOutput"`
	Verdict        Verdict       `json:"verdict"`
	Container      string        `json:"container"`
	Duration       time.Duration `json:"duration"`
}

type pa4SandboxEvidence struct {
	SchemaVersion  string            `json:"schemaVersion"`
	Image          string            `json:"image"`
	SourceRevision string            `json:"sourceRevision,omitempty"`
	TestSourceHash string            `json:"testSourceSha256"`
	VerifiedAt     time.Time         `json:"verifiedAt"`
	Isolation      pa4IsolationProof `json:"isolation"`
	Cases          []pa4CaseEvidence `json:"cases"`
}

type pa4IsolationProof struct {
	Network              string   `json:"network"`
	ContainerUser        string   `json:"containerUser"`
	HostBindMounts       []string `json:"hostBindMounts"`
	TrustedLabelsMounted bool     `json:"trustedLabelsMounted"`
	MarkingKeysInEnv     bool     `json:"markingKeysInEnvironment"`
}

func TestPA4SemanticCasesCompileAndPassInQualifiedSandbox(t *testing.T) {
	requireDocker(t)
	controller := testController(t)
	isolation := assertPA4ContainerPolicy(t, controller)
	root := pa4CasesRoot(t)
	problem := filepath.Join(root, "problems", "array-sum")

	solutionDir := filepath.Join(problem, "solutions")
	solutions, err := filepath.Glob(filepath.Join(solutionDir, "*.cpp"))
	if err != nil {
		t.Fatalf("list PA4 solutions: %v", err)
	}
	sort.Strings(solutions)
	if len(solutions) != 5 {
		t.Fatalf("PA4 solution count = %d, want 5", len(solutions))
	}

	inputs, err := filepath.Glob(filepath.Join(problem, "tests", "*.in"))
	if err != nil {
		t.Fatalf("list PA4 inputs: %v", err)
	}
	sort.Strings(inputs)
	if len(inputs) < 2 {
		t.Fatalf("PA4 test input count = %d, want at least 2", len(inputs))
	}

	tests := make([]TestCase, 0, len(inputs))
	inputHashes := make(map[string]string, len(inputs))
	expectedOutputs := make(map[string][]byte, len(inputs))
	expectedHashes := make(map[string]string, len(inputs))
	for _, inputPath := range inputs {
		id := strings.TrimSuffix(filepath.Base(inputPath), filepath.Ext(inputPath))
		input, err := os.ReadFile(inputPath)
		if err != nil {
			t.Fatalf("read PA4 input %s: %v", inputPath, err)
		}
		expectedPath := filepath.Join(filepath.Dir(inputPath), id+".out")
		expected, err := os.ReadFile(expectedPath)
		if err != nil {
			t.Fatalf("read PA4 expected output %s: %v", expectedPath, err)
		}
		tests = append(tests, TestCase{ID: id, Stdin: input})
		inputHashes[id] = sha256Hex(input)
		expectedOutputs[id] = expected
		expectedHashes[id] = sha256Hex(expected)
	}

	evidence := pa4SandboxEvidence{
		SchemaVersion:  "pa4-sandbox-evidence.v1",
		Image:          controller.Config().Image,
		TestSourceHash: pa4TestSourceHash(t),
		VerifiedAt:     time.Now().UTC(),
		Isolation:      isolation,
		Cases:          make([]pa4CaseEvidence, 0, len(solutions)),
	}
	if revision := strings.TrimSpace(os.Getenv("PA4_CASE_SOURCE_REVISION")); revision != "" {
		evidence.SourceRevision = revision
	}

	for _, sourcePath := range solutions {
		source, err := os.ReadFile(sourcePath)
		if err != nil {
			t.Fatalf("read PA4 source %s: %v", sourcePath, err)
		}
		result := judge(t, controller, JudgeRequest{
			Source:     source,
			CPUSeconds: 2,
			Tests:      tests,
		})
		name := filepath.Base(sourcePath)
		if !result.Compile.Succeeded {
			t.Fatalf("%s did not compile in the isolated image: %s", name, result.Compile.Stderr)
		}
		if result.Verdict != VerdictRan {
			t.Fatalf("%s aggregate verdict = %s, want RAN", name, result.Verdict)
		}
		if len(result.Tests) != len(tests) {
			t.Fatalf("%s test result count = %d, want %d", name, len(result.Tests), len(tests))
		}

		caseEvidence := pa4CaseEvidence{
			Solution:         name,
			SourceSHA256:     sha256Hex(source),
			CompileSucceeded: result.Compile.Succeeded,
			CompileContainer: result.Compile.Container,
			CompileDuration:  result.Compile.Duration,
			TestRuns:         make([]pa4TestEvidence, 0, len(result.Tests)),
		}
		assertContainerGone(t, result.Compile.Container)

		for i, testResult := range result.Tests {
			testCase := tests[i]
			if testResult.ID != testCase.ID {
				t.Fatalf("%s test[%d] ID = %q, want %q", name, i, testResult.ID, testCase.ID)
			}
			if testResult.Verdict != VerdictRan {
				t.Fatalf("%s test %s verdict = %s, want RAN: %s",
					name, testResult.ID, testResult.Verdict, testResult.Stderr)
			}
			expected := strings.Fields(string(expectedOutputs[testResult.ID]))
			if !equalTokens(testResult.Tokens, expected) {
				t.Fatalf("%s test %s tokens = %q, want %q",
					name, testResult.ID, testResult.Tokens, expected)
			}
			assertContainerGone(t, testResult.Container)
			caseEvidence.TestRuns = append(caseEvidence.TestRuns, pa4TestEvidence{
				ID:             testResult.ID,
				InputSHA256:    inputHashes[testResult.ID],
				ExpectedSHA256: expectedHashes[testResult.ID],
				ActualSHA256:   sha256Hex([]byte(testResult.Stdout)),
				ActualOutput:   testResult.Stdout,
				Verdict:        testResult.Verdict,
				Container:      testResult.Container,
				Duration:       testResult.Duration,
			})
		}
		evidence.Cases = append(evidence.Cases, caseEvidence)
	}

	encoded, err := json.MarshalIndent(evidence, "", "  ")
	if err != nil {
		t.Fatalf("marshal PA4 sandbox evidence: %v", err)
	}
	t.Logf("PA4 isolated acceptance evidence: %s", encoded)
	if path := strings.TrimSpace(os.Getenv("PA4_CASE_EVIDENCE_PATH")); path != "" {
		if err := os.WriteFile(path, append(encoded, '\n'), 0o600); err != nil {
			t.Fatalf("write PA4 sandbox evidence %s: %v", path, err)
		}
	}
}

func assertPA4ContainerPolicy(t *testing.T, controller *Controller) pa4IsolationProof {
	t.Helper()

	proof := pa4IsolationProof{
		Network:              "none",
		ContainerUser:        sandboxUser,
		HostBindMounts:       []string{workDirInContainer},
		TrustedLabelsMounted: false,
		MarkingKeysInEnv:     false,
	}
	for _, phase := range []phase{phaseCompile, phaseRun} {
		workDir := filepath.Join(string(filepath.Separator), "pa4-case-proof", string(phase))
		args := controller.containerArgs(runSpec{
			phase:        phase,
			name:         "pa4-policy-proof",
			workDir:      workDir,
			readOnlyWork: phase == phaseRun,
			command:      []string{"true"},
			timeout:      time.Second,
			memoryBytes:  64 << 20,
			cpus:         1,
		})
		if value := pa4ContainerFlagValue(args, "--network"); value != "none" {
			t.Fatalf("%s network = %q, want none", phase, value)
		}
		if value := pa4ContainerFlagValue(args, "--user"); value != sandboxUser {
			t.Fatalf("%s user = %q, want %q", phase, value, sandboxUser)
		}
		if value := pa4ContainerFlagValue(args, "--cap-drop"); value != "ALL" {
			t.Fatalf("%s capabilities = %q, want all dropped", phase, value)
		}
		if !pa4HasContainerFlag(args, "--read-only") || pa4ContainerFlagValue(args, "--security-opt") != "no-new-privileges:true" {
			t.Fatalf("%s container omitted immutable-root or no-new-privileges control", phase)
		}
		if pa4ContainerFlagValue(args, "--memory") == "" || pa4ContainerFlagValue(args, "--memory") != pa4ContainerFlagValue(args, "--memory-swap") {
			t.Fatalf("%s container memory and swap ceilings are missing or unequal", phase)
		}
		mountCount := 0
		for i, arg := range args {
			if arg != "--mount" {
				continue
			}
			mountCount++
			want := "type=bind,src=" + workDir + ",dst=" + workDirInContainer
			if phase == phaseRun {
				want += ",readonly"
			}
			if i+1 >= len(args) {
				t.Fatalf("%s bind mount option has no value", phase)
			}
			if args[i+1] != want {
				t.Fatalf("%s bind mount = %q, want only disposable workdir %q", phase, args[i+1], want)
			}
		}
		if mountCount != 1 {
			t.Fatalf("%s host bind mount count = %d, want 1", phase, mountCount)
		}
		envCount := 0
		for i, arg := range args {
			if arg != "--env" {
				continue
			}
			envCount++
			if i+1 >= len(args) {
				t.Fatalf("%s environment option has no value", phase)
			}
			if args[i+1] != "HOME=/tmp" && args[i+1] != "TMPDIR=/tmp" {
				t.Fatalf("%s container has non-allowlisted environment entry %q", phase, args[i+1])
			}
		}
		if envCount != 2 {
			t.Fatalf("%s environment entry count = %d, want only HOME and TMPDIR", phase, envCount)
		}
		for _, arg := range args {
			if strings.Contains(strings.ToLower(arg), "labels.jsonl") ||
				strings.Contains(strings.ToLower(arg), "marking.env") {
				t.Fatalf("%s container args expose trusted data path %q", phase, arg)
			}
		}
	}
	return proof
}

func pa4ContainerFlagValue(args []string, flag string) string {
	for i, arg := range args {
		if arg == flag && i+1 < len(args) {
			return args[i+1]
		}
	}
	return ""
}

func pa4HasContainerFlag(args []string, flag string) bool {
	for _, arg := range args {
		if arg == flag {
			return true
		}
	}
	return false
}

func pa4CasesRoot(t *testing.T) string {
	t.Helper()
	_, thisFile, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("could not locate sandbox test source")
	}
	root := filepath.Clean(filepath.Join(filepath.Dir(thisFile), "../../../../evaluation/pa4-cases"))
	if _, err := os.Stat(root); err != nil {
		t.Fatalf("PA4 case dataset is unavailable at %s: %v", root, err)
	}
	return root
}

func pa4TestSourceHash(t *testing.T) string {
	t.Helper()
	_, thisFile, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("could not locate sandbox test source")
	}
	source, err := os.ReadFile(thisFile)
	if err != nil {
		t.Fatalf("read sandbox test source %s: %v", thisFile, err)
	}
	return sha256Hex(source)
}

func sha256Hex(data []byte) string {
	digest := sha256.Sum256(data)
	return hex.EncodeToString(digest[:])
}

func equalTokens(left, right []string) bool {
	if len(left) != len(right) {
		return false
	}
	for i := range left {
		if left[i] != right[i] {
			return false
		}
	}
	return true
}
