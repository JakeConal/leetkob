// Command checker is the dataset-independent marking command required by
// the PA#3 assignment: `checker --data <dir> --predictions <file>` with a
// Dockerfile and the MODEL_OFF=1 switch. It never reads labels, tags,
// tests or the scorer, and offline mode never calls a model: ban-list
// constraints are decided by the bundled libclang analyzer and semantic
// constraints are written as unsure.
//
// Exit codes: 2 invalid invocation or dataset; 0 a valid run (the marker
// runs the unmodified scorer separately; its exit 0 or 1 is valid, 2 is
// invalid input). No run is ever fabricated.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/checker"
)

const defaultRunTimeout = 10 * time.Minute
const maximumMarkingRunTimeout = 29 * time.Minute
const maximumDurationSeconds = uint64((1<<63 - 1) / time.Second)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("command", "checker")

	dataDir := flagString("data", "")
	predictionsPath := flagString("predictions", "")

	args, err := checker.ParseArgs(dataDir, predictionsPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "%v\n", err)
		fmt.Fprintf(os.Stderr, "usage: checker --data <dataset-dir> --predictions <output.jsonl>\n")
		os.Exit(2)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	runTimeout := runTimeoutFromEnv()
	ctx, cancel := context.WithTimeout(ctx, runTimeout)
	defer cancel()

	logger.Info("checker invocation validated",
		"data", args.DataDir,
		"predictions", args.PredictionsPath,
		"modelOff", args.ModelOff,
		"runTimeoutSeconds", int64(runTimeout/time.Second),
	)
	if args.ModelOff {
		logger.Info("MODEL_OFF=1 selected before any provider configuration; no network or credential access occurs")
	}

	engine, err := checker.NewNativeAnalyzer(ctx)
	if err != nil {
		if os.Getenv("CHECKER_REQUIRE_PARSER_ISOLATION") == "1" {
			fmt.Fprintf(os.Stderr, "checker: required parser isolation is unavailable: %v\n", err)
			os.Exit(2)
		}
		// Outside the hardened image a missing compiler configuration makes
		// hard rules unsure; it is not a fabrication and not a crash.
		logger.Warn("hard-rule analyzer unavailable; ban-list pairs will be unsure", "error", err)
	}
	var hardRules checker.HardRuleEngine
	if engine != nil {
		hardRules = engine
	} else if os.Getenv("CHECKER_REQUIRE_PARSER_ISOLATION") == "1" {
		fmt.Fprintln(os.Stderr, "checker: CHECKER_ANALYZER is not configured in the hardened image")
		os.Exit(2)
	} else {
		logger.Warn("CHECKER_ANALYZER is not set; ban-list pairs will be unsure")
	}

	semanticEngine, err := checker.NewSemanticEngineFromEnv(engine)
	if err != nil {
		fmt.Fprintf(os.Stderr, "%v\n", err)
		os.Exit(2)
	}
	if semanticEngine == nil {
		logger.Info("semantic pairs stay unsure (MODEL_OFF=1)")
	} else {
		logger.Info("semantic engine configured; prices and cap enforced before each call")
	}

	summary, err := checker.Run(ctx, checker.RunOptions{
		Root:        args.DataDir,
		Predictions: args.PredictionsPath,
		Engine:      hardRules,
		Semantic:    semanticEngine,
	})
	if err != nil {
		logger.Error("checker run failed", "error", err)
		os.Exit(2)
	}
	logger.Info("checker run complete",
		"problems", summary.Problems,
		"solutions", summary.Solutions,
		"constraints", summary.Constraints,
		"predictions", summary.Predictions,
		"pass", summary.Pass,
		"violation", summary.Violation,
		"unsure", summary.Unsure,
		"unsureCauses", summary.UnsureCauses,
	)
}

// runTimeoutFromEnv leaves time for marking output and honors the trusted
// workflow's separately bounded run window when the model broker is in use.
func runTimeoutFromEnv() time.Duration {
	raw := os.Getenv("RUN_TIMEOUT_SECONDS")
	if raw == "" {
		return defaultRunTimeout
	}
	seconds, err := strconv.ParseUint(raw, 10, 64)
	if err != nil || seconds < 1 {
		return defaultRunTimeout
	}
	marking := checker.ModelOff() || strings.TrimSpace(os.Getenv("MODEL_BROKER_URL")) == ""
	if marking && seconds > uint64(maximumMarkingRunTimeout/time.Second) {
		return maximumMarkingRunTimeout
	}
	if seconds > maximumDurationSeconds {
		return defaultRunTimeout
	}
	return time.Duration(seconds) * time.Second
}

func flagString(name, fallback string) string {
	// Minimal positional-free flag handling without the flag package's
	// help output, so the exit-code contract stays exact.
	for i := 1; i < len(os.Args); i++ {
		arg := os.Args[i]
		if arg == "--"+name || arg == "-"+name {
			if i+1 < len(os.Args) {
				return os.Args[i+1]
			}
		}
	}
	return fallback
}
