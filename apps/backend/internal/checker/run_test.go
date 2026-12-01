package checker_test

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checker"
	"github.com/JakeConal/leetkob/backend/internal/checker/schema"
	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

func TestRunDeadlineWritesUnsurePairsWithoutDispatchingMoreWork(t *testing.T) {
	root := writeDataset(t, 4)
	output := filepath.Join(t.TempDir(), predictionsFile)
	ctx, cancel := context.WithDeadline(context.Background(), time.Now().Add(-time.Second))
	defer cancel()
	model := &fakeSemantic{}
	summary, err := checker.Run(ctx, checker.RunOptions{
		Root: root, Predictions: output, Engine: fakeEngine{referenceLine: 4}, Semantic: model,
	})
	if err != nil {
		t.Fatal(err)
	}
	predictions := readPredictions(t, output)
	if len(model.inputs) != 0 || len(predictions) != 4 || summary.UnsureCauses["run-timeout"] != 4 {
		t.Fatalf("model calls=%d, predictions=%+v, unsure causes=%v", len(model.inputs), predictions, summary.UnsureCauses)
	}
	for _, prediction := range predictions {
		if prediction.Verdict != schema.VerdictUnsure || len(prediction.Evidence) != 0 {
			t.Errorf("unfinished pair was decided: %+v", prediction)
		}
	}
}

const (
	stdSortCall     = "std::sort"
	predictionsFile = "predictions.jsonl"
)

// fakeEngine returns a fixed analyzer-result.v1 document per source marker.
// It never runs a process.
type fakeEngine struct {
	referenceLine int
}

func (f fakeEngine) Analyze(_ context.Context, source string) ([]byte, error) {
	if !strings.Contains(source, stdSortCall) {
		return []byte(`{"version":1,"status":"ok","references":[]}`), nil
	}
	reference := map[string]any{
		"kind": "call", "name": "sort", "qualifiedName": stdSortCall,
		"header": "algorithm", "resolved": true, "userDeclared": false,
		"line": f.referenceLine, "column": 3,
	}
	document, err := json.Marshal(map[string]any{
		"version": 1, "status": "ok", "references": []any{reference},
	})
	return document, err
}

func writeDataset(t *testing.T, sortLine int) string {
	t.Helper()
	root := t.TempDir()
	problem := filepath.Join(root, "problems", "p1")
	if err := os.MkdirAll(filepath.Join(problem, "solutions"), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	statement := "Implement merge sort.\n"
	if err := os.WriteFile(filepath.Join(problem, "statement.md"), []byte(statement), 0o644); err != nil {
		t.Fatalf("statement: %v", err)
	}
	constraints := `[
	  {"id":"C1","text":"Do not call ` + "`std::sort`" + `.","deduction":3},
	  {"id":"C2","text":"Implement merge sort.","deduction":4}
	]`
	if err := os.WriteFile(filepath.Join(problem, "constraints.json"), []byte(constraints), 0o644); err != nil {
		t.Fatalf("constraints: %v", err)
	}
	body := make([]string, 0, sortLine)
	for i := 2; i < sortLine-1; i++ {
		body = append(body, "// filler")
	}
	body = append(body, "  std::sort(values.begin(), values.end());")
	sortedSource := "#include <algorithm>\n#include <vector>\n" + strings.Join(body, "\n") + "\n"
	if err := os.WriteFile(filepath.Join(problem, "solutions", "a.cpp"), []byte(sortedSource), 0o644); err != nil {
		t.Fatalf("solution a: %v", err)
	}
	if err := os.WriteFile(filepath.Join(problem, "solutions", "b.cpp"), []byte("int main() { return 0; }\n"), 0o644); err != nil {
		t.Fatalf("solution b: %v", err)
	}
	// Labels, scorer and tests must never be read; invalid content proves it.
	if err := os.WriteFile(filepath.Join(root, "labels.json"), []byte("{ not json"), 0o644); err != nil {
		t.Fatalf("labels: %v", err)
	}
	if err := os.WriteFile(filepath.Join(root, "eval.mjs"), []byte("this is not javascript ("), 0o644); err != nil {
		t.Fatalf("eval: %v", err)
	}
	return root
}

func readPredictions(t *testing.T, path string) []schema.Prediction {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read predictions: %v", err)
	}
	return decodePredictions(t, string(raw))
}

func decodePredictions(t *testing.T, raw string) []schema.Prediction {
	t.Helper()
	var predictions []schema.Prediction
	for _, line := range strings.Split(strings.TrimSpace(raw), "\n") {
		if line == "" {
			continue
		}
		var prediction schema.Prediction
		if err := json.Unmarshal([]byte(line), &prediction); err != nil {
			t.Fatalf("parse prediction: %v", err)
		}
		if err := schema.ValidatePrediction(prediction); err != nil {
			t.Fatalf("invalid prediction %q: %v", line, err)
		}
		predictions = append(predictions, prediction)
	}
	return predictions
}

func TestRunDecidesBanListsAndWritesValidJSONL(t *testing.T) {
	root := writeDataset(t, 4)
	output := filepath.Join(t.TempDir(), predictionsFile)

	summary, err := checker.Run(context.Background(), checker.RunOptions{
		Root: root, Predictions: output, Engine: fakeEngine{referenceLine: 4},
	})
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if summary.Problems != 1 || summary.Solutions != 2 || summary.Constraints != 2 || summary.Predictions != 4 {
		t.Fatalf("summary = %+v", summary)
	}

	predictions := readPredictions(t, output)
	byKey := map[string]schema.Prediction{}
	for _, prediction := range predictions {
		byKey[prediction.Solution+"::"+prediction.Constraint] = prediction
	}

	violation := byKey["p1/a::C1"]
	if violation.Verdict != schema.VerdictViolation || len(violation.Evidence) != 1 ||
		violation.Evidence[0].Line != 4 || !strings.Contains(violation.Evidence[0].Text, "std::sort") {
		t.Fatalf("violation = %+v", violation)
	}
	if pass := byKey["p1/b::C1"]; pass.Verdict != schema.VerdictPass || len(pass.Evidence) != 0 {
		t.Fatalf("pass = %+v", pass)
	}
	for _, key := range []string{"p1/a::C2", "p1/b::C2"} {
		if semantic := byKey[key]; semantic.Verdict != schema.VerdictUnsure {
			t.Fatalf("%s semantic verdict = %s, want unsure", key, semantic.Verdict)
		}
	}
}

func TestRunWithoutAnalyzerNeverGuesses(t *testing.T) {
	root := writeDataset(t, 4)
	output := filepath.Join(t.TempDir(), predictionsFile)

	if _, err := checker.Run(context.Background(), checker.RunOptions{Root: root, Predictions: output, Engine: nil}); err != nil {
		t.Fatalf("run: %v", err)
	}
	for _, prediction := range readPredictions(t, output) {
		if prediction.Verdict != schema.VerdictUnsure {
			t.Fatalf("%s/%s = %s with no analyzer, want unsure", prediction.Solution, prediction.Constraint, prediction.Verdict)
		}
	}
}

func TestRunRejectsOversizedSource(t *testing.T) {
	root := writeDataset(t, 4)
	huge := filepath.Join(root, "problems", "p1", "solutions", "huge.cpp")
	if err := os.WriteFile(huge, []byte(strings.Repeat("a", 65537)), 0o644); err != nil {
		t.Fatalf("huge solution: %v", err)
	}
	output := filepath.Join(t.TempDir(), predictionsFile)
	if _, err := checker.Run(context.Background(), checker.RunOptions{
		Root: root, Predictions: output, Engine: fakeEngine{referenceLine: 4},
	}); err == nil {
		t.Fatal("expected an oversized-source error")
	}
}

func TestRunRequiresOptions(t *testing.T) {
	if _, err := checker.Run(context.Background(), checker.RunOptions{}); err == nil {
		t.Fatal("expected an error for missing options")
	}
}

// timeoutEngine reports a bounded provider timeout without any model call.
type timeoutEngine struct{}

func (timeoutEngine) Check(_ context.Context, in semantic.Input) (semantic.Result, error) {
	findings := make([]semantic.Finding, 0, len(in.Constraints))
	for _, constraint := range in.Constraints {
		findings = append(findings, semantic.Finding{
			ConstraintID: constraint.ID,
			Verdict:      semantic.VerdictUnsure,
			UnsureCause:  semantic.CauseTimeout,
		})
	}
	return semantic.Result{Findings: findings}, nil
}

// failingEngine proves an engine error is counted, never guessed.
type failingEngine struct{}

func (failingEngine) Check(context.Context, semantic.Input) (semantic.Result, error) {
	return semantic.Result{}, errors.New("provider down")
}

func TestRunCountsWhySemanticPairsStayUnsure(t *testing.T) {
	for name, engine := range map[string]checker.SemanticEngine{
		"timeout":      timeoutEngine{},
		"engine-error": failingEngine{},
	} {
		t.Run(name, func(t *testing.T) {
			root := writeDataset(t, 4)
			output := filepath.Join(t.TempDir(), predictionsFile)
			summary, err := checker.Run(context.Background(), checker.RunOptions{
				Root: root, Predictions: output, Engine: fakeEngine{referenceLine: 4}, Semantic: engine,
			})
			if err != nil {
				t.Fatalf("run: %v", err)
			}
			want := "provider-timeout"
			if name == "engine-error" {
				want = "engine-error"
			}
			if summary.UnsureCauses[want] != 2 {
				t.Fatalf("unsure causes = %+v, want %d %q", summary.UnsureCauses, 2, want)
			}
			if summary.UnsureCauses["hard-rule-unavailable"] != 0 {
				t.Fatalf("unexpected hard-rule cause: %+v", summary.UnsureCauses)
			}
		})
	}
}
