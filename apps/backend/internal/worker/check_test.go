package worker

import (
	"context"
	"errors"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/analyzer"
	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/checker"
	"github.com/JakeConal/leetkob/backend/internal/model"
)

// checkSource has one banned call on line 3 of four original lines.
const checkSource = "#include <algorithm>\nint main() {\n  std::sort(a, a + n);\n}\n"

// fakeAnalyzer records batched analyzer requests and returns one result per
// requested name.
type fakeAnalyzer struct {
	mu       sync.Mutex
	requests []analyzer.Request
	results  map[string]analyzer.Result
	err      error
}

func (f *fakeAnalyzer) Analyze(_ context.Context, request analyzer.Request) (analyzer.Report, error) {
	f.mu.Lock()
	f.requests = append(f.requests, request)
	f.mu.Unlock()
	if f.err != nil {
		return analyzer.Report{}, f.err
	}
	report := analyzer.Report{Version: analyzer.ProtocolVersion}
	for _, name := range request.BannedNames {
		result, ok := f.results[name]
		if !ok {
			result = analyzer.Result{Name: name, Verdict: analyzer.VerdictUnsure, Evidence: []analyzer.Evidence{}}
		}
		result.Name = name
		report.Results = append(report.Results, result)
	}
	return report, nil
}

func (f *fakeAnalyzer) callCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.requests)
}

// countingSemantic records every dispatch-capable call. Tests assert it is
// never reached when a pair is decided by hard rules or refused before
// dispatch.
type countingSemantic struct {
	mu      sync.Mutex
	calls   int
	last    model.Request
	result  model.Result
	err     error
	onCheck func()
}

func (s *countingSemantic) Check(_ context.Context, request model.Request) (model.Result, error) {
	s.mu.Lock()
	s.calls++
	s.last = request
	hook := s.onCheck
	s.mu.Unlock()
	if hook != nil {
		hook()
	}
	return s.result, s.err
}

func (s *countingSemantic) callCount() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.calls
}

// memorySpend is a minimal budget.Store for pipeline unit tests.
type memorySpend struct {
	mu         sync.Mutex
	settled    int
	held       int
	nextID     int
	reserved   map[string]int
	reserveErr error
}

func (m *memorySpend) Reserve(_ context.Context, _ string, amountCents, capCents int, _ time.Time) (budget.Reservation, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.reserveErr != nil {
		return budget.Reservation{}, m.reserveErr
	}
	if m.settled+m.held+amountCents > capCents {
		return budget.Reservation{}, budget.ErrCapExceeded
	}
	m.nextID++
	id := "reservation-" + strconv.Itoa(m.nextID)
	if m.reserved == nil {
		m.reserved = make(map[string]int)
	}
	m.reserved[id] = amountCents
	m.held += amountCents
	return budget.Reservation{ID: id, ReservedCents: amountCents}, nil
}

func (m *memorySpend) Settle(_ context.Context, reservationID string, settledCents int, _ string, _ time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	held, ok := m.reserved[reservationID]
	if !ok {
		return budget.ErrReservationNotFound
	}
	delete(m.reserved, reservationID)
	m.held -= held
	m.settled += settledCents
	return nil
}

func (m *memorySpend) Release(_ context.Context, reservationID string, _ time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	held, ok := m.reserved[reservationID]
	if !ok {
		return budget.ErrReservationNotFound
	}
	delete(m.reserved, reservationID)
	m.held -= held
	return nil
}

func (m *memorySpend) CommittedCents(_ context.Context, _ string) (int, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.settled + m.held, nil
}

func knownPrices() budget.PriceSchedule {
	// One cent per 1K input and output tokens keeps the conservative
	// reservation for a bounded request inside the default 25-cent lab cap.
	return budget.PriceSchedule{InputCentsPer1K: 1, OutputCentsPer1K: 1}
}

func checkInput(constraints ...postgres.CheckConstraint) postgres.CheckInput {
	return postgres.CheckInput{
		SubmissionID: "submission-check-1",
		LabID:        "lab-check-1",
		Statement:    "Implement a stable sort without the standard algorithm.",
		Source:       checkSource,
		SourceSHA256: "abc123",
		Generation:   1,
		Revision:     1,
		Counted:      true,
		State:        "judged",
		Verdict:      "AC",
		Constraints:  constraints,
	}
}

func banListConstraint() postgres.CheckConstraint {
	return postgres.CheckConstraint{ID: "C1", Text: "Do not call `std::sort`.", DeductionCents: 300, Revision: 1}
}

func semanticConstraint() postgres.CheckConstraint {
	return postgres.CheckConstraint{ID: "C2", Text: "Implement merge sort.", DeductionCents: 400, Revision: 1}
}

// PA3-CHECK-01/02 and the zero-dispatch rule: a ban-list pair decided by the
// analyzer is never sent to the semantic model, and the model request carries
// only the semantic constraints.
func TestPipelineHardRulePairIsNeverDispatched(t *testing.T) {
	hard := &fakeAnalyzer{results: map[string]analyzer.Result{
		"std::sort": {
			Verdict: analyzer.VerdictViolation,
			Evidence: []analyzer.Evidence{
				{Line: 3, Text: "  std::sort(a, a + n);"},
			},
		},
	}}
	semantic := &countingSemantic{result: model.Result{
		Constraints: []model.ConstraintResult{{ConstraintID: "C2", Verdict: model.VerdictPass}},
		Attempts:    1, InputTokens: 100, OutputTokens: 20,
	}}
	pipeline := NewPipeline(CheckOptions{
		Analyzer: hard,
		Semantic: semantic,
		Budget:   budget.NewService(&memorySpend{}, budget.SystemClock{}, knownPrices()),
		Prices:   knownPrices(),
	})

	outcome, err := pipeline.Check(context.Background(), checkInput(banListConstraint(), semanticConstraint()))
	if err != nil {
		t.Fatalf("check: %v", err)
	}
	if hard.callCount() != 1 {
		t.Fatalf("analyzer calls = %d, want 1", hard.callCount())
	}
	if semantic.callCount() != 1 {
		t.Fatalf("semantic calls = %d, want exactly one for the semantic pair", semantic.callCount())
	}
	if len(semantic.last.Constraints) != 1 || semantic.last.Constraints[0].ID != "C2" {
		t.Fatalf("model constraints = %+v, want only C2", semantic.last.Constraints)
	}

	if len(outcome.Findings) != 2 {
		t.Fatalf("findings = %d, want 2", len(outcome.Findings))
	}
	banned, merge := outcome.Findings[0], outcome.Findings[1]
	if banned.ConstraintID != "C1" || banned.SourceKind != postgres.SourceKindHardRule ||
		banned.Verdict != "violation" || banned.CallIndex != -1 {
		t.Fatalf("ban-list finding = %+v", banned)
	}
	if len(banned.Evidence) != 1 || banned.Evidence[0].Line != 3 ||
		banned.Evidence[0].Text != "  std::sort(a, a + n);" {
		t.Fatalf("ban-list evidence = %+v", banned.Evidence)
	}
	if banned.DeductionCents != 300 {
		t.Fatalf("ban-list deduction = %d, want the TA-configured 300", banned.DeductionCents)
	}
	if merge.ConstraintID != "C2" || merge.SourceKind != postgres.SourceKindModel ||
		merge.Verdict != "pass" || merge.CallIndex != 0 {
		t.Fatalf("semantic finding = %+v", merge)
	}
	if merge.DeductionCents != 400 {
		t.Fatalf("semantic deduction = %d, want the TA-configured 400", merge.DeductionCents)
	}
	if len(outcome.Calls) != 1 {
		t.Fatalf("call records = %d, want 1", len(outcome.Calls))
	}
	if outcome.Calls[0].CostCents <= 0 {
		t.Fatalf("call cost = %d, want a settled positive cost", outcome.Calls[0].CostCents)
	}
}

// PA3-CHECK-06: a semantic pair is refused without dispatch when the price is
// unknown, the budget is exhausted or unsafe sanitization refuses the input.
func TestPipelineSemanticRefusalsDispatchNothing(t *testing.T) {
	semantic := &countingSemantic{result: model.Result{
		Constraints: []model.ConstraintResult{{ConstraintID: "C2", Verdict: model.VerdictPass}},
		Attempts:    1,
	}}
	unknownPrices := budget.NewService(&memorySpend{}, budget.SystemClock{}, budget.PriceSchedule{})
	exhausted := &memorySpend{settled: budget.DefaultLabCapCents}
	exhaustedPrices := budget.NewService(exhausted, budget.SystemClock{}, knownPrices())
	unterminated := checkInput(semanticConstraint())
	unterminated.Source = "int main() {\n/* never closed\n"

	cases := []struct {
		name    string
		input   postgres.CheckInput
		options CheckOptions
		cause   string
	}{
		{
			name:    "model-off",
			input:   checkInput(semanticConstraint()),
			options: CheckOptions{ModelOff: true, Semantic: semantic},
			cause:   checker.CauseModelOff,
		},
		{
			name:  "unknown-price",
			input: checkInput(semanticConstraint()),
			options: CheckOptions{
				Semantic: semantic,
				Budget:   unknownPrices,
			},
			cause: checker.CauseBudgetUnknownPrice,
		},
		{
			name:  "cap-exceeded",
			input: checkInput(semanticConstraint()),
			options: CheckOptions{
				Semantic: semantic,
				Budget:   exhaustedPrices,
				Prices:   knownPrices(),
			},
			cause: checker.CauseBudgetCapExceeded,
		},
		{
			name:    "budget-unavailable",
			input:   checkInput(semanticConstraint()),
			options: CheckOptions{Semantic: semantic},
			cause:   checker.CauseBudgetUnavailable,
		},
		{
			name:    "model-not-configured",
			input:   checkInput(semanticConstraint()),
			options: CheckOptions{Budget: budget.NewService(&memorySpend{}, budget.SystemClock{}, knownPrices())},
			cause:   checker.CauseModelNotConfigured,
		},
		{
			name:    "sanitize-unsafe",
			input:   unterminated,
			options: CheckOptions{Semantic: semantic, Budget: budget.NewService(&memorySpend{}, budget.SystemClock{}, knownPrices())},
			cause:   checker.CauseSanitizeUnsafe,
		},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			outcome, err := NewPipeline(testCase.options).Check(context.Background(), testCase.input)
			if err != nil {
				t.Fatalf("check: %v", err)
			}
			if len(outcome.Findings) != 1 {
				t.Fatalf("findings = %+v, want one unsure finding", outcome.Findings)
			}
			finding := outcome.Findings[0]
			if finding.Verdict != "unsure" || finding.UnsureCause == nil || *finding.UnsureCause != testCase.cause {
				t.Fatalf("finding = %+v, want unsure with cause %q", finding, testCase.cause)
			}
			if finding.DeductionCents != 400 {
				t.Fatalf("deduction = %d, want the TA-configured 400", finding.DeductionCents)
			}
			if finding.CallIndex != -1 || len(outcome.Calls) != 0 {
				t.Fatalf("refused pair recorded a dispatch: findings=%+v calls=%+v", finding, outcome.Calls)
			}
		})
	}
	if semantic.callCount() != 0 {
		t.Fatalf("semantic calls = %d, want 0 across every refusal", semantic.callCount())
	}
}

// A missing analyzer must not guess: ban-list pairs become unsure and no
// model call is made for them.
func TestPipelineBanListWithoutAnalyzerIsUnsure(t *testing.T) {
	semantic := &countingSemantic{}
	outcome, err := NewPipeline(CheckOptions{
		Analyzer: nil,
		Semantic: semantic,
		Budget:   budget.NewService(&memorySpend{}, budget.SystemClock{}, knownPrices()),
	}).Check(context.Background(), checkInput(banListConstraint()))
	if err != nil {
		t.Fatalf("check: %v", err)
	}
	if len(outcome.Findings) != 1 || outcome.Findings[0].Verdict != "unsure" ||
		outcome.Findings[0].UnsureCause == nil ||
		*outcome.Findings[0].UnsureCause != checker.CauseHardRuleUnavailable {
		t.Fatalf("finding = %+v", outcome.Findings)
	}
	if semantic.callCount() != 0 || len(outcome.Calls) != 0 {
		t.Fatalf("ban-list pair dispatched the model: calls=%d records=%+v", semantic.callCount(), outcome.Calls)
	}
}

// A provider failure becomes a distinct unsure cause; it never becomes a
// violation or a deduction.
func TestPipelineSemanticProviderFailureIsUnsure(t *testing.T) {
	semantic := &countingSemantic{err: model.ErrMissingAPIKey}
	pipeline := NewPipeline(CheckOptions{
		Semantic: semantic,
		Budget:   budget.NewService(&memorySpend{}, budget.SystemClock{}, knownPrices()),
		Prices:   knownPrices(),
	})
	outcome, err := pipeline.Check(context.Background(), checkInput(semanticConstraint()))
	if err != nil {
		t.Fatalf("check: %v", err)
	}
	if len(outcome.Findings) != 1 || outcome.Findings[0].Verdict != "unsure" ||
		outcome.Findings[0].UnsureCause == nil ||
		*outcome.Findings[0].UnsureCause != checker.CauseSemanticFailed {
		t.Fatalf("finding = %+v", outcome.Findings)
	}
	if len(outcome.Calls) != 0 {
		t.Fatalf("failed dispatch recorded call provenance: %+v", outcome.Calls)
	}
}

// A cancelled context is an operational condition, not a finding set.
func TestPipelineCancelledContextReturnsError(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, err := NewPipeline(CheckOptions{}).Check(ctx, checkInput(banListConstraint()))
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, want context.Canceled", err)
	}
}
