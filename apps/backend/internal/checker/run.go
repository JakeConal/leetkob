package checker

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/JakeConal/leetkob/backend/internal/checker/hardrule"
	"github.com/JakeConal/leetkob/backend/internal/checker/schema"
	"github.com/JakeConal/leetkob/backend/internal/sandbox"
	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

// AnalyzeTimeout bounds one native analyzer invocation.
const AnalyzeTimeout = 30 * time.Second
const bundledParserPath = "/usr/local/bin/parser-launcher"

// HardRuleEngine turns one solution source into an analyzer-result.v1
// document. The CLI uses a NativeAnalyzer; tests inject a fake. A nil
// engine means hard rules cannot run, and every ban-list pair becomes
// unsure instead of a guessed verdict.
type HardRuleEngine interface {
	Analyze(ctx context.Context, source string) ([]byte, error)
}

// NativeAnalyzer runs the bundled libclang analyzer binary. The binary is
// built into the checker image; when it is absent the caller must fall back
// to unsure rather than compile on a trusted host.
type NativeAnalyzer struct {
	Binary        string
	CompilerArgs  []string
	Isolated      func(context.Context, string) ([]byte, error)
	bundledParser bool
}

// Analyze executes the analyzer against one temporary source file.
func (n *NativeAnalyzer) Analyze(ctx context.Context, source string) ([]byte, error) {
	if n != nil && n.Isolated != nil {
		return n.Isolated(ctx, source)
	}
	if n == nil || n.Binary == "" {
		return nil, errors.New("checker: analyzer binary is not configured")
	}
	tempDir, err := os.MkdirTemp("", "leetkob-checker-")
	if err != nil {
		return nil, fmt.Errorf("checker: analyzer temp dir: %w", err)
	}
	defer os.RemoveAll(tempDir)
	sourcePath := filepath.Join(tempDir, "source.cpp")
	if err := os.WriteFile(sourcePath, []byte(source), 0o600); err != nil {
		return nil, fmt.Errorf("checker: analyzer source file: %w", err)
	}
	analyzeCtx, cancel := context.WithTimeout(ctx, AnalyzeTimeout)
	defer cancel()
	return hardrule.RunAnalyzer(analyzeCtx, n.Binary, sourcePath, n.CompilerArgs)
}

// NewNativeAnalyzer wires the analyzer from CHECKER_ANALYZER (a prebuilt
// binary bundled in the image). Outside the hardened image an empty
// variable leaves hard-rule outcomes unsure.
func NewNativeAnalyzer(ctx context.Context) (*NativeAnalyzer, error) {
	// Broker mode is the secret-free candidate boundary: it has no provider
	// key and no Docker socket, so parsing must use the fixed in-image parser
	// launcher rather than the trusted Docker analyzer boundary. The marking
	// image can use the same verified launcher with a direct model transport.
	brokerMode := strings.TrimSpace(os.Getenv("MODEL_BROKER_URL")) != ""
	requireBundledParser := os.Getenv("CHECKER_REQUIRE_PARSER_ISOLATION") == "1"
	if !ModelOff() && !brokerMode && !requireBundledParser {
		if os.Getenv("CHECKER_ISOLATED_ANALYZER") != "1" {
			return nil, errors.New("checker: live evaluation requires CHECKER_ISOLATED_ANALYZER=1")
		}
		boundary := sandbox.New()
		boundary.Image = "leetkob-local-analyzer:pa3"
		return &NativeAnalyzer{Isolated: boundary.Analyze}, nil
	}
	binary := os.Getenv("CHECKER_ANALYZER")
	if requireBundledParser {
		if binary != bundledParserPath {
			return nil, errors.New("checker: hardened image requires the fixed parser launcher")
		}
		checkCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		check := exec.CommandContext(checkCtx, binary, "--check")
		check.Env = []string{}
		out, err := check.CombinedOutput()
		if err != nil {
			return nil, fmt.Errorf("checker: parser launcher self-check failed: %w: %s", err, strings.TrimSpace(string(out)))
		}
	}
	if binary == "" {
		return nil, nil
	}
	args, err := hardrule.CompilerArgs(ctx)
	if err != nil {
		return nil, fmt.Errorf("checker: compiler include paths: %w", err)
	}
	return &NativeAnalyzer{Binary: binary, CompilerArgs: args, bundledParser: requireBundledParser}, nil
}

// RunOptions configures one offline marking run.
type RunOptions struct {
	// Root is the dataset directory discovered generically.
	Root string
	// Predictions is the JSONL output path.
	Predictions string
	// Engine runs hard rules; nil yields unsure ban-list verdicts.
	Engine HardRuleEngine
	// Semantic runs semantic constraints; nil yields unsure semantic
	// verdicts. MODEL_OFF runs pass nil here.
	Semantic SemanticEngine
}

// Summary reports one run's bounded counts.
type Summary struct {
	Problems    int
	Solutions   int
	Constraints int
	Predictions int
	Pass        int
	Violation   int
	Unsure      int
	// UnsureCauses counts why an unsure prediction stayed undecided. The
	// keys are bounded semantic causes or checker-local reasons; no source
	// text, constraint text or label is included.
	UnsureCauses map[string]int
}

// Run discovers the dataset, decides every pair the offline core can
// decide and writes one validated JSONL prediction per solution and
// constraint. Ban-list constraints use the hard-rule analyzer; semantic
// constraints use the optional engine (nil under MODEL_OFF). Labels, tags,
// tests and scorer files are never read.
func Run(ctx context.Context, options RunOptions) (Summary, error) {
	if options.Root == "" || options.Predictions == "" {
		return Summary{}, errors.New("checker: dataset root and prediction path are required")
	}
	problems, err := Discover(options.Root)
	if err != nil {
		return Summary{}, err
	}
	summary := Summary{Problems: len(problems), UnsureCauses: map[string]int{}}
	predictions := make([]schema.Prediction, 0, 64)
	for _, problem := range problems {
		found, causes, err := analyseProblem(ctx, options, problem)
		if err != nil {
			return Summary{}, err
		}
		for cause, count := range causes {
			summary.UnsureCauses[cause] += count
		}
		summary.Solutions += len(problem.Solutions)
		summary.Constraints += len(problem.Constraints)
		predictions = append(predictions, found...)
	}
	summary.Predictions = len(predictions)
	summarise(&summary, predictions)
	if err := writePredictions(options.Predictions, predictions); err != nil {
		return Summary{}, err
	}
	return summary, nil
}

func summarise(summary *Summary, predictions []schema.Prediction) {
	for _, prediction := range predictions {
		switch prediction.Verdict {
		case schema.VerdictPass:
			summary.Pass++
		case schema.VerdictViolation:
			summary.Violation++
		default:
			summary.Unsure++
		}
	}
}

// analyseProblem produces the predictions for every solution of one
// problem.
func analyseProblem(ctx context.Context, options RunOptions, problem Problem) ([]schema.Prediction, map[string]int, error) {
	statement, err := readText(problem.StatementPath, maxStatementBytes, ErrStatementTooLarge)
	if err != nil {
		return nil, nil, err
	}
	predictions := make([]schema.Prediction, 0, len(problem.Solutions)*len(problem.Constraints))
	causes := map[string]int{}
	for _, solution := range problem.Solutions {
		found, solutionCauses, err := analyseSolution(ctx, options, problem, statement, solution)
		if err != nil {
			return nil, nil, err
		}
		for cause, count := range solutionCauses {
			causes[cause] += count
		}
		predictions = append(predictions, found...)
	}
	return predictions, causes, nil
}

// analyseSolution labels one solution against every constraint.
func analyseSolution(ctx context.Context, options RunOptions, problem Problem, statement string, solution Solution) ([]schema.Prediction, map[string]int, error) {
	if err := ctx.Err(); err != nil {
		if !errors.Is(err, context.DeadlineExceeded) {
			return nil, nil, err
		}
		predictions := make([]schema.Prediction, 0, len(problem.Constraints))
		for _, constraint := range problem.Constraints {
			predictions = append(predictions, predice(solution, constraint, nil, nil))
		}
		return predictions, map[string]int{"run-timeout": len(predictions)}, nil
	}
	source, err := readSolutionSource(solution.Path)
	if err != nil {
		return nil, nil, err
	}
	raw, analyzerErr := analyze(ctx, options.Engine, source)
	decisions, semanticConstraints := classifyConstraints(problem.Constraints, source, raw, analyzerErr)
	semanticFindings, semanticErr := checkSemantics(ctx, options.Semantic, problem, statement, source, semanticConstraints)
	if semanticErr != nil {
		// The engine error is a bounded diagnostic: it names no source text
		// and keeps the affected pairs unsure rather than guessing.
		slog.Warn("semantic check failed; affected pairs stay unsure",
			"lab", problem.ID, "solution", solution.ID, "error", semanticErr)
	}
	semanticIDs := make(map[string]struct{}, len(semanticConstraints))
	for _, constraint := range semanticConstraints {
		semanticIDs[constraint.ID] = struct{}{}
	}

	causes := map[string]int{}
	predictions := make([]schema.Prediction, 0, len(problem.Constraints))
	for _, constraint := range problem.Constraints {
		prediction := predice(solution, constraint, decisions, semanticFindings)
		if prediction.Verdict == schema.VerdictUnsure {
			causes[unsureCause(constraint, semanticIDs, decisions, semanticFindings, semanticErr)]++
		}
		predictions = append(predictions, prediction)
	}
	return predictions, causes, nil
}

// unsureCause names why one prediction stayed unsure without copying any
// source, constraint text or model output.
func unsureCause(constraint Constraint, semanticIDs map[string]struct{}, decisions map[string]hardrule.Decision, findings map[string]semantic.Finding, semanticErr error) string {
	if finding, ok := findings[constraint.ID]; ok && finding.UnsureCause != "" {
		return string(finding.UnsureCause)
	}
	if _, ok := semanticIDs[constraint.ID]; ok {
		if semanticErr != nil {
			return "engine-error"
		}
		return "semantic-missing"
	}
	if _, ok := decisions[constraint.ID]; ok {
		return "hard-rule-unsure"
	}
	return "hard-rule-unavailable"
}

// classifyConstraints splits the constraints into hard-rule decisions and
// semantic work. When the analyzer failed, ban-list constraints stay
// undecided (unsure) and only semantic constraints are collected.
func classifyConstraints(constraints []Constraint, source string, raw []byte, analyzerErr error) (map[string]hardrule.Decision, []semantic.Constraint) {
	decisions := make(map[string]hardrule.Decision, len(constraints))
	semanticConstraints := make([]semantic.Constraint, 0, len(constraints))
	for _, constraint := range constraints {
		decision := hardrule.Evaluate(constraint.Text, source, raw)
		if !decision.HardRule {
			semanticConstraints = append(semanticConstraints, semantic.Constraint{ID: constraint.ID, Text: constraint.Text})
			continue
		}
		if analyzerErr == nil {
			decisions[constraint.ID] = decision
		}
	}
	return decisions, semanticConstraints
}

// checkSemantics runs the optional semantic engine once per solution.
func checkSemantics(ctx context.Context, engine SemanticEngine, problem Problem, statement, source string, constraints []semantic.Constraint) (map[string]semantic.Finding, error) {
	findings := map[string]semantic.Finding{}
	if engine == nil || len(constraints) == 0 {
		return findings, nil
	}
	if err := ctx.Err(); err != nil {
		return findings, err
	}
	result, err := engine.Check(ctx, semantic.Input{
		LabID: problem.ID, Statement: statement,
		Constraints: constraints, Source: source,
	})
	if err != nil {
		return findings, err
	}
	for _, finding := range result.Findings {
		findings[finding.ConstraintID] = finding
	}
	return findings, nil
}

// predice assembles one prediction from the hard-rule and semantic results.
func predice(solution Solution, constraint Constraint, decisions map[string]hardrule.Decision, semanticFindings map[string]semantic.Finding) schema.Prediction {
	prediction := schema.Prediction{
		Solution: solution.ID, Constraint: constraint.ID, Evidence: []schema.Evidence{},
	}
	if decision, ok := decisions[constraint.ID]; ok {
		prediction.Verdict = decision.Verdict
		prediction.Evidence = decision.Evidence
	} else if finding, ok := semanticFindings[constraint.ID]; ok {
		applySemanticFinding(&prediction, finding)
	} else {
		prediction.Verdict = schema.VerdictUnsure
	}
	if prediction.Evidence == nil {
		prediction.Evidence = []schema.Evidence{}
	}
	return prediction
}

// readSolutionSource loads one bounded, valid-UTF-8 solution source.
func readSolutionSource(path string) (string, error) {
	info, err := os.Stat(path)
	if err != nil {
		return "", fmt.Errorf("checker: read solution: %w", err)
	}
	if info.Size() > maxSourceBytes {
		return "", fmt.Errorf("%w: %s", ErrSourceTooLarge, path)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", fmt.Errorf("checker: read solution: %w", err)
	}
	if !utf8.Valid(data) {
		return "", fmt.Errorf("%w: %s", ErrInvalidSource, path)
	}
	return string(data), nil
}

// applySemanticFinding copies one semantic verdict and its restored
// evidence into a prediction. Any non-violation outcome without evidence
// stays an unsure-compatible empty list.
func applySemanticFinding(prediction *schema.Prediction, finding semantic.Finding) {
	switch finding.Verdict {
	case semantic.VerdictPass:
		prediction.Verdict = schema.VerdictPass
	case semantic.VerdictViolation:
		prediction.Verdict = schema.VerdictViolation
		evidence := make([]schema.Evidence, 0, len(finding.Evidence))
		for _, item := range finding.Evidence {
			evidence = append(evidence, schema.Evidence{Line: item.Line, Text: item.Text})
		}
		prediction.Evidence = evidence
	default:
		prediction.Verdict = schema.VerdictUnsure
	}
}

// readText loads one bounded UTF-8 text file.
func readText(path string, limit int64, tooLarge error) (string, error) {
	info, err := os.Stat(path)
	if err != nil {
		return "", fmt.Errorf("checker: read text: %w", err)
	}
	if info.Size() > limit {
		return "", fmt.Errorf("%w: %s", tooLarge, path)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", fmt.Errorf("checker: read text: %w", err)
	}
	if !utf8.Valid(data) {
		return "", fmt.Errorf("%w: %s", ErrInvalidStatement, path)
	}
	return string(data), nil
}

// analyze runs the hard-rule engine once per solution. The error is not
// fatal: every ban-list pair becomes unsure for that solution.
func analyze(ctx context.Context, engine HardRuleEngine, source string) ([]byte, error) {
	if engine == nil {
		return nil, errors.New("checker: hard-rule analyzer is not configured")
	}
	raw, err := engine.Analyze(ctx, source)
	if err != nil {
		return nil, err
	}
	if _, err := hardrule.ParseResult(raw); err != nil {
		return nil, err
	}
	return raw, nil
}
