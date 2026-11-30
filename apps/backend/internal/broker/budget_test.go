package broker

import (
	"errors"
	"sync"
	"sync/atomic"
	"testing"
)

func TestLedgerReservationsAreAtomicAcrossLabAndRun(t *testing.T) {
	ledger := newLedger(10, 10, 100, 100)
	const attempts = 40
	var admitted atomic.Int32
	var wait sync.WaitGroup
	errs := make(chan error, attempts)
	for i := 0; i < attempts; i++ {
		wait.Add(1)
		go func() {
			defer wait.Done()
			_, err := ledger.Reserve("lab-1", "run-1", 1)
			if err == nil {
				admitted.Add(1)
				return
			}
			if !errors.Is(err, ErrBudgetExceeded) && !errors.Is(err, ErrCallCeiling) {
				errs <- err
			}
		}()
	}
	wait.Wait()
	close(errs)
	for err := range errs {
		t.Errorf("Reserve: %v", err)
	}
	if admitted.Load() != 10 {
		t.Fatalf("admitted = %d, want 10", admitted.Load())
	}
	if ledger.LabSpent("lab-1") != 10 || ledger.RunSpent("run-1") != 10 {
		t.Fatalf("spend lab=%d run=%d", ledger.LabSpent("lab-1"), ledger.RunSpent("run-1"))
	}
	if ledger.LabCalls("lab-1") != 10 || ledger.RunCalls("run-1") != 10 {
		t.Fatalf("calls lab=%d run=%d", ledger.LabCalls("lab-1"), ledger.RunCalls("run-1"))
	}
}

func TestLedgerRunCeilingIsIndependentOfAnotherRun(t *testing.T) {
	ledger := newLedger(100, 10, 100, 100)
	if _, err := ledger.Reserve("lab-1", "run-1", 10); err != nil {
		t.Fatal(err)
	}
	if _, err := ledger.Reserve("lab-1", "run-1", 1); !errors.Is(err, ErrBudgetExceeded) {
		t.Fatalf("same-run over-cap err = %v", err)
	}
	if _, err := ledger.Reserve("lab-1", "run-2", 10); err != nil {
		t.Fatalf("another run: %v", err)
	}
}

func TestLedgerSettleKeepsAndRelease(t *testing.T) {
	ledger := newLedger(250_000, 250_000, 10, 10)
	settled, err := ledger.Reserve("lab-1", "run-1", 100)
	if err != nil {
		t.Fatal(err)
	}
	if err := ledger.Settle(settled, 40); err != nil {
		t.Fatal(err)
	}
	if ledger.LabSpent("lab-1") != 40 || ledger.RunSpent("run-1") != 40 {
		t.Fatalf("settle lab=%d run=%d", ledger.LabSpent("lab-1"), ledger.RunSpent("run-1"))
	}
	kept, err := ledger.Reserve("lab-1", "run-2", 100)
	if err != nil {
		t.Fatal(err)
	}
	if err := ledger.Keep(kept); err != nil {
		t.Fatal(err)
	}
	if ledger.LabSpent("lab-1") != 140 {
		t.Fatalf("keep lab = %d, want 140", ledger.LabSpent("lab-1"))
	}
	released, err := ledger.Reserve("lab-1", "run-3", 15)
	if err != nil {
		t.Fatal(err)
	}
	if err := ledger.Release(released); err != nil {
		t.Fatal(err)
	}
	if ledger.LabSpent("lab-1") != 140 || ledger.LabCalls("lab-1") != 2 {
		t.Fatalf("release spend=%d calls=%d", ledger.LabSpent("lab-1"), ledger.LabCalls("lab-1"))
	}
	if err := ledger.Settle(settled, 1); err == nil {
		t.Fatal("a closed reservation could be settled twice")
	}
}
