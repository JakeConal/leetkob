// Package publication is the pure whole-lab grading policy used at Publish.
// It reads finalized review decisions and returns immutable grade snapshots.
// It performs no storage, HTTP, or clock access.
package publication

import (
	"errors"
	"fmt"
	"sort"
)

// ErrReviewPending means a finding marked for mandatory review has no
// explicit TA decision. Publication must not guess a deduction.
var ErrReviewPending = errors.New("publication: required review is pending")

// Verdict is a checker or TA decision outcome.
type Verdict string

const (
	VerdictPass      Verdict = "pass"
	VerdictViolation Verdict = "violation"
	VerdictUnsure    Verdict = "unsure"
)

// Decision is one explicit TA decision attached to a finding.
type Decision struct {
	Verdict      Verdict
	Reason       string
	EvidenceLine *int
	ID           string
}

// Finding is the finalized checker and review state for one constraint.
// DeductionHundredths is the TA-authored configuration, never a model value.
type Finding struct {
	ConstraintID        string
	CheckerVerdict      Verdict
	DeductionHundredths int
	RequiredReview      bool
	Decision            *Decision
}

// Work is one student's frozen counted submission for the lab generation.
// Counted is false when the student has no counted Accepted submission.
type Work struct {
	UserID       string
	SubmissionID string
	Counted      bool
	JudgeVerdict string
	Findings     []Finding
}

// Deduction is one confirmed deduction in the published snapshot.
type Deduction struct {
	ConstraintID     string
	AmountHundredths int
	Reason           string
	EvidenceLine     *int
	DecisionID       string
}

// Snapshot is one student's immutable publication-time grade.
type Snapshot struct {
	UserID            string
	SubmissionID      string
	FormulaHundredths int
	GradeHundredths   int
	Deductions        []Deduction
}

const fullMarkHundredths = 1000

// Grades computes every roster member's formula grade. Only explicit TA
// violation decisions deduct the configured amount, once per constraint.
// Counted non-Accepted work and no submission yield 0.00.
func Grades(work []Work) ([]Snapshot, error) {
	snapshots := make([]Snapshot, 0, len(work))
	for _, student := range work {
		snapshot, err := gradeOne(student)
		if err != nil {
			return nil, err
		}
		snapshots = append(snapshots, snapshot)
	}
	sort.Slice(snapshots, func(i, j int) bool {
		return snapshots[i].UserID < snapshots[j].UserID
	})
	return snapshots, nil
}

func gradeOne(student Work) (Snapshot, error) {
	snapshot := Snapshot{UserID: student.UserID, SubmissionID: student.SubmissionID}
	if !student.Counted || student.JudgeVerdict != "AC" {
		return snapshot, nil
	}
	seen := make(map[string]bool, len(student.Findings))
	total := 0
	for _, finding := range student.Findings {
		if seen[finding.ConstraintID] {
			continue
		}
		seen[finding.ConstraintID] = true
		if finding.RequiredReview && finding.Decision == nil {
			return Snapshot{}, fmt.Errorf("%w: %s/%s", ErrReviewPending, student.SubmissionID, finding.ConstraintID)
		}
		if finding.Decision == nil || finding.Decision.Verdict != VerdictViolation {
			continue
		}
		if finding.DeductionHundredths < 0 || finding.DeductionHundredths > fullMarkHundredths {
			return Snapshot{}, fmt.Errorf("publication: deduction out of range for %s", finding.ConstraintID)
		}
		total += finding.DeductionHundredths
		snapshot.Deductions = append(snapshot.Deductions, Deduction{
			ConstraintID:     finding.ConstraintID,
			AmountHundredths: finding.DeductionHundredths,
			Reason:           finding.Decision.Reason,
			EvidenceLine:     finding.Decision.EvidenceLine,
			DecisionID:       finding.Decision.ID,
		})
	}
	sort.Slice(snapshot.Deductions, func(i, j int) bool {
		return snapshot.Deductions[i].ConstraintID < snapshot.Deductions[j].ConstraintID
	})
	snapshot.FormulaHundredths, snapshot.GradeHundredths = Score(true, total, 0)
	return snapshot, nil
}
