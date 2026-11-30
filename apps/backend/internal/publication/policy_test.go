package publication

import (
	"errors"
	"testing"
)

func TestGradesDeductConfirmedConfiguredViolationsOnce(t *testing.T) {
	decision := &Decision{Verdict: VerdictViolation, Reason: "confirmed in source"}
	snapshots, err := Grades([]Work{{
		UserID: "student-1", SubmissionID: "sub-1", Counted: true, JudgeVerdict: "AC",
		Findings: []Finding{
			{ConstraintID: "C1", CheckerVerdict: VerdictViolation, DeductionHundredths: 300, RequiredReview: true, Decision: decision},
			// A repeated constraint row must not deduct twice.
			{ConstraintID: "C1", CheckerVerdict: VerdictViolation, DeductionHundredths: 300, RequiredReview: true, Decision: decision},
			{ConstraintID: "C2", CheckerVerdict: VerdictPass, DeductionHundredths: 250},
		},
	}})
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshots) != 1 {
		t.Fatalf("snapshots = %d, want one", len(snapshots))
	}
	got := snapshots[0]
	if got.FormulaHundredths != 700 || got.GradeHundredths != 700 {
		t.Fatalf("grade = %d formula = %d, want 7.00", got.GradeHundredths, got.FormulaHundredths)
	}
	if len(got.Deductions) != 1 || got.Deductions[0].ConstraintID != "C1" || got.Deductions[0].AmountHundredths != 300 || got.Deductions[0].Reason != "confirmed in source" {
		t.Fatalf("deductions = %+v, want exactly C1/3.00", got.Deductions)
	}
}

func TestGradesIgnoreRejectedViolationsAndUnsampledPasses(t *testing.T) {
	snapshots, err := Grades([]Work{{
		UserID: "student-1", SubmissionID: "sub-1", Counted: true, JudgeVerdict: "AC",
		Findings: []Finding{
			{ConstraintID: "C1", CheckerVerdict: VerdictViolation, DeductionHundredths: 300, RequiredReview: true,
				Decision: &Decision{Verdict: VerdictPass, Reason: "TA rejected the checker finding"}},
			{ConstraintID: "C2", CheckerVerdict: VerdictPass, DeductionHundredths: 250},
			{ConstraintID: "C3", CheckerVerdict: VerdictUnsure, DeductionHundredths: 150, RequiredReview: true,
				Decision: &Decision{Verdict: VerdictViolation, Reason: "TA confirmed on the source"}},
		},
	}})
	if err != nil {
		t.Fatal(err)
	}
	got := snapshots[0]
	if got.FormulaHundredths != 850 || got.GradeHundredths != 850 {
		t.Fatalf("grade = %d formula = %d, want 8.50 from only the confirmed C3", got.GradeHundredths, got.FormulaHundredths)
	}
	if len(got.Deductions) != 1 || got.Deductions[0].ConstraintID != "C3" || got.Deductions[0].AmountHundredths != 150 {
		t.Fatalf("deductions = %+v, want only confirmed C3", got.Deductions)
	}
}

func TestGradesClampAtZeroAndDeduplicateConstraints(t *testing.T) {
	decision := &Decision{Verdict: VerdictViolation, Reason: "confirmed"}
	snapshots, err := Grades([]Work{{
		UserID: "student-1", SubmissionID: "sub-1", Counted: true, JudgeVerdict: "AC",
		Findings: []Finding{
			{ConstraintID: "C1", DeductionHundredths: 400, RequiredReview: true, Decision: decision},
			{ConstraintID: "C2", DeductionHundredths: 400, RequiredReview: true, Decision: decision},
			{ConstraintID: "C3", DeductionHundredths: 400, RequiredReview: true, Decision: decision},
			{ConstraintID: "C4", DeductionHundredths: 400, RequiredReview: true, Decision: decision},
		},
	}})
	if err != nil {
		t.Fatal(err)
	}
	if got := snapshots[0]; got.FormulaHundredths != 0 || got.GradeHundredths != 0 {
		t.Fatalf("grade = %d formula = %d, want clamped 0.00", got.GradeHundredths, got.FormulaHundredths)
	}
}

func TestGradesZeroForNonAcceptedAndNoSubmission(t *testing.T) {
	snapshots, err := Grades([]Work{
		{UserID: "wa", SubmissionID: "sub-wa", Counted: true, JudgeVerdict: "WA",
			Findings: []Finding{{ConstraintID: "C1", DeductionHundredths: 300,
				Decision: &Decision{Verdict: VerdictViolation, Reason: "no deduction for non-AC"}}}},
		{UserID: "none", Counted: false},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(snapshots) != 2 {
		t.Fatalf("snapshots = %d, want two roster members", len(snapshots))
	}
	for _, snapshot := range snapshots {
		if snapshot.FormulaHundredths != 0 || snapshot.GradeHundredths != 0 || len(snapshot.Deductions) != 0 {
			t.Fatalf("%s grade = %+v, want zero with no deductions", snapshot.UserID, snapshot)
		}
	}
}

func TestGradesRefusePendingMandatoryReview(t *testing.T) {
	_, err := Grades([]Work{{
		UserID: "student-1", SubmissionID: "sub-1", Counted: true, JudgeVerdict: "AC",
		Findings: []Finding{{ConstraintID: "C1", CheckerVerdict: VerdictViolation, DeductionHundredths: 300, RequiredReview: true}},
	}})
	if !errors.Is(err, ErrReviewPending) {
		t.Fatalf("err = %v, want ErrReviewPending", err)
	}
}

func TestGradesSnapshotIsIndependentOfLaterInputMutation(t *testing.T) {
	finding := Finding{ConstraintID: "C1", DeductionHundredths: 300, RequiredReview: true,
		Decision: &Decision{Verdict: VerdictViolation, Reason: "confirmed"}}
	work := []Work{{UserID: "student-1", SubmissionID: "sub-1", Counted: true, JudgeVerdict: "AC", Findings: []Finding{finding}}}
	snapshots, err := Grades(work)
	if err != nil {
		t.Fatal(err)
	}
	work[0].Findings[0].DeductionHundredths = 900
	work[0].Findings[0].Decision.Reason = "changed later"
	if got := snapshots[0]; got.FormulaHundredths != 700 || got.Deductions[0].AmountHundredths != 300 || got.Deductions[0].Reason != "confirmed" {
		t.Fatalf("snapshot changed with caller input: %+v", got)
	}
}

func TestGradesSortsRosterAndDeductionsDeterministically(t *testing.T) {
	decision := &Decision{Verdict: VerdictViolation, Reason: "confirmed"}
	snapshots, err := Grades([]Work{
		{UserID: "b", SubmissionID: "sub-b", Counted: true, JudgeVerdict: "AC",
			Findings: []Finding{{ConstraintID: "Z", DeductionHundredths: 100, RequiredReview: true, Decision: decision}}},
		{UserID: "a", SubmissionID: "sub-a", Counted: true, JudgeVerdict: "AC",
			Findings: []Finding{
				{ConstraintID: "C2", DeductionHundredths: 100, RequiredReview: true, Decision: decision},
				{ConstraintID: "C1", DeductionHundredths: 100, RequiredReview: true, Decision: decision},
			}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if snapshots[0].UserID != "a" || snapshots[1].UserID != "b" {
		t.Fatalf("roster order = %+v", snapshots)
	}
	if snapshots[0].Deductions[0].ConstraintID != "C1" || snapshots[0].Deductions[1].ConstraintID != "C2" {
		t.Fatalf("deduction order = %+v", snapshots[0].Deductions)
	}
}
