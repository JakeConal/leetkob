package publication

import (
	"errors"
	"time"
)

var (
	// ErrNotFound means the lab does not exist.
	ErrNotFound = errors.New("publication: lab not found")
	// ErrGradeNotFound means the caller has no visible published grade.
	ErrGradeNotFound = errors.New("publication: published grade not found")
	// ErrIdempotencyMismatch means a key was reused with different content.
	ErrIdempotencyMismatch = errors.New("publication: idempotency key mismatch")
	// ErrStillOpen means the server clock has not reached the deadline.
	ErrStillOpen = errors.New("publication: lab is still open")
	// ErrProcessingIncomplete means counted work, judge or check results are
	// missing, failed or unfinished.
	ErrProcessingIncomplete = errors.New("publication: lab processing is incomplete")
	// ErrReviewsPending means a required review has no explicit decision.
	ErrReviewsPending = errors.New("publication: required reviews are pending")
	// ErrAlreadyPublished means a publication snapshot already exists.
	ErrAlreadyPublished = errors.New("publication: lab is already published")
)

// PublishInput is one authorized publication attempt. The caller supplies
// server time and identity; storage owns all locks and writes.
type PublishInput struct {
	LabID          string
	ActorID        string
	Now            time.Time
	IdempotencyKey string
	Fingerprint    string
}

// Result is the committed publication summary.
type Result struct {
	LabID       string
	PublishedAt time.Time
	PublishedBy string
	Snapshots   []Snapshot
	Replay      bool
}

// GradeDeduction is one published student-visible deduction.
type GradeDeduction struct {
	ConstraintID     string
	AmountHundredths int
	Reason           string
}

// GradeView is the owner-only published result projection.
type GradeView struct {
	LabID             string
	GradeHundredths   int
	FormulaHundredths int
	Deductions        []GradeDeduction
}
