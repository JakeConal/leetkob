// Command analyze-isolated adapts the worker's executable protocol to the
// existing qualified Docker analyzer. Source is parsed only inside that image.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/analyzer"
)

func run(ctx context.Context, input io.Reader, output io.Writer, boundary analyzer.Analyzer) error {
	raw, err := io.ReadAll(io.LimitReader(input, analyzer.MaxInputBytes+1))
	if err != nil || len(raw) > analyzer.MaxInputBytes {
		return errors.New("invalid analyzer request size")
	}
	var request struct {
		Source      string   `json:"source"`
		BannedNames []string `json:"bannedNames"`
	}
	if err := json.Unmarshal(raw, &request); err != nil {
		return errors.New("invalid analyzer request")
	}
	report, err := boundary.Analyze(ctx, analyzer.Request{Source: request.Source, BannedNames: request.BannedNames})
	if err != nil {
		return errors.New("isolated analyzer failed")
	}
	return json.NewEncoder(output).Encode(report)
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	boundary := analyzer.NewDocker(analyzer.DefaultImage)
	// Leave time for Docker cleanup before the worker's outer executable deadline.
	boundary.Timeout = analyzer.DefaultTimeout - 3*time.Second
	if err := run(ctx, os.Stdin, os.Stdout, boundary); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
