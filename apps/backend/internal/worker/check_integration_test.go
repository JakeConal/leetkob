package worker

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/analyzer"
	"github.com/JakeConal/leetkob/backend/internal/auth"
	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/domain"
	"github.com/JakeConal/leetkob/backend/internal/httpapi"
	"github.com/JakeConal/leetkob/backend/internal/identity"
	"github.com/JakeConal/leetkob/backend/internal/model"
	"github.com/JakeConal/leetkob/backend/internal/review"
	"github.com/JakeConal/leetkob/backend/internal/sandbox"
)

// Identifiers and sources used only by the constraint-checking integration
// tests. They reuse the worker integration identities so the seeded class,
// TAs and students stay realistic.
const (
	checkBanListLabID  = "44444444-bbbb-4444-8444-444444444444"
	checkSemanticLabID = "44444444-cccc-4444-8444-444444444444"
	checkModelOffLabID = "44444444-dddd-4444-8444-444444444444"
	checkUnknownLabID  = "44444444-eeee-4444-8444-444444444444"
	checkCappedLabID   = "44444444-ffff-4444-8444-444444444444"

	// checkDeadline bounds the frozen-judge integration waits; check jobs run
	// without Docker in these tests.
	checkDeadline = 45 * time.Second

	// checkViolationSource has a banned std::sort call on original line 4.
	checkViolationSource = "#include <algorithm>\nint main() {\n  int a[2] = {2, 1};\n  std::sort(a, a + 2);\n  return 0;\n}\n"
	// checkCompliantSource has no banned call.
	checkCompliantSource = "int main() {\n  return 0;\n}\n"

	checkBanListText = "Do not call `std::sort`."
	checkMergeText   = "Implement merge sort."
)

func acceptFor(t *testing.T, store *postgres.Store, labID, studentID, key, source string) string {
	t.Helper()
	digest := sha256.Sum256([]byte(source))
	result, err := store.AcceptSubmission(context.Background(), postgres.AcceptCommand{
		ActorID:        studentID,
		LabID:          labID,
		Source:         source,
		IdempotencyKey: key,
		Fingerprint:    hex.EncodeToString(digest[:]),
		ReceivedAt:     time.Now().UTC(),
	})
	if err != nil {
		t.Fatalf("accept submission: %v", err)
	}
	return result.SubmissionID
}

// seedCheckLab adds one immutable lab revision to the seeded worker class.
func seedCheckLab(t *testing.T, store *postgres.Store, labID string, constraints []postgres.ConstraintRecord) {
	t.Helper()
	now := time.Now().UTC()
	lab := postgres.LabRecord{
		ID:          labID,
		ClassID:     workerClassID,
		Title:       "Constraint checking lab",
		Statement:   "Read two integers and print their sum, using a stable sort.",
		OpensAt:     now.Add(-time.Hour),
		Deadline:    now.Add(time.Hour),
		Revision:    1,
		CPUSeconds:  1,
		MemoryMiB:   256,
		ModelNotice: "A TA reviews every finding; the model never grades.",
		CreatedBy:   workerTAID,
		Constraints: constraints,
		Tests: []postgres.TestRecord{
			{ID: "01", Input: "1 2\n", ExpectedOutput: "3\n", Sample: true},
		},
	}
	if err := store.CreateLab(context.Background(), lab); err != nil {
		t.Fatalf("seed check lab %s: %v", labID, err)
	}
}

// scriptedJudge returns the AC result for the check sources and the named
// non-AC result for other sources, without Docker.
type scriptedJudge struct {
	results map[string]sandbox.JudgeResult
}

func (j *scriptedJudge) Judge(_ context.Context, request sandbox.JudgeRequest) (sandbox.JudgeResult, error) {
	result, ok := j.results[string(request.Source)]
	if !ok {
		return sandbox.JudgeResult{}, fmt.Errorf("unexpected source for the scripted judge")
	}
	return result, nil
}

func acceptedCheckResult() sandbox.JudgeResult {
	return sandbox.JudgeResult{
		Verdict: sandbox.VerdictRan,
		Compile: sandbox.CompileResult{Succeeded: true},
		Tests:   []sandbox.TestResult{{ID: "01", Verdict: sandbox.VerdictRan, Tokens: []string{"3"}}},
	}
}

// seededLabAcceptedResult matches seedWorkerLab's two expected outputs.
func seededLabAcceptedResult() sandbox.JudgeResult {
	return sandbox.JudgeResult{
		Verdict: sandbox.VerdictRan,
		Compile: sandbox.CompileResult{Succeeded: true},
		Tests: []sandbox.TestResult{
			{ID: "01", Verdict: sandbox.VerdictRan, Tokens: []string{"3"}},
			{ID: "02", Verdict: sandbox.VerdictRan, Tokens: []string{"30"}},
		},
	}
}
func wrongAnswerResult() sandbox.JudgeResult {
	return sandbox.JudgeResult{
		Verdict: sandbox.VerdictRan,
		Compile: sandbox.CompileResult{Succeeded: true},
		Tests: []sandbox.TestResult{
			{ID: "01", Verdict: sandbox.VerdictRan, Tokens: []string{"wrong"}},
			{ID: "02", Verdict: sandbox.VerdictRan, Tokens: []string{"30"}},
		},
	}
}

func compileErrorResult() sandbox.JudgeResult {
	return sandbox.JudgeResult{Verdict: sandbox.VerdictCompileError, Compile: sandbox.CompileResult{Succeeded: false}}
}

func countFindings(t *testing.T, store *postgres.Store, submissionID string) int {
	t.Helper()
	return countRows(t, store, `SELECT count(*) FROM findings WHERE submission_id = $1`, submissionID)
}

func countCheckJobs(t *testing.T, store *postgres.Store, submissionID string) int {
	t.Helper()
	return countRows(t, store, `SELECT count(*) FROM jobs WHERE submission_id = $1 AND kind = 'check'`, submissionID)
}

func waitForFindings(t *testing.T, store *postgres.Store, submissionID string, want int) {
	t.Helper()
	deadline := time.Now().Add(checkDeadline)
	for time.Now().Before(deadline) {
		if countFindings(t, store, submissionID) == want {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("submission %s findings = %d, want %d", submissionID, countFindings(t, store, submissionID), want)
}

func waitForJobState(t *testing.T, store *postgres.Store, submissionID, kind, state string) {
	t.Helper()
	deadline := time.Now().Add(checkDeadline)
	for time.Now().Before(deadline) {
		if countRows(t, store,
			`SELECT count(*) FROM jobs WHERE submission_id = $1 AND kind = $2 AND state = $3`,
			submissionID, kind, state) == 1 {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("%s job for %s did not reach state %s", kind, submissionID, state)
}

// commitJudgeManually leases and commits the judge result for one submission
// so a check job exists before the worker starts.
func commitJudgeManually(t *testing.T, store *postgres.Store, submissionID, verdict string) {
	t.Helper()
	ctx := context.Background()
	now := time.Now().UTC()
	leased, err := store.LeaseJobs(ctx, "manual-judge", 20, now, time.Minute)
	if err != nil {
		t.Fatalf("lease judge job: %v", err)
	}
	for _, job := range leased {
		if job.SubmissionID != submissionID || job.Kind != domain.KindJudge {
			continue
		}
		if err := store.CommitJudgeResult(ctx, job.JobID, job.Attempt,
			postgres.JudgeOutcome{Verdict: verdict}, now); err != nil {
			t.Fatalf("commit judge result: %v", err)
		}
		return
	}
	t.Fatalf("no judge job found for submission %s", submissionID)
}

// promptConstraint mirrors one entry of the sanitized prompt's constraint
// list. Only these fields are sent to the provider.
type promptConstraint struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

// fakeProvider is the only network destination these tests permit. It
// captures every sanitized prompt and answers with a strict schema-valid
// completion for exactly the requested constraints.
type fakeProvider struct {
	mu          sync.Mutex
	prompts     []string
	constraints [][]promptConstraint
	requestIDs  []string
	base        string
}

func newFakeProvider(t *testing.T) (*httptest.Server, *fakeProvider) {
	t.Helper()
	provider := &fakeProvider{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		if err != nil {
			t.Errorf("read provider request: %v", err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		var envelope struct {
			Messages []struct {
				Role    string `json:"role"`
				Content string `json:"content"`
			} `json:"messages"`
		}
		if err := json.Unmarshal(raw, &envelope); err != nil || len(envelope.Messages) < 2 {
			t.Errorf("provider request envelope = %s", raw)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		var prompt struct {
			Statement   string             `json:"statement"`
			Constraints []promptConstraint `json:"constraints"`
		}
		if err := json.Unmarshal([]byte(envelope.Messages[1].Content), &prompt); err != nil {
			t.Errorf("provider prompt = %s", envelope.Messages[1].Content)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		results := make([]map[string]any, 0, len(prompt.Constraints))
		for _, constraint := range prompt.Constraints {
			results = append(results, map[string]any{
				"constraintId": constraint.ID,
				"verdict":      "pass",
				"evidence":     []any{},
			})
		}
		content, err := json.Marshal(map[string]any{"results": results})
		if err != nil {
			t.Errorf("encode completion: %v", err)
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		requestID := fmt.Sprintf("req-check-%d", len(provider.requestIDs)+1)
		provider.mu.Lock()
		provider.prompts = append(provider.prompts, envelope.Messages[1].Content)
		provider.constraints = append(provider.constraints, prompt.Constraints)
		provider.requestIDs = append(provider.requestIDs, requestID)
		provider.mu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("x-request-id", requestID)
		payload := map[string]any{
			"id": requestID,
			"choices": []map[string]any{
				{"message": map[string]any{"content": string(content)}},
			},
			"usage": map[string]any{"prompt_tokens": 12, "completion_tokens": 7},
		}
		if err := json.NewEncoder(w).Encode(payload); err != nil {
			t.Errorf("encode provider response: %v", err)
		}
	}))
	t.Cleanup(server.Close)
	provider.base = server.URL
	return server, provider
}

func (p *fakeProvider) snapshot() (prompts []string, constraints [][]promptConstraint, requestIDs []string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]string(nil), p.prompts...),
		append([][]promptConstraint(nil), p.constraints...),
		append([]string(nil), p.requestIDs...)
}

// guardDoer only permits the local fake provider and counts attempts.
type guardDoer struct {
	t    *testing.T
	base string
	next model.Doer
	mu   sync.Mutex
	call int
}

func (g *guardDoer) Do(request *http.Request) (*http.Response, error) {
	g.mu.Lock()
	g.call++
	g.mu.Unlock()
	if !strings.HasPrefix(request.URL.String(), g.base) {
		g.t.Errorf("test attempted a network request outside the fake provider: %s", request.URL)
		return nil, errors.New("test network access blocked")
	}
	return g.next.Do(request)
}

func (g *guardDoer) calls() int {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.call
}

// blockingDoer fails the test on any dispatch and reports the attempt.
type blockingDoer struct {
	t    *testing.T
	mu   sync.Mutex
	call int
}

func (b *blockingDoer) Do(request *http.Request) (*http.Response, error) {
	b.mu.Lock()
	b.call++
	b.mu.Unlock()
	b.t.Errorf("constraint checking dispatched a model request: %s", request.URL)
	return nil, errors.New("dispatch must not happen")
}

func (b *blockingDoer) calls() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.call
}

func newTestSemantic(t *testing.T, baseURL string, doer model.Doer) model.SemanticChecker {
	t.Helper()
	t.Setenv("MODEL_OFF", "0")
	semantic, err := model.NewHTTPChecker(
		model.Config{
			BaseURL:         baseURL,
			Model:           "test-model",
			Timeout:         5 * time.Second,
			MaxOutputTokens: 256,
		},
		model.WithHTTPClient(doer),
		model.WithAPIKeySource(func() (string, error) { return "test-provider-key", nil }),
	)
	if err != nil {
		t.Fatalf("new provider checker: %v", err)
	}
	return semantic
}

// PA3-CHECK matrix 1: a non-Accepted submission produces no findings and no
// check job, so nothing is ever checked for WA/CE work.
func TestCheckRunsOnlyForAcceptedSubmissions(t *testing.T) {
	store := startWorkerTestDatabase(t)
	seedWorkerLab(t, store)

	judge := &scriptedJudge{results: map[string]sandbox.JudgeResult{
		workerSource:         wrongAnswerResult(),
		checkCompliantSource: compileErrorResult(),
	}}
	analytics := &fakeAnalyzer{results: map[string]analyzer.Result{
		"std::sort": {Verdict: analyzer.VerdictViolation, Evidence: []analyzer.Evidence{{Line: 1, Text: "x"}}},
	}}
	semantic := &countingSemantic{}
	pipeline := NewPipeline(CheckOptions{
		Analyzer: analytics,
		Semantic: semantic,
		Budget:   budget.NewService(&memorySpend{}, budget.SystemClock{}, knownPrices()),
	})

	pending := Options{
		Queue: store, Inputs: store, Judge: judge,
		Checks: store, Checker: pipeline,
		Logger: quietLogger(), WorkerID: "check-non-ac", PollInterval: workerPollInterval,
		LeaseFor: 2 * time.Minute, MaxFailures: 2, ShutdownTimeout: 5 * time.Second,
	}

	waSubmission := acceptFor(t, store, workerLabID, workerStudentID, "check-wa-key", workerSource)
	ceSubmission := acceptFor(t, store, workerLabID, workerStudentTwoID, "check-ce-key", checkCompliantSource)
	cancel, done := startDurableWorkerWithOptions(t, pending)
	waitForJudged(t, store, waSubmission)
	waitForJudged(t, store, ceSubmission)
	stopDurableWorker(t, cancel, done)

	for name, submissionID := range map[string]string{"WA": waSubmission, "CE": ceSubmission} {
		if got := countFindings(t, store, submissionID); got != 0 {
			t.Fatalf("%s submission stored %d findings, want 0", name, got)
		}
		if got := countCheckJobs(t, store, submissionID); got != 0 {
			t.Fatalf("%s submission created %d check jobs, want 0", name, got)
		}
	}
	if analytics.callCount() != 0 || semantic.callCount() != 0 {
		t.Fatalf("non-Accepted work reached the checker: analyzer=%d semantic=%d",
			analytics.callCount(), semantic.callCount())
	}
}

// PA3-CHECK matrix 2: a submission that was counted when it was judged but is
// superseded before its check runs finishes the check job without writing any
// finding, and the review queue shows only current counted work.
func TestSupersededSubmissionCheckCannotWriteFindings(t *testing.T) {
	store := startWorkerTestDatabase(t)
	seedWorkerLab(t, store)

	superseded := acceptFor(t, store, workerLabID, workerStudentID, "check-stale-key", workerSource)
	commitJudgeManually(t, store, superseded, "AC")
	if got := countCheckJobs(t, store, superseded); got != 1 {
		t.Fatalf("judge commit created %d check jobs, want 1", got)
	}

	// A later counted submission supersedes the first one.
	superseding := acceptFor(t, store, workerLabID, workerStudentID, "check-current-key", workerSource)
	analytics := &fakeAnalyzer{results: map[string]analyzer.Result{
		"std::sort": {Verdict: analyzer.VerdictPass},
	}}
	pipeline := NewPipeline(CheckOptions{
		Analyzer: analytics,
		ModelOff: true,
	})
	options := Options{
		Queue: store, Inputs: store, Judge: &fakeJudge{result: seededLabAcceptedResult()},
		Checks: store, Checker: pipeline,
		Logger: quietLogger(), WorkerID: "check-stale", PollInterval: workerPollInterval,
		LeaseFor: 2 * time.Minute, MaxFailures: 2, ShutdownTimeout: 5 * time.Second,
	}
	cancel, done := startDurableWorkerWithOptions(t, options)
	waitForJudged(t, store, superseding)
	waitForFindings(t, store, superseding, 1)
	waitForJobState(t, store, superseded, "check", "done")
	stopDurableWorker(t, cancel, done)

	if got := countFindings(t, store, superseded); got != 0 {
		t.Fatalf("superseded submission stored %d findings, want 0", got)
	}
	if got := countFindings(t, store, superseding); got != 1 {
		t.Fatalf("current submission stored %d findings, want 1", got)
	}
	if analytics.callCount() != 1 {
		t.Fatalf("analyzer calls = %d, want only the current submission", analytics.callCount())
	}

	queue, err := store.ListReviewQueue(context.Background(), postgres.ReviewQueueQuery{
		LabID: workerLabID, ActorID: workerTAID, Limit: 50,
	})
	if err != nil {
		t.Fatalf("list review queue: %v", err)
	}
	if len(queue.Items) != 1 || queue.Items[0].SubmissionID != superseding {
		t.Fatalf("review queue = %+v, want only the current counted submission", queue.Items)
	}
}

// PA3-CHECK matrix 3: a hard-rule-decided pair dispatches no model call, while
// the semantic pair dispatches once and its restricted provenance is stored.
func TestCheckDispatchesModelOnlyForSemanticPairs(t *testing.T) {
	store := startWorkerTestDatabase(t)
	seedWorkerLab(t, store)
	seedCheckLab(t, store, checkBanListLabID, []postgres.ConstraintRecord{
		{ID: "C1", Text: checkBanListText, DeductionCents: 300},
	})
	seedCheckLab(t, store, checkSemanticLabID, []postgres.ConstraintRecord{
		{ID: "C1", Text: checkBanListText, DeductionCents: 300},
		{ID: "C2", Text: checkMergeText, DeductionCents: 400},
	})

	server, provider := newFakeProvider(t)
	guard := &guardDoer{t: t, base: server.URL, next: server.Client()}
	pipeline := NewPipeline(CheckOptions{
		Analyzer: &fakeAnalyzer{results: map[string]analyzer.Result{
			"std::sort": {
				Verdict: analyzer.VerdictViolation,
				Evidence: []analyzer.Evidence{
					{Line: 4, Text: "  std::sort(a, a + 2);"},
				},
			},
		}},
		Semantic: newTestSemantic(t, server.URL, guard),
		Budget:   budget.NewService(store, budget.SystemClock{}, knownPrices()),
		Prices:   knownPrices(),
	})
	options := Options{
		Queue: store, Inputs: store,
		Judge: &scriptedJudge{results: map[string]sandbox.JudgeResult{
			checkViolationSource: acceptedCheckResult(),
		}},
		Checks: store, Checker: pipeline,
		Logger: quietLogger(), WorkerID: "check-dispatch", PollInterval: workerPollInterval,
		LeaseFor: 2 * time.Minute, MaxFailures: 2, ShutdownTimeout: 5 * time.Second,
	}

	bannedOnly := acceptFor(t, store, checkBanListLabID, workerStudentID, "check-ban-key", checkViolationSource)
	both := acceptFor(t, store, checkSemanticLabID, workerStudentID, "check-both-key", checkViolationSource)
	cancel, done := startDurableWorkerWithOptions(t, options)
	waitForJudged(t, store, bannedOnly)
	waitForFindings(t, store, bannedOnly, 1)
	waitForJudged(t, store, both)
	waitForFindings(t, store, both, 2)
	stopDurableWorker(t, cancel, done)

	calls := guard.calls()
	if calls != 1 {
		t.Fatalf("provider calls = %d, want exactly one for the single semantic pair", calls)
	}
	_, constraints, requestIDs := provider.snapshot()
	if len(constraints) != 1 || len(constraints[0]) != 1 || constraints[0][0].ID != "C2" {
		t.Fatalf("provider constraints = %+v, want only the semantic C2 pair", constraints)
	}
	if strings.Contains(constraints[0][0].Text, checkBanListText) {
		t.Fatalf("provider received the ban-list constraint: %+v", constraints[0])
	}
	if got := countRows(t, store, `SELECT count(*) FROM check_calls WHERE submission_id = $1`, bannedOnly); got != 0 {
		t.Fatalf("ban-list-only submission recorded %d model calls, want 0", got)
	}

	var sourceKind, verdict string
	var callID *string
	var deduction int
	if err := store.Pool().QueryRow(context.Background(), `
		SELECT source_kind, checker_verdict, check_call_id::text, deduction_cents
		FROM findings WHERE submission_id = $1 AND constraint_id = 'C1'`, both,
	).Scan(&sourceKind, &verdict, &callID, &deduction); err != nil {
		t.Fatalf("read hard-rule finding: %v", err)
	}
	if sourceKind != postgres.SourceKindHardRule || verdict != review.VerdictViolation ||
		deduction != 300 || callID != nil {
		t.Fatalf("hard-rule finding = source %q verdict %q deduction %d call %v",
			sourceKind, verdict, deduction, callID)
	}

	var modelCallID *string
	var constraintRevision int
	if err := store.Pool().QueryRow(context.Background(), `
		SELECT source_kind, checker_verdict, check_call_id::text, deduction_cents, constraint_revision
		FROM findings WHERE submission_id = $1 AND constraint_id = 'C2'`, both,
	).Scan(&sourceKind, &verdict, &modelCallID, &deduction, &constraintRevision); err != nil {
		t.Fatalf("read semantic finding: %v", err)
	}
	if sourceKind != postgres.SourceKindModel || verdict != review.VerdictPass ||
		deduction != 400 || constraintRevision != 1 || modelCallID == nil {
		t.Fatalf("semantic finding = source %q verdict %q deduction %d revision %d call %v",
			sourceKind, verdict, deduction, constraintRevision, modelCallID)
	}

	var providerRequestID, modelName string
	var inputTokens, outputTokens, costCents int
	if err := store.Pool().QueryRow(context.Background(), `
		SELECT provider_request_id, model, input_tokens, output_tokens, cost_cents
		FROM check_calls WHERE submission_id = $1`, both,
	).Scan(&providerRequestID, &modelName, &inputTokens, &outputTokens, &costCents); err != nil {
		t.Fatalf("read check call: %v", err)
	}
	if providerRequestID != requestIDs[0] || modelName != "test-model" ||
		inputTokens != 12 || outputTokens != 7 || costCents <= 0 {
		t.Fatalf("call provenance = request %q model %q tokens %d/%d cost %d",
			providerRequestID, modelName, inputTokens, outputTokens, costCents)
	}
}

// PA3-CHECK matrix 3: MODEL_OFF, an unknown price and an exhausted lab cap
// each produce an unsure finding with a distinct cause and no dispatch.
func TestCheckRefusesSemanticDispatchWithoutPricedBudget(t *testing.T) {
	store := startWorkerTestDatabase(t)
	seedWorkerLab(t, store)
	for _, labID := range []string{checkModelOffLabID, checkUnknownLabID, checkCappedLabID} {
		seedCheckLab(t, store, labID, []postgres.ConstraintRecord{
			{ID: "C1", Text: checkMergeText, DeductionCents: 400},
		})
	}
	// Spend the whole cap before the check runs.
	if _, err := store.Pool().Exec(context.Background(), `
		INSERT INTO budget_reservations (id, lab_id, reserved_cents, state, settled_cents)
		VALUES (gen_random_uuid(), $1, $2, 'settled', $2)`,
		checkCappedLabID, budget.DefaultLabCapCents); err != nil {
		t.Fatalf("seed settled spend: %v", err)
	}

	blocker := &blockingDoer{t: t}
	semantic := newTestSemantic(t, "https://provider.invalid/v1", blocker)

	runCheck := func(t *testing.T, labID string, options CheckOptions) string {
		t.Helper()
		options.Semantic = semantic
		options.Prices = knownPrices()
		checkOptions := Options{
			Queue: store, Inputs: store,
			Judge: &scriptedJudge{results: map[string]sandbox.JudgeResult{
				checkCompliantSource: acceptedCheckResult(),
			}},
			Checks: store, Checker: NewPipeline(options),
			Logger: quietLogger(), WorkerID: "check-refuse", PollInterval: workerPollInterval,
			LeaseFor: 2 * time.Minute, MaxFailures: 2, ShutdownTimeout: 5 * time.Second,
		}
		cancel, done := startDurableWorkerWithOptions(t, checkOptions)
		submissionID := acceptFor(t, store, labID, workerStudentID, "check-refuse-"+labID, checkCompliantSource)
		waitForJudged(t, store, submissionID)
		waitForFindings(t, store, submissionID, 1)
		stopDurableWorker(t, cancel, done)
		return submissionID
	}

	cases := []struct {
		name    string
		labID   string
		options CheckOptions
		cause   string
	}{
		{
			name:    "model-off",
			labID:   checkModelOffLabID,
			options: CheckOptions{ModelOff: true},
			cause:   "model-off",
		},
		{
			name:  "unknown-price",
			labID: checkUnknownLabID,
			options: CheckOptions{
				Budget: budget.NewService(store, budget.SystemClock{}, budget.PriceSchedule{}),
			},
			cause: "budget-unknown-price",
		},
		{
			name:  "cap-exceeded",
			labID: checkCappedLabID,
			options: CheckOptions{
				Budget: budget.NewService(store, budget.SystemClock{}, knownPrices()),
			},
			cause: "budget-cap-exceeded",
		},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			submissionID := runCheck(t, testCase.labID, testCase.options)
			var verdict string
			var cause *string
			if err := store.Pool().QueryRow(context.Background(), `
				SELECT checker_verdict, unsure_cause FROM findings WHERE submission_id = $1`,
				submissionID).Scan(&verdict, &cause); err != nil {
				t.Fatalf("read finding: %v", err)
			}
			if verdict != review.VerdictUnsure || cause == nil || *cause != testCase.cause {
				t.Fatalf("finding = verdict %q cause %v, want unsure with %q", verdict, cause, testCase.cause)
			}
			if got := countRows(t, store, `SELECT count(*) FROM check_calls WHERE submission_id = $1`, submissionID); got != 0 {
				t.Fatalf("refused pair recorded %d model calls, want 0", got)
			}
		})
	}
	if blocker.calls() != 0 {
		t.Fatalf("refused pairs dispatched %d model requests, want 0", blocker.calls())
	}
}

// PA3-CHECK matrix 4: findings and call provenance are visible only through
// the assigned TA's private review route. Another class's TA is concealed and
// a student sees nothing.
func TestCheckFindingsAreVisibleOnlyToAssignedTA(t *testing.T) {
	store := startWorkerTestDatabase(t)
	seedWorkerLab(t, store)
	seedCheckLab(t, store, checkSemanticLabID, []postgres.ConstraintRecord{
		{ID: "C1", Text: checkBanListText, DeductionCents: 300},
		{ID: "C2", Text: checkMergeText, DeductionCents: 400},
	})

	server, _ := newFakeProvider(t)
	pipeline := NewPipeline(CheckOptions{
		Analyzer: &fakeAnalyzer{results: map[string]analyzer.Result{
			"std::sort": {
				Verdict: analyzer.VerdictViolation,
				Evidence: []analyzer.Evidence{
					{Line: 4, Text: "  std::sort(a, a + 2);"},
				},
			},
		}},
		Semantic: newTestSemantic(t, server.URL, &guardDoer{t: t, base: server.URL, next: server.Client()}),
		Budget:   budget.NewService(store, budget.SystemClock{}, knownPrices()),
		Prices:   knownPrices(),
	})
	options := Options{
		Queue: store, Inputs: store,
		Judge: &scriptedJudge{results: map[string]sandbox.JudgeResult{
			checkViolationSource: acceptedCheckResult(),
		}},
		Checks: store, Checker: pipeline,
		Logger: quietLogger(), WorkerID: "check-private", PollInterval: workerPollInterval,
		LeaseFor: 2 * time.Minute, MaxFailures: 2, ShutdownTimeout: 5 * time.Second,
	}
	submissionID := acceptFor(t, store, checkSemanticLabID, workerStudentID, "check-private-key", checkViolationSource)
	cancel, done := startDurableWorkerWithOptions(t, options)
	waitForJudged(t, store, submissionID)
	waitForFindings(t, store, submissionID, 2)
	stopDurableWorker(t, cancel, done)

	service := auth.NewService(store, auth.SystemClock{}, identity.VerifyPassword)
	api := httptest.NewServer(httpapi.NewServer(httpapi.Deps{
		Pinger:           store,
		Auth:             service,
		Labs:             store,
		Idempotency:      store,
		Submissions:      store,
		SubmissionReader: store,
		Reviews:          store,
		WebOrigin:        "http://127.0.0.1:3000",
	}))
	t.Cleanup(api.Close)

	owner := loginWorkerHTTP(t, api.URL, "worker-student@example.test")
	assignedTA := loginWorkerHTTP(t, api.URL, "worker-ta@example.test")
	otherTA := loginWorkerHTTP(t, api.URL, "worker-ta2@example.test")

	queue := workerHTTPRequest(t, assignedTA.client, http.MethodGet,
		api.URL+"/v2/labs/"+checkSemanticLabID+"/reviews", "", nil)
	if queue.StatusCode != http.StatusOK {
		raw, _ := io.ReadAll(queue.Body)
		t.Fatalf("assigned TA queue = %d: %s", queue.StatusCode, raw)
	}
	if cc := queue.Header.Get("Cache-Control"); cc != "no-store" {
		t.Fatalf("review queue Cache-Control = %q", cc)
	}
	rawQueue, err := io.ReadAll(queue.Body)
	if err != nil {
		t.Fatalf("read review queue: %v", err)
	}
	for _, forbidden := range []string{"providerRequestId", "inputTokens", "outputTokens", "costCents", "reservationId"} {
		if strings.Contains(string(rawQueue), forbidden) {
			t.Fatalf("review queue exposed call provenance field %q: %s", forbidden, rawQueue)
		}
	}
	var body struct {
		Items []struct {
			ConstraintID       string  `json:"constraintId"`
			ConstraintRevision int     `json:"constraintRevision"`
			CheckerVerdict     string  `json:"checkerVerdict"`
			Deduction          float64 `json:"deduction"`
			RequiredReview     bool    `json:"requiredReview"`
			Source             string  `json:"source"`
			UnsureCause        *string `json:"unsureCause"`
		} `json:"items"`
	}
	if err := json.Unmarshal(rawQueue, &body); err != nil {
		t.Fatalf("decode review queue: %v", err)
	}
	if len(body.Items) != 2 {
		t.Fatalf("review items = %+v, want two revision-bound findings", body.Items)
	}
	byConstraint := map[string]int{}
	for _, item := range body.Items {
		byConstraint[item.ConstraintID]++
		if item.ConstraintRevision != 1 || !item.RequiredReview {
			t.Fatalf("review item = %+v, want revision 1 and a required review", item)
		}
		if item.Source == "" {
			t.Fatalf("review item omitted the TA-only original source: %+v", item)
		}
	}
	if byConstraint["C1"] != 1 || byConstraint["C2"] != 1 {
		t.Fatalf("review constraint set = %+v, want C1 and C2", byConstraint)
	}

	concealed := workerHTTPRequest(t, otherTA.client, http.MethodGet,
		api.URL+"/v2/labs/"+checkSemanticLabID+"/reviews", "", nil)
	if concealed.StatusCode != http.StatusNotFound {
		t.Fatalf("other-class TA queue = %d, want concealed 404", concealed.StatusCode)
	}
	studentQueue := workerHTTPRequest(t, owner.client, http.MethodGet,
		api.URL+"/v2/labs/"+checkSemanticLabID+"/reviews", "", nil)
	if studentQueue.StatusCode != http.StatusForbidden {
		t.Fatalf("student review queue = %d, want 403 role-required", studentQueue.StatusCode)
	}

	studentRead := workerHTTPRequest(t, owner.client, http.MethodGet,
		api.URL+"/v2/submissions/"+submissionID, "", nil)
	if studentRead.StatusCode != http.StatusOK {
		t.Fatalf("owner submission read = %d", studentRead.StatusCode)
	}
	rawRead, err := io.ReadAll(studentRead.Body)
	if err != nil {
		t.Fatalf("read owner submission: %v", err)
	}
	for _, forbidden := range []string{"finding", "evidence", "deduction", "checkerVerdict", "constraint", "provider"} {
		if strings.Contains(strings.ToLower(string(rawRead)), strings.ToLower(forbidden)) {
			t.Fatalf("student response exposed %q: %s", forbidden, rawRead)
		}
	}
}
