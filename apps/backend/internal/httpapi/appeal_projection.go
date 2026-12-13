package httpapi

import (
	"errors"
	"net/http"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

type appealBody struct {
	ID          string                   `json:"id"`
	DeductionID string                   `json:"deductionId"`
	LabID       string                   `json:"labId"`
	StudentID   string                   `json:"studentId"`
	Status      publication.AppealStatus `json:"status"`
	Explanation string                   `json:"explanation"`
	Revision    int                      `json:"revision"`
	CreatedAt   string                   `json:"createdAt"`
	Resolution  *appealResolutionBody    `json:"resolution"`
}

type appealResolutionBody struct {
	Outcome      publication.AppealStatus `json:"outcome"`
	Reason       string                   `json:"reason"`
	ResolvedAt   string                   `json:"resolvedAt"`
	ResolvedBy   string                   `json:"resolvedBy"`
	GradeVersion int                      `json:"gradeVersion"`
}

func appealResponse(value publication.Appeal) appealBody {
	appeal := appealBody{
		ID: value.ID, DeductionID: value.DeductionID, LabID: value.LabID, StudentID: value.StudentID,
		Status: value.Status, Explanation: value.Explanation, Revision: value.Revision, CreatedAt: appealTimestamp(value.CreatedAt),
	}
	if value.Resolution != nil {
		resolution := value.Resolution
		appeal.Resolution = &appealResolutionBody{
			Outcome: resolution.Outcome, Reason: resolution.Reason, ResolvedAt: appealTimestamp(resolution.ResolvedAt),
			ResolvedBy: resolution.ResolvedBy, GradeVersion: resolution.GradeVersion,
		}
	}
	return appeal
}

type deductionDetailBody struct {
	ID string `json:"id"`
	gradeDeductionBody
	EvidenceLines []int  `json:"evidenceLines"`
	Status        string `json:"status"`
}

type publishedDeductionBody struct {
	deductionDetailBody
	Appeal *appealBody `json:"appeal"`
}

func publishedDeductionResponse(d publication.PublishedDeduction) publishedDeductionBody {
	result := publishedDeductionBody{deductionDetailBody: deductionDetailBody{
		ID: d.ID, gradeDeductionBody: gradeDeductionBody{
			ConstraintID: d.ConstraintID, Amount: formatHundredths(d.AmountHundredths), Reason: d.Reason,
		},
		EvidenceLines: d.EvidenceLines, Status: "confirmed",
	}}
	if result.EvidenceLines == nil {
		result.EvidenceLines = []int{}
	}
	if d.Removed {
		result.Status = "removed"
	}
	if d.Appeal != nil {
		appeal := appealResponse(*d.Appeal)
		result.Appeal = &appeal
	}
	return result
}

type appealListItemBody struct {
	appealBody
	Deduction deductionDetailBody `json:"deduction"`
}

type pageBody[T any] struct {
	Items      []T     `json:"items"`
	NextCursor *string `json:"nextCursor"`
}

type gradeListItemBody struct {
	StudentID    string `json:"studentId"`
	DisplayName  string `json:"displayName"`
	Grade        string `json:"grade"`
	FormulaGrade string `json:"formulaGrade"`
	GradeVersion int    `json:"gradeVersion"`
}

type publishedGradeBody struct {
	LabID               string                   `json:"labId"`
	StudentID           string                   `json:"studentId"`
	Grade               string                   `json:"grade"`
	FormulaGrade        string                   `json:"formulaGrade"`
	GradeVersion        int                      `json:"gradeVersion"`
	PublishedAt         string                   `json:"publishedAt"`
	AppealDeadline      string                   `json:"appealDeadline"`
	CountedSubmissionID *string                  `json:"countedSubmissionId"`
	Deductions          []publishedDeductionBody `json:"deductions"`
	ManualAdjustment    *gradeAdjustmentBody     `json:"manualAdjustment"`
	Versions            []gradeVersionBody       `json:"versions,omitempty"`
}

type gradeAdjustmentBody struct {
	Amount     string `json:"amount"`
	Reason     string `json:"reason"`
	AdjustedAt string `json:"adjustedAt"`
	AdjustedBy string `json:"adjustedBy"`
}

type gradeVersionBody struct {
	Version      int     `json:"gradeVersion"`
	Grade        string  `json:"grade"`
	FormulaGrade string  `json:"formulaGrade"`
	Cause        string  `json:"cause"`
	ActorID      string  `json:"actorId"`
	Reason       *string `json:"reason"`
	CreatedAt    string  `json:"createdAt"`
}

func publishedGradeResponse(v publication.GradeDetail, staff bool) publishedGradeBody {
	deductions := make([]publishedDeductionBody, 0, len(v.Deductions))
	for _, d := range v.Deductions {
		deductions = append(deductions, publishedDeductionResponse(d))
	}
	result := publishedGradeBody{
		LabID: v.LabID, StudentID: v.StudentID, Grade: formatHundredths(v.GradeHundredths),
		FormulaGrade: formatHundredths(v.FormulaHundredths), GradeVersion: v.GradeVersion,
		PublishedAt: appealTimestamp(v.PublishedAt), AppealDeadline: appealTimestamp(v.PublishedAt.Add(publication.AppealWindow)),
		CountedSubmissionID: v.CountedSubmissionID, Deductions: deductions,
	}
	if v.ManualAdjustment != nil {
		a := v.ManualAdjustment
		amount := formatHundredths(a.AmountHundredths)
		if a.AmountHundredths < 0 {
			amount = "-" + formatHundredths(-a.AmountHundredths)
		}
		result.ManualAdjustment = &gradeAdjustmentBody{
			Amount: amount, Reason: a.Reason, AdjustedAt: appealTimestamp(a.AdjustedAt), AdjustedBy: a.AdjustedBy,
		}
	}
	if staff {
		for _, version := range v.Versions {
			result.Versions = append(result.Versions, gradeVersionBody{
				Version: version.Version, Grade: formatHundredths(version.GradeHundredths),
				FormulaGrade: formatHundredths(version.FormulaHundredths), Cause: version.Cause,
				ActorID: version.ActorID, Reason: version.Reason, CreatedAt: appealTimestamp(version.CreatedAt),
			})
		}
	}
	return result
}

func appealTimestamp(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z")
}

func writeAppealInvalid(w http.ResponseWriter, r *http.Request, location, name string) {
	writeProblemExtra(w, http.StatusBadRequest, "invalid-request", "Invalid request",
		"The request does not satisfy the documented input rules.", r.URL.Path,
		map[string]any{"errors": []map[string]string{{"in": location, "name": name, "code": "malformed"}}})
}

func writeAppealError(w http.ResponseWriter, r *http.Request, err error) {
	instance := r.URL.Path
	var conflict *publication.AppealConflict
	errors.As(err, &conflict)
	switch {
	case errors.Is(err, publication.ErrDeductionNotFound):
		writeProblem(w, http.StatusNotFound, "deduction-not-found", "Deduction not found", "No such deduction is available to you.", instance)
	case errors.Is(err, publication.ErrAppealNotFound):
		writeProblem(w, http.StatusNotFound, "appeal-not-found", "Appeal not found", "No such appeal is available to you.", instance)
	case errors.Is(err, publication.ErrGradeNotFound):
		writeProblem(w, http.StatusNotFound, "grade-not-found", "Grade not found", "No published grade is available to you for this lab.", instance)
	case errors.Is(err, publication.ErrNotFound):
		writeProblem(w, http.StatusNotFound, "lab-not-found", "Lab not found", "No such lab is available to you.", instance)
	case errors.Is(err, publication.ErrSourceNotFound):
		writeProblem(w, http.StatusNotFound, "submission-not-found", "Submission not found", "No such submission is available to you.", instance)
	case errors.Is(err, publication.ErrStudentRole):
		writeProblem(w, http.StatusForbidden, "student-role-required", "Student role required", "This operation requires a student role.", instance)
	case errors.Is(err, publication.ErrTARole):
		writeProblem(w, http.StatusForbidden, "ta-role-required", "TA role required", "This operation requires a TA role.", instance)
	case errors.Is(err, publication.ErrActorNotFound):
		reviewWriteAuth(w, instance)
	case errors.Is(err, publication.ErrGradesNotPublished):
		writeProblem(w, http.StatusConflict, "grades-not-published", "Grades not published", "Grades for this lab have not been published.", instance)
	case errors.Is(err, publication.ErrIdempotencyMismatch):
		writeProblem(w, http.StatusConflict, "idempotency-key-reused", "Idempotency key reused", "This idempotency key was already used with a different request.", instance)
	case errors.Is(err, publication.ErrAppealAlreadyResolved):
		writeProblem(w, http.StatusConflict, "appeal-already-resolved", "Appeal already resolved", "This appeal has already been resolved.", instance)
	case errors.Is(err, publication.ErrAppealWindowClosed) && conflict != nil:
		writeProblemExtra(w, http.StatusConflict, "appeal-window-closed", "Appeal window closed", "The appeal window for this lab has closed.",
			instance, map[string]any{"appealDeadline": appealTimestamp(conflict.AppealDeadline)})
	case errors.Is(err, publication.ErrAppealAlreadyExists) && conflict != nil:
		writeProblemExtra(w, http.StatusConflict, "appeal-already-exists", "Appeal already exists", "This deduction has already been appealed.",
			instance, map[string]any{"appealId": conflict.AppealID})
	case errors.Is(err, publication.ErrRevisionConflict) && conflict != nil:
		resource, id := "appeal", r.PathValue("appealId")
		if id == "" {
			resource, id = "grade", r.PathValue("studentId")
		}
		writeProblemExtra(w, http.StatusConflict, "revision-conflict", "Revision conflict", "The resource changed after it was read. Refresh and try again.",
			instance, map[string]any{"conflicts": []map[string]any{{"resource": resource, "id": id, "currentRevision": conflict.Current}}})
	default:
		reviewWriteInternal(w, instance)
	}
}
