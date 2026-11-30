package broker

import (
	"errors"
	"fmt"
	"sync"
)

var errReservationNotFound = errors.New("broker: reservation not found")

// ledger atomically reserves the conservative call cost and one call against
// both lab and run ceilings. A failed reservation changes nothing, so an
// over-budget request cannot reach the provider.
type ledger struct {
	mu       sync.Mutex
	seq      uint64
	holds    map[string]*budgetHold
	labs     map[string]*budgetAccount
	runs     map[string]*budgetAccount
	labCap   int64
	runCap   int64
	labCalls int64
	runCalls int64
}

type budgetHold struct {
	id     string
	labID  string
	runID  string
	amount int64
	open   bool
}

type budgetAccount struct {
	settled  int64
	reserved int64
	calls    int64
}

func newLedger(labCap, runCap, maxCallsPerLab, maxCallsPerRun int64) *ledger {
	return &ledger{
		holds:    make(map[string]*budgetHold),
		labs:     make(map[string]*budgetAccount),
		runs:     make(map[string]*budgetAccount),
		labCap:   labCap,
		runCap:   runCap,
		labCalls: maxCallsPerLab,
		runCalls: maxCallsPerRun,
	}
}

// Reserve holds amount against both accounts. The call counters rise only
// when the reservation succeeds.
func (l *ledger) Reserve(labID, runID string, amount int64) (budgetHold, error) {
	if labID == "" || runID == "" || amount < 0 {
		return budgetHold{}, fmt.Errorf("broker: invalid reservation")
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	lab := l.account(l.labs, labID)
	run := l.account(l.runs, runID)
	if lab.calls >= l.labCalls || run.calls >= l.runCalls {
		return budgetHold{}, ErrCallCeiling
	}
	if !fits(lab, amount, l.labCap) || !fits(run, amount, l.runCap) {
		return budgetHold{}, ErrBudgetExceeded
	}
	l.seq++
	hold := budgetHold{
		id:     fmt.Sprintf("h%d", l.seq),
		labID:  labID,
		runID:  runID,
		amount: amount,
		open:   true,
	}
	l.holds[hold.id] = &hold
	lab.reserved += amount
	run.reserved += amount
	lab.calls++
	run.calls++
	return hold, nil
}

// Settle charges actual and releases the remainder. actual must not exceed
// the conservative hold.
func (l *ledger) Settle(hold budgetHold, actual int64) error {
	if actual < 0 || actual > hold.amount {
		return fmt.Errorf("broker: settled usage exceeds the reservation")
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	open, lab, run, err := l.open(hold.id)
	if err != nil {
		return err
	}
	lab.reserved -= open.amount
	run.reserved -= open.amount
	lab.settled += actual
	run.settled += actual
	open.open = false
	return nil
}

// Keep charges the full hold when usage is unknown, partial, or over-bound.
func (l *ledger) Keep(hold budgetHold) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	open, lab, run, err := l.open(hold.id)
	if err != nil {
		return err
	}
	lab.reserved -= open.amount
	run.reserved -= open.amount
	lab.settled += open.amount
	run.settled += open.amount
	open.open = false
	return nil
}

// Release drops a hold that provably never dispatched and returns its call.
func (l *ledger) Release(hold budgetHold) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	open, lab, run, err := l.open(hold.id)
	if err != nil {
		return err
	}
	lab.reserved -= open.amount
	run.reserved -= open.amount
	lab.calls--
	run.calls--
	open.open = false
	return nil
}

// LabSpent is settled spend plus open holds for one lab.
func (l *ledger) LabSpent(id string) int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return spent(l.labs[id])
}

// RunSpent is settled spend plus open holds for one run.
func (l *ledger) RunSpent(id string) int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return spent(l.runs[id])
}

// LabCalls is the number of reserved provider attempts for one lab.
func (l *ledger) LabCalls(id string) int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return calls(l.labs[id])
}

// RunCalls is the number of reserved provider attempts for one run.
func (l *ledger) RunCalls(id string) int64 {
	l.mu.Lock()
	defer l.mu.Unlock()
	return calls(l.runs[id])
}

func spent(account *budgetAccount) int64 {
	if account == nil {
		return 0
	}
	return account.settled + account.reserved
}

func calls(account *budgetAccount) int64 {
	if account == nil {
		return 0
	}
	return account.calls
}

func (l *ledger) account(accounts map[string]*budgetAccount, id string) *budgetAccount {
	account := accounts[id]
	if account == nil {
		account = &budgetAccount{}
		accounts[id] = account
	}
	return account
}

func (l *ledger) open(id string) (*budgetHold, *budgetAccount, *budgetAccount, error) {
	hold := l.holds[id]
	if hold == nil || !hold.open {
		return nil, nil, nil, errReservationNotFound
	}
	lab := l.labs[hold.labID]
	run := l.runs[hold.runID]
	if lab == nil || run == nil {
		return nil, nil, nil, errReservationNotFound
	}
	return hold, lab, run, nil
}

func fits(account *budgetAccount, amount, cap int64) bool {
	used := account.settled + account.reserved
	return used <= cap && amount <= cap-used
}
