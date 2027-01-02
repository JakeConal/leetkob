package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/publication"
	"github.com/JakeConal/leetkob/backend/internal/review"
)

type fakePublications struct {
	publishCalls  int
	last          publication.PublishInput
	publishErr    error
	grade         publication.GradeView
	gradeErr      error
	grades        map[string]publication.GradeView
	gradeErrs     map[string]error
	lastGradeLab  string
	lastGradeUser string
}

func (f *fakePublications) Publish(_ context.Context, in publication.PublishInput) (publication.Result, error) {
	f.publishCalls++
	f.last = in
	if f.publishErr != nil {
		return publication.Result{}, f.publishErr
	}
	return publication.Result{LabID: in.LabID, PublishedAt: in.Now, PublishedBy: in.ActorID}, nil
}

func (f *fakePublications) Grade(_ context.Context, labID, userID string) (publication.GradeView, error) {
	f.lastGradeLab = labID
	f.lastGradeUser = userID
	if err, ok := f.gradeErrs[userID]; ok {
		return publication.GradeView{}, err
	}
	if view, ok := f.grades[userID]; ok {
		return view, nil
	}
	return f.grade, f.gradeErr
}

func publicationFixture() (*PublicationHandler, *review.Memory, *fakePublications, mapAuth) {
	store, auth := queueFixture()
	pubs := &fakePublications{}
	handler := &PublicationHandler{Auth: auth, Reviews: store, Publications: pubs, WebOrigin: httpOrigin, Now: fixedNow}
	return handler, store, pubs, auth
}

func TestPublishRequiresCurrentTAAuthorizationBeforeStoreAccess(t *testing.T) {
	handler, store, pubs, _ := publicationFixture()
	path := "/v2/labs/" + httpLab + "/publish"
	body := strings.NewReader("")

	cases := []struct {
		name   string
		token  string
		csrf   string
		origin string
		want   int
	}{
		{name: "missing session", want: http.StatusUnauthorized},
		{name: "student", token: "student-token", csrf: "student-csrf", want: http.StatusForbidden},
		{name: "other class TA", token: "other-token", csrf: "other-csrf", want: http.StatusNotFound},
		{name: "missing csrf", token: "ta-token", want: http.StatusForbidden},
		{name: "wrong origin", token: "ta-token", csrf: "ta-csrf", origin: "https://evil.example", want: http.StatusForbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, path, body)
			if tc.token != "" {
				req.AddCookie(&http.Cookie{Name: "leetkob_session", Value: tc.token})
			}
			if tc.csrf != "" {
				req.Header.Set("X-CSRF-Token", tc.csrf)
			}
			if tc.origin != "" {
				req.Header.Set("Origin", tc.origin)
			}
			req.Header.Set("Idempotency-Key", "publish-key-0001")
			req.Header.Set("X-Role", "ta")
			handler.ServeHTTP(rec, req)
			if rec.Code != tc.want {
				t.Fatalf("status = %d, want %d; body %s", rec.Code, tc.want, rec.Body.String())
			}
		})
	}
	if pubs.publishCalls != 0 {
		t.Fatalf("unauthorized requests reached the store %d times", pubs.publishCalls)
	}

	// Revoked membership is concealed after the session still authenticates.
	store.RemoveMember(httpClass, httpTA)
	rec := publishRequest(handler, "ta-token", "ta-csrf", httpOrigin, "publish-key-0002")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("revoked TA status = %d, want 404", rec.Code)
	}
}

func TestPublishMapsReadinessErrorsAndPassesIdempotency(t *testing.T) {
	for _, tc := range []struct {
		name   string
		err    error
		suffix string
	}{
		{name: "still open", err: publication.ErrStillOpen, suffix: "lab-still-open"},
		{name: "reviews pending", err: publication.ErrReviewsPending, suffix: "reviews-pending"},
		{name: "incomplete", err: publication.ErrProcessingIncomplete, suffix: "lab-processing-incomplete"},
		{name: "already published", err: publication.ErrAlreadyPublished, suffix: "lab-already-published"},
		{name: "missing lab", err: publication.ErrNotFound, suffix: "lab-not-found"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			handler, _, pubs, _ := publicationFixture()
			pubs.publishErr = tc.err
			rec := publishRequest(handler, "ta-token", "ta-csrf", httpOrigin, "publish-key-0003")
			if rec.Code != http.StatusConflict && !(tc.suffix == "lab-not-found" && rec.Code == http.StatusNotFound) {
				t.Fatalf("status = %d, want mapped problem; body %s", rec.Code, rec.Body.String())
			}
			if !strings.Contains(rec.Body.String(), tc.suffix) {
				t.Fatalf("problem body = %s, want %s", rec.Body.String(), tc.suffix)
			}
			if pubs.last.IdempotencyKey != "publish-key-0003" || pubs.last.ActorID != httpTA || pubs.last.LabID != httpLab {
				t.Fatalf("store input = %+v", pubs.last)
			}
		})
	}

	handler, _, _, _ := publicationFixture()
	rec := publishRequest(handler, "ta-token", "ta-csrf", httpOrigin, "publish-key-0004")
	if rec.Code != http.StatusOK {
		t.Fatalf("success status = %d body %s", rec.Code, rec.Body.String())
	}
	var body struct {
		LabID, Status, PublishedAt, PublishedBy string
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.LabID != httpLab || body.Status != "published" || body.PublishedBy != httpTA || body.PublishedAt == "" {
		t.Fatalf("body = %+v", body)
	}
}

func TestGradesMeIsOwnerOnlyAndConcealedBeforePublish(t *testing.T) {
	handler, _, pubs, _ := publicationFixture()
	pubs.gradeErr = publication.ErrGradeNotFound
	rec := gradeRequest(handler, "student-token")
	if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), "grade-not-found") {
		t.Fatalf("before publish status %d body %s", rec.Code, rec.Body.String())
	}

	pubs.gradeErr = nil
	pubs.grade = publication.GradeView{
		LabID: httpLab, GradeHundredths: 700, FormulaHundredths: 700,
		Deductions: []publication.GradeDeduction{{ConstraintID: "ban-sort", AmountHundredths: 300, Reason: "confirmed"}},
	}
	rec = gradeRequest(handler, "student-token")
	if rec.Code != http.StatusOK {
		t.Fatalf("after publish status %d body %s", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("Cache-Control = %q", rec.Header().Get("Cache-Control"))
	}
	var body struct {
		LabID        string `json:"labId"`
		Grade        string `json:"grade"`
		FormulaGrade string `json:"formulaGrade"`
		Deductions   []struct {
			ConstraintID string `json:"constraintId"`
			Amount       string `json:"amount"`
			Reason       string `json:"reason"`
		} `json:"deductions"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.LabID != httpLab || body.Grade != "7.00" || body.FormulaGrade != "7.00" || len(body.Deductions) != 1 ||
		body.Deductions[0].ConstraintID != "ban-sort" || body.Deductions[0].Amount != "3.00" {
		t.Fatalf("grade body = %+v", body)
	}
	for _, private := range []string{"source", "evidence", "checkerVerdict", "requiredReview"} {
		if strings.Contains(rec.Body.String(), private) {
			t.Fatalf("grade leaked %s: %s", private, rec.Body.String())
		}
	}

	ta := gradeRequest(handler, "ta-token")
	if ta.Code != http.StatusForbidden {
		t.Fatalf("TA grades/me status = %d, want 403", ta.Code)
	}
	missing := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/v2/labs/"+httpLab+"/grades/me", nil)
	handler.ServeHTTP(missing, req)
	if missing.Code != http.StatusUnauthorized {
		t.Fatalf("missing session status = %d", missing.Code)
	}
}

func publishRequest(handler http.Handler, token, csrf, origin, key string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/v2/labs/"+httpLab+"/publish", strings.NewReader(""))
	req.AddCookie(&http.Cookie{Name: "leetkob_session", Value: token})
	req.Header.Set("X-CSRF-Token", csrf)
	req.Header.Set("Origin", origin)
	req.Header.Set("Idempotency-Key", key)
	handler.ServeHTTP(rec, req)
	return rec
}

func gradeRequest(handler http.Handler, token string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/v2/labs/"+httpLab+"/grades/me", nil)
	req.AddCookie(&http.Cookie{Name: "leetkob_session", Value: token})
	handler.ServeHTTP(rec, req)
	return rec
}

func TestPublishMapsAuthorizationChangesDuringCommit(t *testing.T) {
	for _, tc := range []struct {
		err     error
		status  int
		problem string
	}{
		{publication.ErrActorNotFound, http.StatusUnauthorized, "authentication-required"},
		{publication.ErrTARole, http.StatusForbidden, "role-required"},
	} {
		handler, _, pubs, _ := publicationFixture()
		pubs.publishErr = tc.err
		rec := publishRequest(handler, "ta-token", "ta-csrf", httpOrigin, "publish-auth-change")
		if rec.Code != tc.status || !strings.Contains(rec.Body.String(), "/"+tc.problem+"\"") {
			t.Fatalf("publish after authorization change = %d %s", rec.Code, rec.Body.String())
		}
	}
}
