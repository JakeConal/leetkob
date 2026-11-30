package publication

import (
	"errors"
	"time"
)

var (
	// ErrNotFound means the lab does not exist.
	ErrNotFound = errors.New("publication: lab not found")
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
	LabID   string
	ActorID string
	Now     time.Time
}

// Result is the committed publication summary.
type Result struct {
	LabID       string
	PublishedAt time.Time
	PublishedBy string
	Snapshots   []Snapshot
}
