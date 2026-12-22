package httpapi

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/publication"
	"github.com/JakeConal/leetkob/backend/internal/review"
)

// PublicationStore is the narrow publication port used by the v2 routes.
type PublicationStore interface {
	Publish(ctx context.Context, in publication.PublishInput) (publication.Result, error)
	Grade(ctx context.Context, labID, userID string) (publication.GradeView, error)
}

// PublicationHandler serves Publish and the owner-only grades/me read.
// Authorization is evaluated from the session and current membership before
// the store can replay an earlier response.
type PublicationHandler struct {
	Auth         Authenticator
	Reviews      review.Store
	Publications PublicationStore
	WebOrigin    string
	Now          func() time.Time
}

// ServeHTTP implements http.Handler.
func (h *PublicationHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	labID, kind, ok := parsePublicationPath(r.URL.Path)
	if !ok || !validUUID(labID) {
		reviewWriteNotFound(w, r.URL.Path)
		return
	}
	labID = strings.ToLower(labID)
	switch kind {
	case "publish":
		if r.Method != http.MethodPost {
			writeMethodNotAllowed(w, r.URL.Path)
			return
		}
		h.publish(w, r, labID)
	case "grades":
		if r.Method != http.MethodGet {
			writeMethodNotAllowed(w, r.URL.Path)
			return
		}
		h.grade(w, r, labID)
	default:
		reviewWriteNotFound(w, r.URL.Path)
	}
}

func (h *PublicationHandler) publish(w http.ResponseWriter, r *http.Request, labID string) {
	identity, ok := h.identify(w, r)
	if !ok {
		return
	}
	if !singleCSRFProofOK(r, identity) || !singleOrigin(r, h.WebOrigin) {
		reviewWriteRole(w, r.URL.Path)
		return
	}
	access, ok := h.access(w, r, labID, identity.UserID)
	if !ok {
		return
	}
	if access.Role != "ta" {
		reviewWriteRole(w, r.URL.Path)
		return
	}
	if !access.LabExists || !access.Member {
		reviewWriteNotFound(w, r.URL.Path)
		return
	}
	keys := r.Header.Values("Idempotency-Key")
	if len(keys) != 1 || !idempotencyPattern.MatchString(keys[0]) {
		reviewWriteInvalid(w, r.URL.Path)
		return
	}
	key := keys[0]
	if r.ContentLength > 0 {
		reviewWriteInvalid(w, r.URL.Path)
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 1))
	if err != nil || len(body) != 0 {
		reviewWriteInvalid(w, r.URL.Path)
		return
	}
	if h.Publications == nil {
		reviewWriteInternal(w, r.URL.Path)
		return
	}
	sum := sha256.Sum256([]byte(key))
	result, err := h.Publications.Publish(r.Context(), publication.PublishInput{
		LabID: labID, ActorID: identity.UserID, Now: h.now(),
		IdempotencyKey: key, Fingerprint: hex.EncodeToString(sum[:]),
	})
	if err != nil {
		h.writePublishError(w, r.URL.Path, err)
		return
	}
	reviewWriteJSON(w, http.StatusOK, publicationBody{
		LabID: result.LabID, Status: "published",
		PublishedAt: result.PublishedAt.UTC().Format("2006-01-02T15:04:05.000Z"),
		PublishedBy: result.PublishedBy,
	})
}

func (h *PublicationHandler) grade(w http.ResponseWriter, r *http.Request, labID string) {
	identity, ok := h.identify(w, r)
	if !ok {
		return
	}
	access, ok := h.access(w, r, labID, identity.UserID)
	if !ok {
		return
	}
	if access.Role != "student" {
		reviewWriteRole(w, r.URL.Path)
		return
	}
	if !access.LabExists || !access.Member {
		reviewWriteNotFound(w, r.URL.Path)
		return
	}
	if h.Publications == nil {
		reviewWriteInternal(w, r.URL.Path)
		return
	}
	view, err := h.Publications.Grade(r.Context(), labID, identity.UserID)
	if err != nil {
		if errors.Is(err, publication.ErrGradeNotFound) {
			writeProblem(w, http.StatusNotFound, "grade-not-found", "Grade not found", "No published grade is visible to this account.", r.URL.Path)
			return
		}
		reviewWriteInternal(w, r.URL.Path)
		return
	}
	deductions := make([]gradeDeductionBody, 0, len(view.Deductions))
	for _, deduction := range view.Deductions {
		deductions = append(deductions, gradeDeductionBody{
			ConstraintID: deduction.ConstraintID,
			Amount:       formatHundredths(deduction.AmountHundredths),
			Reason:       deduction.Reason,
		})
	}
	reviewWriteJSON(w, http.StatusOK, gradeBody{
		LabID: view.LabID, Grade: formatHundredths(view.GradeHundredths),
		FormulaGrade: formatHundredths(view.FormulaHundredths), Deductions: deductions,
	})
}

func (h *PublicationHandler) identify(w http.ResponseWriter, r *http.Request) (Identity, bool) {
	if h.Auth == nil {
		reviewWriteAuth(w, r.URL.Path)
		return Identity{}, false
	}
	identity, ok := h.Auth.Identify(r)
	if !ok || !validUUID(identity.UserID) {
		reviewWriteAuth(w, r.URL.Path)
		return Identity{}, false
	}
	return identity, true
}

func (h *PublicationHandler) access(w http.ResponseWriter, r *http.Request, labID, userID string) (review.Access, bool) {
	if h.Reviews == nil {
		reviewWriteInternal(w, r.URL.Path)
		return review.Access{}, false
	}
	access, err := h.Reviews.Access(r.Context(), labID, userID)
	if err != nil {
		reviewWriteInternal(w, r.URL.Path)
		return review.Access{}, false
	}
	if !access.UserExists {
		reviewWriteAuth(w, r.URL.Path)
		return review.Access{}, false
	}
	return access, true
}

func (h *PublicationHandler) writePublishError(w http.ResponseWriter, instance string, err error) {
	switch {
	case errors.Is(err, publication.ErrActorNotFound):
		reviewWriteAuth(w, instance)
	case errors.Is(err, publication.ErrTARole):
		reviewWriteRole(w, instance)
	case errors.Is(err, publication.ErrStillOpen):
		writeProblem(w, http.StatusConflict, "lab-still-open", "Lab still open", "Marks cannot be published before the submission deadline.", instance)
	case errors.Is(err, publication.ErrReviewsPending), errors.Is(err, publication.ErrReviewPending):
		writeProblem(w, http.StatusConflict, "reviews-pending", "Reviews pending", "All required reviews must be resolved before marks can be published.", instance)
	case errors.Is(err, publication.ErrProcessingIncomplete):
		writeProblem(w, http.StatusConflict, "lab-processing-incomplete", "Lab processing incomplete", "Counted work, judge results or checker findings are missing or unfinished.", instance)
	case errors.Is(err, publication.ErrAlreadyPublished):
		writeProblem(w, http.StatusConflict, "lab-already-published", "Lab already published", "The lab already has a publication snapshot.", instance)
	case errors.Is(err, publication.ErrNotFound):
		writeProblem(w, http.StatusNotFound, "lab-not-found", "Lab not found", "The requested lab does not exist.", instance)
	case errors.Is(err, publication.ErrIdempotencyMismatch):
		writeProblem(w, http.StatusConflict, "conflict", "Conflict", "The idempotency key was already used with different request content.", instance)
	default:
		reviewWriteInternal(w, instance)
	}
}

func (h *PublicationHandler) now() time.Time {
	if h.Now != nil {
		return h.Now().UTC()
	}
	return time.Now().UTC()
}

func parsePublicationPath(path string) (labID, kind string, ok bool) {
	parts := strings.Split(path, "/")
	if len(parts) < 5 || parts[0] != "" || parts[1] != "v2" || parts[2] != "labs" {
		return "", "", false
	}
	if len(parts) == 5 && parts[4] == "publish" {
		return parts[3], "publish", true
	}
	if len(parts) == 6 && parts[4] == "grades" && parts[5] == "me" {
		return parts[3], "grades", true
	}
	return "", "", false
}

func formatHundredths(value int) string {
	if value < 0 {
		value = 0
	}
	return fmt.Sprintf("%d.%02d", value/100, value%100)
}

type publicationBody struct {
	LabID       string `json:"labId"`
	Status      string `json:"status"`
	PublishedAt string `json:"publishedAt"`
	PublishedBy string `json:"publishedBy"`
}

type gradeDeductionBody struct {
	ConstraintID string `json:"constraintId"`
	Amount       string `json:"amount"`
	Reason       string `json:"reason"`
}

type gradeBody struct {
	LabID        string               `json:"labId"`
	Grade        string               `json:"grade"`
	FormulaGrade string               `json:"formulaGrade"`
	Deductions   []gradeDeductionBody `json:"deductions"`
}
