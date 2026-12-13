package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

type AppealsStore interface {
	CreateAppeal(context.Context, publication.CreateAppeal) (publication.Appeal, error)
	Appeal(ctx context.Context, deductionID, appealID, actorID string) (publication.Appeal, error)
	ResolveAppeal(context.Context, publication.ResolveAppeal) (publication.Appeal, error)
	LabAppeals(ctx context.Context, labID, actorID string, status publication.AppealStatus, limit int, cursor string) ([]publication.AppealItem, error)
	GradeDetail(ctx context.Context, labID, studentID, actorID string, staff bool) (publication.GradeDetail, error)
	AdjustGrade(context.Context, publication.AdjustGrade) (publication.GradeDetail, error)
	LabGrades(ctx context.Context, labID, actorID string, limit int, cursor string) ([]publication.GradeRow, error)
	PublishedSource(ctx context.Context, submissionID, actorID string) (string, error)
}

type AppealsHandler struct {
	Auth      Authenticator
	Appeals   AppealsStore
	WebOrigin string
	Now       func() time.Time
}

const deductionAppealsPath = "/v2/deductions/{deductionId}/appeals"

func (h *AppealsHandler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST "+deductionAppealsPath, h.route(h.create, "deductionId"))
	mux.HandleFunc("GET "+deductionAppealsPath+"/{appealId}", h.route(h.get, "deductionId", "appealId"))
	mux.HandleFunc("POST "+deductionAppealsPath+"/{appealId}/resolution", h.route(h.resolve, "deductionId", "appealId"))
	mux.HandleFunc("GET /v2/labs/{labId}/appeals", h.route(h.list, "labId"))
	mux.HandleFunc("GET /v2/labs/{labId}/grades/me/detail", h.route(h.grade, "labId"))
	mux.HandleFunc("GET /v2/labs/{labId}/grades", h.route(h.gradeList, "labId"))
	mux.HandleFunc("GET /v2/labs/{labId}/grades/{studentId}", h.route(h.grade, "labId", "studentId"))
	mux.HandleFunc("PUT /v2/labs/{labId}/grades/{studentId}/adjustment", h.route(h.adjust, "labId", "studentId"))
	mux.HandleFunc("GET /v2/submissions/{submissionId}/source", h.route(h.source, "submissionId"))
}

func (h *AppealsHandler) route(action func(http.ResponseWriter, *http.Request, string), ids ...string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		identity, ok := (&PublicationHandler{Auth: h.Auth}).identify(w, r)
		if !ok {
			return
		}
		if (r.Method == http.MethodPost || r.Method == http.MethodPut) &&
			(!singleCSRFProofOK(r, identity) || !singleOrigin(r, h.WebOrigin)) {
			writeProblem(w, http.StatusForbidden, "csrf-rejected", "CSRF verification failed", "The request needs a valid origin and CSRF token.", r.URL.Path)
			return
		}
		for _, key := range ids {
			raw := r.PathValue(key)
			if !validUUID(raw) {
				writeAppealInvalid(w, r, "path", key)
				return
			}
			r.SetPathValue(key, strings.ToLower(raw))
		}
		if h.Appeals == nil {
			reviewWriteInternal(w, r.URL.Path)
			return
		}
		action(w, r, identity.UserID)
	}
}

func (h *AppealsHandler) create(w http.ResponseWriter, r *http.Request, actor string) {
	keys := r.Header.Values("Idempotency-Key")
	if len(keys) != 1 || !idempotencyPattern.MatchString(keys[0]) {
		writeAppealInvalid(w, r, "header", "Idempotency-Key")
		return
	}
	var body struct {
		Explanation string `json:"explanation"`
	}
	if !decodeAppealBody(w, r, &body) {
		return
	}
	explanation, ok := appealText(body.Explanation)
	if !ok {
		writeAppealInvalid(w, r, "body", "/explanation")
		return
	}
	appeal, err := h.Appeals.CreateAppeal(r.Context(), publication.CreateAppeal{
		DeductionID: r.PathValue("deductionId"), ActorID: actor, Key: keys[0], Explanation: explanation, Now: h.now(),
	})
	if err != nil {
		writeAppealError(w, r, err)
		return
	}
	w.Header().Set("Location", "/v2/deductions/"+appeal.DeductionID+"/appeals/"+appeal.ID)
	reviewWriteJSON(w, http.StatusCreated, appealResponse(appeal))
}

func (h *AppealsHandler) get(w http.ResponseWriter, r *http.Request, actor string) {
	appeal, err := h.Appeals.Appeal(r.Context(), r.PathValue("deductionId"), r.PathValue("appealId"), actor)
	if err != nil {
		writeAppealError(w, r, err)
		return
	}
	reviewWriteJSON(w, http.StatusOK, appealResponse(appeal))
}

func (h *AppealsHandler) resolve(w http.ResponseWriter, r *http.Request, actor string) {
	var body struct {
		ExpectedRevision int                      `json:"expectedRevision"`
		Outcome          publication.AppealStatus `json:"outcome"`
		Reason           string                   `json:"reason"`
	}
	if !decodeAppealBody(w, r, &body) {
		return
	}
	if body.ExpectedRevision < 1 {
		writeAppealInvalid(w, r, "body", "/expectedRevision")
		return
	}
	if !body.Outcome.IsOutcome() {
		writeAppealInvalid(w, r, "body", "/outcome")
		return
	}
	reason, ok := appealText(body.Reason)
	if !ok {
		writeAppealInvalid(w, r, "body", "/reason")
		return
	}
	appeal, err := h.Appeals.ResolveAppeal(r.Context(), publication.ResolveAppeal{
		DeductionID: r.PathValue("deductionId"), AppealID: r.PathValue("appealId"), ActorID: actor,
		ExpectedRevision: body.ExpectedRevision, Outcome: body.Outcome, Reason: reason, Now: h.now(),
	})
	if err != nil {
		writeAppealError(w, r, err)
		return
	}
	reviewWriteJSON(w, http.StatusOK, appealResponse(appeal))
}

func (h *AppealsHandler) list(w http.ResponseWriter, r *http.Request, actor string) {
	limit, cursor, status, ok := appealListQuery(w, r, true)
	if !ok {
		return
	}
	appeals, err := h.Appeals.LabAppeals(r.Context(), r.PathValue("labId"), actor, status, limit+1, cursor)
	if err != nil {
		writeAppealError(w, r, err)
		return
	}
	items := make([]appealListItemBody, 0, min(limit, len(appeals)))
	var next *string
	for index, appeal := range appeals {
		if index == limit {
			next = &appeals[index-1].ID
			break
		}
		items = append(items, appealListItemBody{appealBody: appealResponse(appeal.Appeal), Deduction: publishedDeductionResponse(appeal.Deduction).deductionDetailBody})
	}
	reviewWriteJSON(w, http.StatusOK, pageBody[appealListItemBody]{Items: items, NextCursor: next})
}

func (h *AppealsHandler) grade(w http.ResponseWriter, r *http.Request, actor string) {
	lab, student := r.PathValue("labId"), r.PathValue("studentId")
	staff := student != ""
	view, err := h.Appeals.GradeDetail(r.Context(), lab, student, actor, staff)
	if err != nil {
		writeAppealError(w, r, err)
		return
	}
	reviewWriteJSON(w, http.StatusOK, publishedGradeResponse(view, staff))
}

func (h *AppealsHandler) gradeList(w http.ResponseWriter, r *http.Request, actor string) {
	limit, cursor, _, ok := appealListQuery(w, r, false)
	if !ok {
		return
	}
	grades, err := h.Appeals.LabGrades(r.Context(), r.PathValue("labId"), actor, limit+1, cursor)
	if err != nil {
		writeAppealError(w, r, err)
		return
	}
	items := make([]gradeListItemBody, 0, min(limit, len(grades)))
	var next *string
	for index, grade := range grades {
		if index == limit {
			next = &grades[index-1].StudentID
			break
		}
		items = append(items, gradeListItemBody{
			StudentID: grade.StudentID, DisplayName: grade.DisplayName, Grade: formatHundredths(grade.GradeHundredths),
			FormulaGrade: formatHundredths(grade.FormulaHundredths), GradeVersion: grade.GradeVersion,
		})
	}
	reviewWriteJSON(w, http.StatusOK, pageBody[gradeListItemBody]{Items: items, NextCursor: next})
}

var pointsPattern = regexp.MustCompile(`^(?:[0-9]\.[0-9]{2}|10\.00)$`)

func (h *AppealsHandler) adjust(w http.ResponseWriter, r *http.Request, actor string) {
	var body struct {
		ExpectedGradeVersion int    `json:"expectedGradeVersion"`
		TargetGrade          string `json:"targetGrade"`
		Reason               string `json:"reason"`
	}
	if !decodeAppealBody(w, r, &body) {
		return
	}
	if body.ExpectedGradeVersion < 1 {
		writeAppealInvalid(w, r, "body", "/expectedGradeVersion")
		return
	}
	if !pointsPattern.MatchString(body.TargetGrade) {
		writeAppealInvalid(w, r, "body", "/targetGrade")
		return
	}
	reason, ok := appealText(body.Reason)
	if !ok {
		writeAppealInvalid(w, r, "body", "/reason")
		return
	}
	target, _ := strconv.Atoi(strings.Replace(body.TargetGrade, ".", "", 1))
	view, err := h.Appeals.AdjustGrade(r.Context(), publication.AdjustGrade{
		LabID: r.PathValue("labId"), StudentID: r.PathValue("studentId"), ActorID: actor,
		ExpectedGradeVersion: body.ExpectedGradeVersion, TargetHundredths: target, Reason: reason, Now: h.now(),
	})
	if err != nil {
		writeAppealError(w, r, err)
		return
	}
	reviewWriteJSON(w, http.StatusOK, publishedGradeResponse(view, true))
}

func (h *AppealsHandler) source(w http.ResponseWriter, r *http.Request, actor string) {
	source, err := h.Appeals.PublishedSource(r.Context(), r.PathValue("submissionId"), actor)
	if err != nil {
		writeAppealError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = io.WriteString(w, source)
}

func (h *AppealsHandler) now() time.Time {
	if h.Now != nil {
		return h.Now().UTC()
	}
	return time.Now().UTC()
}

func appealText(raw string) (string, bool) {
	// OpenAPI maxLength applies to the submitted string before storage normalization.
	trimmed := strings.TrimSpace(raw)
	return trimmed, trimmed != "" && utf8.RuneCountInString(raw) <= 2000 && !strings.ContainsRune(raw, '\x00')
}

func decodeAppealBody(w http.ResponseWriter, r *http.Request, dest any) bool {
	if !jsonMedia(r.Header.Get("Content-Type")) {
		writeProblem(w, http.StatusUnsupportedMediaType, "unsupported-media-type", "Unsupported media type", "Send the request as application/json.", r.URL.Path)
		return false
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 32*1024))
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeProblem(w, http.StatusRequestEntityTooLarge, "payload-too-large", "Payload too large", "The request body exceeds the accepted size limit.", r.URL.Path)
			return false
		}
		writeAppealInvalid(w, r, "body", "")
		return false
	}
	decoder := json.NewDecoder(strings.NewReader(string(body)))
	decoder.DisallowUnknownFields()
	if !utf8.Valid(body) || decoder.Decode(dest) != nil || !errors.Is(decoder.Decode(new(any)), io.EOF) {
		writeAppealInvalid(w, r, "body", "")
		return false
	}
	return true
}

func appealListQuery(w http.ResponseWriter, r *http.Request, filterStatus bool) (int, string, publication.AppealStatus, bool) {
	query := r.URL.Query()
	for key, values := range query {
		allowed := key == "limit" || key == "cursor" || (filterStatus && key == "status")
		if !allowed || len(values) != 1 {
			writeAppealInvalid(w, r, "query", key)
			return 0, "", "", false
		}
	}
	limit := 50
	if raw, present := query["limit"]; present {
		value, err := strconv.Atoi(raw[0])
		if err != nil || value < 1 || value > 100 {
			writeAppealInvalid(w, r, "query", "limit")
			return 0, "", "", false
		}
		limit = value
	}
	cursor := query.Get("cursor")
	if cursor != "" && !validUUID(cursor) {
		writeAppealInvalid(w, r, "query", "cursor")
		return 0, "", "", false
	}
	status := publication.AppealStatus(query.Get("status"))
	if status != "" && status != publication.AppealPending && !status.IsOutcome() {
		writeAppealInvalid(w, r, "query", "status")
		return 0, "", "", false
	}
	return limit, cursor, status, true
}
