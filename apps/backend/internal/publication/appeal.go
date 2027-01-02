package publication

import (
	"errors"
	"time"
)

const AppealWindow = 7 * 24 * time.Hour

var (
	ErrDeductionNotFound     = errors.New("publication: deduction not found")
	ErrAppealNotFound        = errors.New("publication: appeal not found")
	ErrSourceNotFound        = errors.New("publication: source not found")
	ErrAppealWindowClosed    = errors.New("publication: appeal window closed")
	ErrAppealAlreadyExists   = errors.New("publication: deduction already appealed")
	ErrAppealAlreadyResolved = errors.New("publication: appeal already resolved")
	ErrRevisionConflict      = errors.New("publication: revision changed")
	ErrGradesNotPublished    = errors.New("publication: grades not published")
	ErrStudentRole           = errors.New("publication: student role required")
	ErrTARole                = errors.New("publication: TA role required")
	ErrActorNotFound         = errors.New("publication: actor not found")
)

type AppealConflict struct {
	Kind           error
	AppealID       string
	AppealDeadline time.Time
	Expected       int
	Current        int
}

func (e *AppealConflict) Error() string { return e.Kind.Error() }
func (e *AppealConflict) Unwrap() error { return e.Kind }

type AppealStatus string

const (
	AppealPending  AppealStatus = "pending"
	AppealAccepted AppealStatus = "accepted"
	AppealRejected AppealStatus = "rejected"
)

func (s AppealStatus) IsOutcome() bool {
	return s == AppealAccepted || s == AppealRejected
}

func AllowAppeal(publishedAt, now time.Time) error {
	if now.Before(publishedAt) {
		return ErrDeductionNotFound
	}
	deadline := publishedAt.Add(AppealWindow)
	if !now.Before(deadline) {
		return &AppealConflict{Kind: ErrAppealWindowClosed, AppealDeadline: deadline}
	}
	return nil
}

func CheckAppealRevision(appeal Appeal, expected int) error {
	if appeal.Status != AppealPending {
		return ErrAppealAlreadyResolved
	}
	if appeal.Revision != expected {
		return &AppealConflict{Kind: ErrRevisionConflict, Expected: expected, Current: appeal.Revision}
	}
	return nil
}

// Score uses the effective deduction total before clamping and preserves the
// approved adjustment relative to the formula score.
func Score(eligible bool, deductionTotal, adjustment int) (formula, effective int) {
	if eligible {
		formula = max(0, fullMarkHundredths-deductionTotal)
	}
	return formula, min(fullMarkHundredths, max(0, formula+adjustment))
}

type CreateAppeal struct {
	DeductionID string
	ActorID     string
	Key         string
	Explanation string
	Now         time.Time
}

type ResolveAppeal struct {
	DeductionID      string
	AppealID         string
	ActorID          string
	ExpectedRevision int
	Outcome          AppealStatus
	Reason           string
	Now              time.Time
}

type AdjustGrade struct {
	LabID                string
	StudentID            string
	ActorID              string
	ExpectedGradeVersion int
	TargetHundredths     int
	Reason               string
	Now                  time.Time
}

type Appeal struct {
	ID          string
	DeductionID string
	LabID       string
	StudentID   string
	Status      AppealStatus
	Explanation string
	Revision    int
	CreatedAt   time.Time
	Resolution  *AppealResolution
}

type AppealResolution struct {
	Outcome      AppealStatus
	Reason       string
	ResolvedAt   time.Time
	ResolvedBy   string
	GradeVersion int
}

type PublishedDeduction struct {
	ID string
	GradeDeduction
	EvidenceLines []int
	Removed       bool
	Appeal        *Appeal
}

type AppealItem struct {
	Appeal
	Deduction PublishedDeduction
}

type ManualAdjustment struct {
	AmountHundredths int
	Reason           string
	AdjustedAt       time.Time
	AdjustedBy       string
}

type GradeVersion struct {
	Version           int
	FormulaHundredths int
	GradeHundredths   int
	Cause             string
	ActorID           string
	Reason            *string
	CreatedAt         time.Time
}

type GradeDetail struct {
	LabID               string
	StudentID           string
	GradeHundredths     int
	FormulaHundredths   int
	GradeVersion        int
	PublishedAt         time.Time
	CountedSubmissionID *string
	Deductions          []PublishedDeduction
	ManualAdjustment    *ManualAdjustment
	Versions            []GradeVersion
}

type GradeRow struct {
	StudentID         string
	DisplayName       string
	GradeHundredths   int
	FormulaHundredths int
	GradeVersion      int
}
