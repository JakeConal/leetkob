package worker

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sort"
	"strconv"
	"strings"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/analyzer"
	"github.com/JakeConal/leetkob/backend/internal/budget"
	"github.com/JakeConal/leetkob/backend/internal/checker"
	"github.com/JakeConal/leetkob/backend/internal/model"
	"github.com/JakeConal/leetkob/backend/internal/review"
	"github.com/JakeConal/leetkob/backend/internal/sanitize"
)

// Environment names for the worker's constraint-check pipeline. MODEL_OFF is
// selected before any provider configuration or credential read. The two
// price variables are the verified per-1K-token prices in integer cents; an
// absent or zero price leaves the schedule unknown, which refuses semantic
// dispatch instead of charging zero.
const (
	EnvModelOff         = "MODEL_OFF"
	EnvAnalyzer         = "WORKER_ANALYZER"
	EnvInputPriceCents  = "MODEL_PRICE_INPUT_CENTS_PER_1K"
	EnvOutputPriceCents = "MODEL_PRICE_OUTPUT_CENTS_PER_1K"
)

// CheckOptions wires the worker's per-constraint checking pipeline. The zero
// value is offline and transport-free: no analyzer, no semantic port and no
// budget, so every pair becomes unsure with an explicit cause and nothing is
// dispatched.
type CheckOptions struct {
	// ModelOff is the single offline selection. When true the pipeline never
	// consults Semantic and never reserves budget, so no provider client or
	// credential can exist behind this value.
	ModelOff bool
	// Analyzer decides ban-list constraints. A nil analyzer yields unsure for
	// every ban-list pair rather than a guessed verdict.
	Analyzer analyzer.Analyzer
	// Semantic is the guarded model port. It is only called for semantic
	// constraints when ModelOff is false and a priced reservation succeeds.
	Semantic model.SemanticChecker
	// Budget reserves conservative spend before every semantic call.
	Budget checker.Budget
	// Prices are the verified per-1K-token prices used to record the settled
	// cost of a dispatch. They mirror the budget service's schedule.
	Prices budget.PriceSchedule
	// MaxOutputTokens bounds the provider output and the reservation. Zero
	// selects model.DefaultMaxOutputTokens.
	MaxOutputTokens int
	// Identities are known student account strings removed by the sanitizer
	// before any semantic transmission.
	Identities []string
}

// CheckOptionsFromEnv selects the worker's checking dependencies in the
// contract order: MODEL_OFF first, then the bundled analyzer, then (only when
// model use is enabled) non-secret provider configuration and a durable
// priced budget over the supplied store. No credential is read here;
// model.NewHTTPChecker reads the key lazily on the first real dispatch.
func CheckOptionsFromEnv(spend budget.Store) CheckOptions {
	options := CheckOptions{
		ModelOff:        checker.ModelOff(),
		Analyzer:        analyzerFromEnv(),
		MaxOutputTokens: model.DefaultMaxOutputTokens,
	}
	if options.ModelOff {
		// Offline selection happens before any provider configuration is
		// loaded. Hard rules still run; every semantic pair is unsure.
		return options
	}
	options.Prices = checkPricesFromEnv()
	if spend != nil {
		options.Budget = budget.NewService(spend, budget.SystemClock{}, options.Prices)
	}
	cfg, err := model.ConfigFromEnv()
	if err != nil {
		return options
	}
	semantic, err := model.NewHTTPChecker(cfg)
	if err != nil {
		return options
	}
	options.Semantic = semantic
	options.MaxOutputTokens = cfg.MaxOutputTokens
	return options
}

// analyzerFromEnv returns the bundled analyzer executable when configured. It
// never guesses a hard-rule verdict without one.
func analyzerFromEnv() analyzer.Analyzer {
	path := strings.TrimSpace(os.Getenv(EnvAnalyzer))
	if path == "" {
		path = strings.TrimSpace(os.Getenv(checker.EnvAnalyzerPath))
	}
	if path == "" {
		return nil
	}
	return checker.NewExecAnalyzer(path)
}

func checkPricesFromEnv() budget.PriceSchedule {
	return budget.PriceSchedule{
		InputCentsPer1K:  nonNegativeCents(EnvInputPriceCents),
		OutputCentsPer1K: nonNegativeCents(EnvOutputPriceCents),
	}
}

func nonNegativeCents(name string) int {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return 0
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 0 || value > 1_000_000 {
		return 0
	}
	return value
}

// Pipeline runs the same per-constraint selection the offline checker uses:
// ban-list constraints are decided only by the analyzer, and semantic
// constraints are sanitized and dispatched only behind a priced budget
// reservation. Every failure becomes an unsure cause; a model never sets a
// deduction.
type Pipeline struct {
	options CheckOptions
}

// NewPipeline returns a pipeline over the supplied options.
func NewPipeline(options CheckOptions) *Pipeline {
	if options.MaxOutputTokens <= 0 {
		options.MaxOutputTokens = model.DefaultMaxOutputTokens
	}
	return &Pipeline{options: options}
}

// Check decides every constraint of one submission and returns the
// revision-bound findings plus at most one provider call record. The store
// re-checks that the submission is still current counted Accepted work before
// writing anything.
func (p *Pipeline) Check(ctx context.Context, input postgres.CheckInput) (postgres.CheckOutcome, error) {
	if err := ctx.Err(); err != nil {
		return postgres.CheckOutcome{}, fmt.Errorf("worker: check cancelled: %w", err)
	}
	constraints := make([]checker.Constraint, 0, len(input.Constraints))
	for _, constraint := range input.Constraints {
		constraints = append(constraints, checker.Constraint{
			ID:          constraint.ID,
			Text:        constraint.Text,
			BannedNames: checker.BannedNames(constraint.Text),
		})
	}

	hard := p.decideHardRules(ctx, input.Source, constraints)
	semantic, call := p.decideSemantic(ctx, input.LabID, input.Statement, input.Source, constraints)

	outcome := postgres.CheckOutcome{Findings: make([]postgres.CheckFinding, 0, len(constraints))}
	modelCallIndex := -1
	if call != nil {
		outcome.Calls = append(outcome.Calls, *call)
		modelCallIndex = 0
	}
	for _, constraint := range constraints {
		decided := chooseDecision(constraint, hard, semantic)
		sourceKind := postgres.SourceKindModel
		if checker.IsBanListConstraint(constraint.Text) {
			sourceKind = postgres.SourceKindHardRule
		}
		finding := postgres.CheckFinding{
			ConstraintID:       constraint.ID,
			ConstraintRevision: revisionOf(input, constraint.ID),
			SourceKind:         sourceKind,
			Verdict:            string(decided.verdict),
			Evidence:           reviewEvidence(decided.evidence),
			DeductionCents:     deductionOf(input, constraint.ID),
			CallIndex:          -1,
		}
		if sourceKind == postgres.SourceKindModel {
			finding.CallIndex = modelCallIndex
		}
		if decided.cause != "" {
			cause := decided.cause
			finding.UnsureCause = &cause
		}
		outcome.Findings = append(outcome.Findings, finding)
	}
	return outcome, nil
}

// revisionOf and deductionOf read TA-authored lab values only. A missing
// constraint is a programming error the store rejects, never a guessed
// deduction.
func revisionOf(input postgres.CheckInput, constraintID string) int {
	for _, constraint := range input.Constraints {
		if constraint.ID == constraintID {
			return constraint.Revision
		}
	}
	return input.Revision
}

func deductionOf(input postgres.CheckInput, constraintID string) int {
	for _, constraint := range input.Constraints {
		if constraint.ID == constraintID {
			return constraint.DeductionCents
		}
	}
	return 0
}

// checkDecision is the internal verdict for one solution/constraint pair. The
// cause is diagnostic only: it explains why a pair stayed unsure and is never
// a deduction.
type checkDecision struct {
	verdict  checker.Verdict
	evidence []checker.Evidence
	cause    string
}

func unsureDecision(cause string) checkDecision {
	return checkDecision{verdict: checker.VerdictUnsure, cause: cause}
}

// chooseDecision is the shared rule: ban-list constraints use hard rules
// only, semantic constraints use the model only behind a priced reservation.
// A missing decision is never guessed.
func chooseDecision(constraint checker.Constraint, hard, semantic map[string]checkDecision) checkDecision {
	if checker.IsBanListConstraint(constraint.Text) {
		if decided, ok := hard[constraint.ID]; ok {
			return decided
		}
		return unsureDecision(checker.CauseBanListWithoutNames)
	}
	if decided, ok := semantic[constraint.ID]; ok {
		return decided
	}
	return unsureDecision(checker.CauseSemanticIncomplete)
}

// decideHardRules groups every banned name for one solution into bounded
// analyzer batches. A decided pair makes no model call.
func (p *Pipeline) decideHardRules(ctx context.Context, source string, constraints []checker.Constraint) map[string]checkDecision {
	banLists := make([]checker.Constraint, 0, len(constraints))
	for _, constraint := range constraints {
		if checker.IsBanListConstraint(constraint.Text) {
			banLists = append(banLists, constraint)
		}
	}
	if len(banLists) == 0 {
		return nil
	}

	decisions := make(map[string]checkDecision, len(banLists))
	for _, constraint := range banLists {
		if len(constraint.BannedNames) == 0 {
			decisions[constraint.ID] = unsureDecision(checker.CauseBanListWithoutNames)
		}
	}

	report, cause := p.analyzeBannedNames(ctx, source, banLists)
	if cause != "" {
		for _, constraint := range banLists {
			if len(constraint.BannedNames) == 0 {
				continue
			}
			decisions[constraint.ID] = unsureDecision(cause)
		}
		return decisions
	}

	byName := make(map[string]analyzer.Result, len(report.Results))
	for _, result := range report.Results {
		byName[result.Name] = result
	}
	lines := sourceLines(source)
	for _, constraint := range banLists {
		if len(constraint.BannedNames) == 0 {
			continue
		}
		verdict := checker.VerdictPass
		cause := ""
		var evidence []checker.Evidence
		for _, name := range constraint.BannedNames {
			result, ok := byName[name]
			if !ok {
				verdict = checker.VerdictUnsure
				cause = checker.CauseSemanticIncomplete
				continue
			}
			switch result.Verdict {
			case analyzer.VerdictViolation:
				verdict = checker.VerdictViolation
				mapped, ok := mapHardRuleEvidence(result.Evidence, lines)
				if !ok {
					verdict = checker.VerdictUnsure
					cause = checker.CauseHardRuleEvidenceBad
					continue
				}
				evidence = append(evidence, mapped...)
			case analyzer.VerdictPass:
				// A pass never overrides another name's violation.
			default:
				if verdict != checker.VerdictViolation {
					verdict = checker.VerdictUnsure
					cause = checker.CauseHardRuleUnavailable
				}
			}
		}
		if verdict == checker.VerdictViolation {
			decisions[constraint.ID] = checkDecision{
				verdict:  checker.VerdictViolation,
				evidence: boundEvidence(evidence),
			}
			continue
		}
		if verdict == checker.VerdictUnsure {
			decisions[constraint.ID] = unsureDecision(cause)
			continue
		}
		decisions[constraint.ID] = checkDecision{verdict: checker.VerdictPass}
	}
	return decisions
}

// analyzeBannedNames calls the analyzer once per bounded batch of unique
// banned names. A tooling failure returns a cause and no partial verdicts.
func (p *Pipeline) analyzeBannedNames(ctx context.Context, source string, constraints []checker.Constraint) (analyzer.Report, string) {
	if p.options.Analyzer == nil {
		return analyzer.Report{}, checker.CauseHardRuleUnavailable
	}
	names := make([]string, 0, analyzer.MaxBannedNames)
	seen := make(map[string]bool)
	for _, constraint := range constraints {
		for _, name := range constraint.BannedNames {
			if seen[name] {
				continue
			}
			seen[name] = true
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return analyzer.Report{}, checker.CauseBanListWithoutNames
	}

	var results []analyzer.Result
	for start := 0; start < len(names); start += analyzer.MaxBannedNames {
		end := start + analyzer.MaxBannedNames
		if end > len(names) {
			end = len(names)
		}
		if err := ctx.Err(); err != nil {
			return analyzer.Report{}, checker.CauseHardRuleUnavailable
		}
		report, err := p.options.Analyzer.Analyze(ctx, analyzer.Request{
			Source:      source,
			BannedNames: names[start:end],
		})
		if err != nil {
			return analyzer.Report{}, checker.CauseHardRuleUnavailable
		}
		results = append(results, report.Results...)
	}
	return analyzer.Report{Version: analyzer.ProtocolVersion, Results: results}, ""
}

// decideSemantic decides every non-ban-list constraint. It returns the
// decision per constraint ID plus the provider call record when a dispatch
// actually happened.
func (p *Pipeline) decideSemantic(ctx context.Context, labID, statement, source string, constraints []checker.Constraint) (map[string]checkDecision, *postgres.CheckCall) {
	semantic := make([]checker.Constraint, 0, len(constraints))
	for _, constraint := range constraints {
		if !checker.IsBanListConstraint(constraint.Text) {
			semantic = append(semantic, constraint)
		}
	}
	if len(semantic) == 0 {
		return nil, nil
	}

	fail := func(cause string) map[string]checkDecision {
		decisions := make(map[string]checkDecision, len(semantic))
		for _, constraint := range semantic {
			decisions[constraint.ID] = unsureDecision(cause)
		}
		return decisions
	}

	if p.options.ModelOff {
		// Selection happens before any provider client or credential read.
		// No transport method is reachable behind this branch.
		return fail(checker.CauseModelOff), nil
	}

	sanitizedSource, err := sanitize.Source(source, p.options.Identities)
	if err != nil || sanitizedSource.Unsafe {
		return fail(checker.CauseSanitizeUnsafe), nil
	}
	sanitizedStatement, err := sanitize.Text(statement, p.options.Identities)
	if err != nil || sanitizedStatement.Unsafe {
		return fail(checker.CauseSanitizeUnsafe), nil
	}
	if p.options.Semantic == nil {
		return fail(checker.CauseModelNotConfigured), nil
	}
	if p.options.Budget == nil {
		return fail(checker.CauseBudgetUnavailable), nil
	}

	request := model.Request{
		Statement:   sanitizedStatement.Source,
		Source:      sanitizedSource.Source,
		Constraints: make([]model.Constraint, 0, len(semantic)),
	}
	for _, constraint := range semantic {
		text, err := sanitize.Text(constraint.Text, p.options.Identities)
		if err != nil || text.Unsafe {
			return fail(checker.CauseSanitizeUnsafe), nil
		}
		request.Constraints = append(request.Constraints, model.Constraint{ID: constraint.ID, Text: text.Source})
	}

	maxOutputTokens := p.options.MaxOutputTokens
	if maxOutputTokens <= 0 {
		maxOutputTokens = model.DefaultMaxOutputTokens
	}
	// The bound covers the first dispatch plus at most one repair retry, the
	// system prompt and the bounded echo of a rejected response. A token is
	// at least one byte, so byte length is a conservative maximum.
	maxInputTokens := 2*(len(request.Statement)+len(request.Source)+len(request.Constraints)*256) + 8192
	reservation, err := p.options.Budget.ReserveForCall(ctx, labID, maxInputTokens, 2*maxOutputTokens)
	if err != nil {
		switch {
		case errors.Is(err, budget.ErrUnknownPrice):
			return fail(checker.CauseBudgetUnknownPrice), nil
		case errors.Is(err, budget.ErrCapExceeded):
			return fail(checker.CauseBudgetCapExceeded), nil
		default:
			return fail(checker.CauseBudgetFailed), nil
		}
	}

	result, checkErr := p.options.Semantic.Check(ctx, request)
	if checkErr != nil {
		// No provider usage is known after a pre-dispatch refusal or a
		// transport error owned by the port; release rather than charge.
		_ = p.options.Budget.Release(ctx, reservation)
		if errors.Is(checkErr, model.ErrModelOff) {
			return fail(checker.CauseModelOffAfterSelect), nil
		}
		return fail(checker.CauseSemanticFailed), nil
	}

	usage := budget.Usage{
		InputTokens:  result.InputTokens,
		OutputTokens: result.OutputTokens,
		Known:        result.Attempts > 0 && (result.InputTokens > 0 || result.OutputTokens > 0),
	}
	// Settlement failure does not change the verdict; the reservation remains
	// charged by the durable store's contract.
	_ = p.options.Budget.Settle(ctx, reservation, usage, result.ProviderRequestID)

	call := &postgres.CheckCall{
		ReservationID:     reservation.ID,
		ProviderRequestID: result.ProviderRequestID,
		Model:             result.Model,
		InputTokens:       result.InputTokens,
		OutputTokens:      result.OutputTokens,
		ElapsedMs:         int(result.Elapsed.Milliseconds()),
		CostCents:         settledCents(reservation, usage, p.options.Prices),
	}

	lines := sanitizedLines(source)
	byID := make(map[string]model.ConstraintResult, len(result.Constraints))
	for _, constraint := range result.Constraints {
		byID[constraint.ConstraintID] = constraint
	}
	decisions := make(map[string]checkDecision, len(semantic))
	for _, constraint := range semantic {
		decided, ok := byID[constraint.ID]
		if !ok {
			decisions[constraint.ID] = unsureDecision(checker.CauseSemanticIncomplete)
			continue
		}
		switch decided.Verdict {
		case model.VerdictPass:
			decisions[constraint.ID] = checkDecision{verdict: checker.VerdictPass}
		case model.VerdictViolation:
			evidence, ok := mapSemanticEvidence(decided.Evidence, lines)
			if !ok {
				decisions[constraint.ID] = unsureDecision(checker.CauseEvidenceInvalid)
				continue
			}
			decisions[constraint.ID] = checkDecision{verdict: checker.VerdictViolation, evidence: evidence}
		case model.VerdictUnsure:
			cause := checker.CauseSemanticFailed
			if decided.Cause != "" {
				cause = string(decided.Cause)
			}
			decisions[constraint.ID] = unsureDecision(cause)
		default:
			decisions[constraint.ID] = unsureDecision(checker.CauseSemanticIncomplete)
		}
	}
	return decisions, call
}

// mapHardRuleEvidence converts analyzer evidence into finding evidence using
// the original line text. The analyzer validates against the same source, so
// this only re-checks the line bound.
func mapHardRuleEvidence(evidence []analyzer.Evidence, lines []string) ([]checker.Evidence, bool) {
	mapped := make([]checker.Evidence, 0, len(evidence))
	for _, item := range evidence {
		if item.Line < 1 || item.Line > len(lines) {
			return nil, false
		}
		text := lines[item.Line-1]
		if strings.TrimSpace(text) == "" {
			return nil, false
		}
		mapped = append(mapped, checker.Evidence{Line: item.Line, Text: text})
	}
	if len(mapped) == 0 {
		return nil, false
	}
	return mapped, true
}

// mapSemanticEvidence maps a validated model citation back to the original
// source line. Line numbers survive sanitization because comments are
// replaced with spaces, never newlines.
func mapSemanticEvidence(evidence []model.Evidence, lines []string) ([]checker.Evidence, bool) {
	mapped := make([]checker.Evidence, 0, len(evidence))
	for _, item := range evidence {
		if item.Line < 1 || item.Line > len(lines) {
			return nil, false
		}
		text := lines[item.Line-1]
		if strings.TrimSpace(text) == "" {
			return nil, false
		}
		mapped = append(mapped, checker.Evidence{Line: item.Line, Text: text})
	}
	if len(mapped) == 0 {
		return nil, false
	}
	return boundEvidence(mapped), true
}

func reviewEvidence(evidence []checker.Evidence) []review.Evidence {
	if len(evidence) == 0 {
		return nil
	}
	mapped := make([]review.Evidence, 0, len(evidence))
	for _, item := range evidence {
		mapped = append(mapped, review.Evidence{Line: item.Line, Text: item.Text})
	}
	return mapped
}

// sourceLines keeps one-based original line mapping and removes a trailing
// CR from CRLF sources.
func sourceLines(source string) []string {
	parts := strings.Split(source, "\n")
	for i, line := range parts {
		parts[i] = strings.TrimSuffix(line, "\r")
	}
	return parts
}

// sanitizedLines mirrors model's line numbering, which removes a single
// trailing newline before splitting.
func sanitizedLines(source string) []string {
	normalized := strings.ReplaceAll(source, "\r\n", "\n")
	normalized = strings.TrimSuffix(normalized, "\n")
	if normalized == "" {
		return nil
	}
	return strings.Split(normalized, "\n")
}

func boundEvidence(evidence []checker.Evidence) []checker.Evidence {
	seen := make(map[int]int, len(evidence))
	unique := make([]checker.Evidence, 0, len(evidence))
	for _, item := range evidence {
		if index, ok := seen[item.Line]; ok {
			if item.Text < unique[index].Text {
				unique[index] = item
			}
			continue
		}
		seen[item.Line] = len(unique)
		unique = append(unique, item)
	}
	sort.Slice(unique, func(i, j int) bool {
		if unique[i].Line != unique[j].Line {
			return unique[i].Line < unique[j].Line
		}
		return unique[i].Text < unique[j].Text
	})
	if len(unique) > analyzer.MaxEvidencePerResult {
		unique = unique[:analyzer.MaxEvidencePerResult]
	}
	return unique
}

// settledCents mirrors budget.Service.Settle's arithmetic so the restricted
// call record states the same amount that was settled. Unknown usage remains
// charged at the reserved maximum.
func settledCents(reservation budget.Reservation, usage budget.Usage, prices budget.PriceSchedule) int {
	if !usage.Known {
		return reservation.ReservedCents
	}
	if !prices.Known() || usage.InputTokens < 0 || usage.OutputTokens < 0 {
		return reservation.ReservedCents
	}
	settled := ceilDiv(usage.InputTokens*prices.InputCentsPer1K, 1000) +
		ceilDiv(usage.OutputTokens*prices.OutputCentsPer1K, 1000)
	if settled < 0 {
		settled = 0
	}
	if settled > reservation.ReservedCents {
		settled = reservation.ReservedCents
	}
	return settled
}

func ceilDiv(value, divisor int) int {
	if value <= 0 {
		return 0
	}
	return (value + divisor - 1) / divisor
}
