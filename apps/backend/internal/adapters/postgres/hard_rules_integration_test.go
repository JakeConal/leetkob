package postgres

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/judge"
	"github.com/JakeConal/leetkob/backend/internal/labs"
	"github.com/JakeConal/leetkob/backend/internal/sandbox"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

// Exercise D1 through the same sandbox and restricted database role as the worker.
// No semantic checker is configured: a fallthrough must fail the job.
func TestIsolatedHardRuleRouting(t *testing.T) {
	ctx := t.Context()
	owner, dsn := openDisposable(t, ctx)
	if err := owner.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	worker := openRestrictedWorkerForTest(t, ctx, owner, dsn)
	runtime, analyzer := buildRuleSandboxes(t)
	now := time.Now().UTC()
	world := seedLab(t, ctx, owner, now.Add(-time.Hour), now.Add(time.Hour))
	world.labID = createRuleLab(t, owner, world)
	handler := newHandler(owner, &manualClock{t: now}, world)
	ids := []string{"Qualified", "Bare", "Header"}
	for _, tc := range []struct{ student, file, verdict string }{
		{"student", "own-sort.cpp", "pass"}, {"other", "sort.cpp", "violation"},
	} {
		t.Run(tc.file, func(t *testing.T) {
			ctx := t.Context()
			source, err := os.ReadFile(filepath.Join("../../../../../scripts/e2e/fixtures", tc.file))
			if err != nil {
				t.Fatal(err)
			}
			body, err := json.Marshal(map[string]string{"source": string(source)})
			if err != nil {
				t.Fatal(err)
			}
			rec := postSubmission(t, handler, tc.student, world.labID, "hard-rule-0001", string(body))
			if rec.Code != http.StatusAccepted {
				t.Fatalf("submit status %d", rec.Code)
			}
			sub := decodeAccept(t, rec.Body.Bytes()).ID
			var logs bytes.Buffer
			recorder := &telemetry.Recorder{Service: "worker", Sink: worker, Log: slog.New(slog.NewJSONHandler(&logs, nil))}
			j := judge.Worker{Queue: worker, ID: "judge-d1", Telemetry: recorder, Exec: &judge.SandboxJudge{Loader: worker, Runtime: runtime}}
			if n, err := j.Process(ctx); err != nil || n != 1 {
				t.Fatalf("judged %d: %v", n, err)
			}
			if countRows(t, ctx, owner, "SELECT count(*) FROM judge_verdicts WHERE submission_id=$1 AND aggregate_verdict='AC'", sub) != 1 {
				t.Fatal("fixture must pass the judge")
			}
			if countRows(t, ctx, owner, "SELECT count(*) FROM judge_result_tests WHERE submission_id=$1 AND verdict='AC'", sub) != 3 {
				t.Fatal("expected AC on sample and both hidden tests")
			}
			c := checking.Runner{Queue: worker, ID: "check-d1", Telemetry: recorder, Service: &checking.Service{Store: &FindingRepo{Store: worker}, Analyze: analyzer.Analyze}}
			if n, err := c.Process(ctx); err != nil || n != 1 {
				t.Fatalf("checked %d: %v", n, err)
			}
			assertRuleFindings(t, owner, world.labID, sub, ids, tc.verdict)
			assertRuleLog(t, logs.Bytes(), sub, ids)
		})
	}
}

// Import the same two JSON files used in the TA rehearsal.
func createRuleLab(t *testing.T, store *Store, world labWorld) string {
	t.Helper()
	var files struct {
		Constraints []labs.Constraint
		Tests       []labs.Test
	}
	for _, name := range []string{"scripts/e2e/fixtures/d1-constraints.json", "apps/web/public/test-file-example.json"} {
		data, err := os.ReadFile(filepath.Join("../../../../..", name))
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(data, &files); err != nil {
			t.Fatal(err)
		}
	}
	if len(files.Constraints) != 3 || len(files.Tests) != 3 {
		t.Fatal("expected the three D1 rules and three sorting cases")
	}
	lab := storedLab(newUUID(t), world.opens, world.deadline)
	lab.ClassID, lab.CreatedBy = world.classID, world.taID
	lab.Title, lab.Statement = "D1", "Read n integers and print them in ascending order."
	lab.Constraints, lab.Tests = files.Constraints, files.Tests
	if err := store.CreateLab(t.Context(), lab, labs.Replay{
		ActorID: world.taID, Operation: labs.CreateOperation, Resource: world.classID,
		Key: "create-d1-lab", Fingerprint: "d1-test", Status: 201, Body: []byte(`{"id":"` + lab.ID + `"}`),
	}); err != nil {
		t.Fatal(err)
	}
	return lab.ID
}

func assertRuleFindings(t *testing.T, owner *Store, labID, sub string, ids []string, verdict string) {
	t.Helper()
	ctx := t.Context()
	for _, id := range ids {
		if verdict == "violation" {
			assertFinding(t, ctx, owner, sub, id, "hard-rule", verdict, 100, 10, "    std::sort(a.begin(), a.end());")
		} else if countRows(t, ctx, owner, `SELECT count(*) FROM findings f WHERE submission_id=$1 AND constraint_id=$2
			AND source_kind='hard-rule' AND verdict='pass' AND NOT EXISTS (SELECT 1 FROM finding_evidence e WHERE e.finding_id=f.id)`, sub, id) != 1 {
			t.Errorf("%s: expected hard-rule pass without evidence", id)
		}
	}
	reservations := countRows(t, ctx, owner, "SELECT count(*) FROM budget_reservations WHERE lab_id=$1", labID)
	if reservations != 0 {
		t.Fatal("unexpected reservation")
	}
	wantEvidence := 0
	if verdict == "violation" {
		wantEvidence = len(ids)
	}
	gotEvidence := countRows(t, ctx, owner, `SELECT count(*) FROM finding_evidence e JOIN findings f ON f.id=e.finding_id WHERE f.submission_id=$1`, sub)
	if gotEvidence != wantEvidence {
		t.Fatalf("evidence rows %d, want %d", gotEvidence, wantEvidence)
	}
	t.Logf("judge AC, %s for %v, evidence rows=%d, reservations=%d", verdict, ids, gotEvidence, reservations)
}

func buildRuleSandboxes(t *testing.T) (*sandbox.Controller, *sandbox.Controller) {
	t.Helper()
	docker, err := sandbox.CommandPath("docker")
	if err != nil {
		t.Skip("Docker required for isolated D1")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 8*time.Minute)
	defer cancel()
	if exec.CommandContext(ctx, docker, "info").Run() != nil {
		t.Skip("Docker daemon required for isolated D1")
	}
	runtime := sandbox.New()
	backend := "../../.."
	if _, err := runtime.Build(ctx, filepath.Join(backend, "sandbox/cpp17")); err != nil {
		t.Fatal(err)
	}
	analyzer := sandbox.New()
	analyzer.Image = "leetkob-analyzer:d1-test"
	cmd := exec.CommandContext(ctx, docker, "build", "-q", "--target", "local-analyzer", "-t", analyzer.Image, "-f", filepath.Join(backend, "checker/Dockerfile"), backend)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("build analyzer: %v: %s", err, out)
	}
	return runtime, analyzer
}

func assertRuleLog(t *testing.T, logs []byte, sub string, ids []string) {
	t.Helper()
	var checked, stored int
	for line := range bytes.Lines(logs) {
		var event struct {
			Operation, SubmissionID, Status string
			ConstraintIDs                   []string
		}
		if err := json.Unmarshal(line, &event); err != nil {
			t.Fatal(err)
		}
		if event.SubmissionID != sub || event.Status != telemetry.OK {
			t.Fatalf("unexpected worker event %s %s", event.Operation, event.Status)
		}
		switch event.Operation {
		case telemetry.HardRules:
			checked++
			t.Logf("%s ids=%v", event.Operation, event.ConstraintIDs)
			if !slices.Equal(event.ConstraintIDs, ids) {
				t.Errorf("hard rule log IDs %v, want %v", event.ConstraintIDs, ids)
			}
		case telemetry.CheckStore:
			stored++
			t.Logf("%s status=%s", event.Operation, event.Status)
		case telemetry.ModelCall, telemetry.ModelOffline, telemetry.ModelBudget:
			t.Fatalf("unexpected %s", event.Operation)
		}
	}
	if checked != 1 || stored != 1 {
		t.Fatalf("rule events %d, stores %d", checked, stored)
	}
}
