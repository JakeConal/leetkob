package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

func TestGradesMeBeforeAndAfterPublicationIsOwnerOnly(t *testing.T) {
	handler, _, pubs, _ := publicationFixture()

	pubs.gradeErrs = map[string]error{
		httpStudent:      publication.ErrGradeNotFound,
		httpOtherStudent: publication.ErrGradeNotFound,
	}
	for _, token := range []string{"student-token", "other-student-token"} {
		rec := gradeRequest(handler, token)
		if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), "grade-not-found") {
			t.Fatalf("%s before publication status %d body %s", token, rec.Code, rec.Body.String())
		}
	}

	pubs.gradeErrs = nil
	pubs.grades = map[string]publication.GradeView{
		httpStudent: {
			LabID: httpLab, GradeHundredths: 700, FormulaHundredths: 700,
			Deductions: []publication.GradeDeduction{{ConstraintID: "ban-sort", AmountHundredths: 300, Reason: "confirmed"}},
		},
		httpOtherStudent: {
			LabID: httpLab, GradeHundredths: 1000, FormulaHundredths: 1000,
		},
	}

	owner := gradeRequest(handler, "student-token")
	if owner.Code != http.StatusOK || pubs.lastGradeUser != httpStudent || pubs.lastGradeLab != httpLab {
		t.Fatalf("owner status %d user %q lab %q body %s", owner.Code, pubs.lastGradeUser, pubs.lastGradeLab, owner.Body.String())
	}
	var ownerBody gradeBody
	if err := json.Unmarshal(owner.Body.Bytes(), &ownerBody); err != nil {
		t.Fatal(err)
	}
	if ownerBody.LabID != httpLab || ownerBody.Grade != "7.00" || len(ownerBody.Deductions) != 1 ||
		ownerBody.Deductions[0].ConstraintID != "ban-sort" || ownerBody.Deductions[0].Amount != "3.00" {
		t.Fatalf("owner projection = %+v", ownerBody)
	}
	if strings.Contains(owner.Body.String(), "10.00") {
		t.Fatalf("owner response contains another student's grade: %s", owner.Body.String())
	}

	other := gradeRequest(handler, "other-student-token")
	if other.Code != http.StatusOK || pubs.lastGradeUser != httpOtherStudent {
		t.Fatalf("other student status %d user %q body %s", other.Code, pubs.lastGradeUser, other.Body.String())
	}
	var otherBody gradeBody
	if err := json.Unmarshal(other.Body.Bytes(), &otherBody); err != nil {
		t.Fatal(err)
	}
	if otherBody.LabID != httpLab || otherBody.Grade != "10.00" || len(otherBody.Deductions) != 0 {
		t.Fatalf("other student projection = %+v", otherBody)
	}
	for _, secret := range []string{"7.00", "ban-sort", "confirmed"} {
		if strings.Contains(other.Body.String(), secret) {
			t.Fatalf("other student received the owner's %q: %s", secret, other.Body.String())
		}
	}

	// The route has no user identifier. A query cannot select another owner,
	// and a path segment in place of "me" is not a route at all.
	spoof := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/v2/labs/"+httpLab+"/grades/me?userId="+httpOtherStudent, nil)
	req.AddCookie(&http.Cookie{Name: "leetkob_session", Value: "student-token"})
	handler.ServeHTTP(spoof, req)
	if spoof.Code != http.StatusOK || pubs.lastGradeUser != httpStudent || strings.Contains(spoof.Body.String(), "10.00") {
		t.Fatalf("query selected another owner: status %d user %q body %s", spoof.Code, pubs.lastGradeUser, spoof.Body.String())
	}

	direct := httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/v2/labs/"+httpLab+"/grades/"+httpOtherStudent, nil)
	req.AddCookie(&http.Cookie{Name: "leetkob_session", Value: "student-token"})
	handler.ServeHTTP(direct, req)
	if direct.Code != http.StatusNotFound || strings.Contains(direct.Body.String(), "10.00") {
		t.Fatalf("direct owner segment status %d body %s", direct.Code, direct.Body.String())
	}

	for _, token := range []string{"ta-token", "admin-token"} {
		rec := gradeRequest(handler, token)
		if rec.Code != http.StatusForbidden || strings.Contains(rec.Body.String(), "7.00") {
			t.Fatalf("%s grades/me status %d body %s", token, rec.Code, rec.Body.String())
		}
	}

	missing := httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodGet, "/v2/labs/"+httpLab+"/grades/me", nil)
	handler.ServeHTTP(missing, req)
	if missing.Code != http.StatusUnauthorized {
		t.Fatalf("missing session status = %d", missing.Code)
	}
}

func TestProductionPublicationHandlerRejectsTheUnversionedPublishPath(t *testing.T) {
	handler, _, pubs, _ := publicationFixture()
	for _, path := range []string{
		"/labs/" + httpLab + "/publish",
		"/v1/labs/" + httpLab + "/publish",
		"/v2/labs/" + httpLab + "/publish/extra",
	} {
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(""))
		req.AddCookie(&http.Cookie{Name: "leetkob_session", Value: "ta-token"})
		req.Header.Set("X-CSRF-Token", "ta-csrf")
		req.Header.Set("Origin", httpOrigin)
		req.Header.Set("Idempotency-Key", "legacy-publish-0001")
		req.Header.Set("X-Role", "ta")
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound || !strings.Contains(rec.Body.String(), "resource-not-found") {
			t.Fatalf("%s status %d body %s", path, rec.Code, rec.Body.String())
		}
		if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/problem+json") {
			t.Fatalf("%s content type %q", path, ct)
		}
	}
	if pubs.publishCalls != 0 {
		t.Fatalf("legacy route reached the publication store %d times", pubs.publishCalls)
	}

	accepted := publishRequest(handler, "ta-token", "ta-csrf", httpOrigin, "versioned-publish-0001")
	if accepted.Code != http.StatusOK || pubs.publishCalls != 1 {
		t.Fatalf("versioned route status %d calls %d body %s", accepted.Code, pubs.publishCalls, accepted.Body.String())
	}
}
