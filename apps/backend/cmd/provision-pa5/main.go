// Command provision-pa5 creates the private synthetic directory for PA5.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
)

func main() {
	path := flag.String("credentials-file", privateFileName, "private .env.pa5-access.json path")
	flag.Parse()
	if flag.NArg() != 0 {
		flag.Usage()
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, os.Getenv("DATABASE_URL"), *path); err != nil {
		fmt.Fprintln(os.Stderr, "provision-pa5:", err)
		os.Exit(1)
	}
	fmt.Printf("Provisioned PA5 assessment directory with %d load students and 2 walkthrough students.\n", access.PA5LoadStudentCount)
}

func run(ctx context.Context, databaseURL, path string) error {
	if databaseURL == "" {
		return errors.New("DATABASE_URL is required")
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	store, err := postgres.New(ctx, databaseURL)
	if err != nil {
		return errors.New("invalid PostgreSQL configuration")
	}
	defer store.Close()
	if err := store.Ping(ctx); err != nil {
		return errors.New("could not connect to PostgreSQL")
	}
	file, err := loadOrCreateAccessFile(path)
	if err != nil {
		return err
	}
	plan, err := access.BuildPA5Plan(file)
	if err != nil {
		return err
	}
	if err := store.ApplyPA5Directory(ctx, plan); err != nil {
		if errors.Is(err, access.ErrPA5DirectoryConflict) {
			return err
		}
		var failure interface{ SQLState() string }
		if errors.As(err, &failure) {
			return fmt.Errorf("could not apply PA5 directory (PostgreSQL SQLSTATE %s)", failure.SQLState())
		}
		return errors.New("could not apply PA5 directory")
	}
	return nil
}
