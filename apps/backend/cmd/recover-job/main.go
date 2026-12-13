// Command recover-job requeues one failed judge or check job after an operator
// resolves the underlying infrastructure fault. It requires DB-owner access,
// issues a fresh job ID fence, preserves submissions.received_at, creates no
// new submission, and never bypasses publication readiness gates.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/domain"
)

func main() {
	if err := run(os.Args[1:], os.Getenv, os.Stdout); err != nil {
		fmt.Fprintf(os.Stderr, "recover-job: %v\n", err)
		os.Exit(1)
	}
}

func run(args []string, getenv func(string) string, stdout io.Writer) error {
	fs := flag.NewFlagSet("recover-job", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	submissionID := fs.String("submission-id", "", "submission UUID whose failed job should be requeued")
	kindRaw := fs.String("kind", "judge", "job kind: judge or check")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() > 0 {
		return errors.New("unexpected positional arguments")
	}
	databaseURL := strings.TrimSpace(getenv("DATABASE_URL"))
	if databaseURL == "" {
		return errors.New("DATABASE_URL is required")
	}
	kind := domain.JobKind(strings.TrimSpace(*kindRaw))
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	store, err := postgres.New(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer store.Close()

	recovered, err := store.RequeueFailedJob(ctx, strings.TrimSpace(*submissionID), kind)
	if err != nil {
		return err
	}
	enc := json.NewEncoder(stdout)
	enc.SetEscapeHTML(false)
	return enc.Encode(recovered)
}
