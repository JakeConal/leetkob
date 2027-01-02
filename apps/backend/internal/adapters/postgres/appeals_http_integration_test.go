package postgres_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/httpapi"
	"github.com/JakeConal/leetkob/backend/internal/publication"
)

func TestPA5AppealsHTTPFlow(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	fx := postgres.SeedAppealRoute(t, ctx)
	store, databaseURL, publishedAt := fx.Store, fx.URL, fx.PublishedAt
	sessionTime := publishedAt.Add(-time.Hour)
	sessions := map[string]access.Material{}
	for _, actor := range []string{fx.TA, fx.SecondTA, fx.OtherTA, fx.Student, fx.OtherStudent} {
		material, err := access.NewMaterial()
		if err != nil {
			t.Fatal(err)
		}
		if err := store.InsertSession(ctx, access.SessionInsert{
			UserID: actor, TokenHash: material.TokenHash, CSRFHash: material.CSRFHash,
			ExpiresAt: sessionTime.Add(24 * time.Hour),
		}); err != nil {
			t.Fatal(err)
		}
		sessions[actor] = material
	}
	now := publishedAt.Add(-time.Millisecond)
	origin := "https://appeals.example.test"
	mux := http.NewServeMux()
	register := func(s *postgres.Store) {
		mux = http.NewServeMux()
		repo := &postgres.PublicationRepo{Store: s}
		auth := durableResultAuth{store: s, now: sessionTime}
		(&httpapi.AppealsHandler{Auth: auth, Appeals: repo, WebOrigin: origin, Now: func() time.Time { return now }}).Register(mux)
		publicationHandler := &httpapi.PublicationHandler{
			Auth: auth, Reviews: &postgres.ReviewRepo{Store: s}, Publications: repo,
			WebOrigin: origin, Now: func() time.Time { return now },
		}
		mux.Handle("GET /v2/labs/{labId}/grades/me", publicationHandler)
		mux.Handle("POST /v2/labs/{labId}/publish", publicationHandler)
	}
	register(store)
	request := func(actor, method, path, key, body string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body)).WithContext(ctx)
		req.AddCookie(&http.Cookie{Name: access.SessionCookieName, Value: sessions[actor].Token})
		req.Header.Set("Origin", origin)
		req.Header.Set("X-CSRF-Token", sessions[actor].CSRF)
		req.Header.Set("Idempotency-Key", key)
		req.Header.Set("Content-Type", "application/json")
		if actor == fx.OtherTA {
			req.Header.Set("X-Role", "ta")
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s %s lacks cache protection", method, path)
		}
		return rec
	}
	check := func(rec *httptest.ResponseRecorder, status int, problem string) map[string]any {
		t.Helper()
		if rec.Code != status {
			t.Fatalf("status=%d body=%s, want %d %s", rec.Code, rec.Body.String(), status, problem)
		}
		var body map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		if problem != "" && (rec.Header().Get("Content-Type") != "application/problem+json" || body["type"] != httpapi.ProblemNamespace+problem) {
			t.Fatalf("unexpected problem: %s", rec.Body.String())
		}
		return body
	}
	lab := "/v2/labs/" + fx.LabID
	grade := lab + "/grades/me/detail"
	source := "/v2/submissions/" + fx.SubmissionID + "/source"
	appeals := lab + "/appeals"
	explanation := `{"explanation":"Line two calls my own helper."}`
	appealPath := func(deduction string) string { return "/v2/deductions/" + deduction + "/appeals" }

	check(request(fx.Student, "GET", grade, "", ""), 404, "grade-not-found")
	check(request(fx.Student, "GET", source, "", ""), 404, "submission-not-found")
	check(request(fx.TA, "GET", appeals, "", ""), 409, "grades-not-published")
	check(request(fx.Student, "POST", appealPath("ded00000-0000-4000-8000-000000000001"), "appeal-http-1", explanation), 404, "deduction-not-found")
	t.Run("A1_before_publish", func(t *testing.T) {
		fx.AssertNoAppealWrites(t)
	})
	now = publishedAt
	publishPath := lab + "/publish"
	publishResponse := request(fx.TA, "POST", publishPath, "publish-http-1", "")
	check(publishResponse, 200, "")
	gradeResult := request(fx.Student, "GET", grade, "", "")
	var detail struct {
		Grade      string
		Deductions []struct {
			ID            string
			EvidenceLines []int
		}
	}
	check(gradeResult, 200, "")
	if err := json.Unmarshal(gradeResult.Body.Bytes(), &detail); err != nil {
		t.Fatal(err)
	}
	if detail.Grade != "0.00" || len(detail.Deductions) != 2 || !reflect.DeepEqual(detail.Deductions[0].EvidenceLines, []int{2}) {
		t.Fatalf("unexpected grade detail: %s", gradeResult.Body.String())
	}
	for _, field := range []string{"internal first evidence", "std::sort(", "findingId", "source", "unsure", "evidenceText"} {
		if strings.Contains(gradeResult.Body.String(), field) {
			t.Fatalf("grade exposed %q", field)
		}
	}
	ret := request(fx.Student, "GET", source, "", "")
	if ret.Code != 200 || ret.Body.String() != fx.Source || ret.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("unexpected original source response: %d %s", ret.Code, ret.Body.String())
	}
	check(request(fx.OtherStudent, "GET", source, "", ""), 404, "submission-not-found")
	check(request(fx.TA, "GET", source, "", ""), 404, "submission-not-found")
	first := appealPath(detail.Deductions[0].ID)
	second := appealPath(detail.Deductions[1].ID)
	check(request(fx.OtherStudent, "POST", first, "appeal-http-1", explanation), 404, "deduction-not-found")
	t.Run("A2_wrong_student", func(t *testing.T) {
		fx.AssertNoAppealWrites(t)
	})
	check(request(fx.Student, "POST", first, "appeal-http-1", `{"explanation":"   "}`), 400, "invalid-request")
	check(request(fx.OtherTA, "GET", appeals, "", ""), 404, "lab-not-found")
	check(request(fx.Student, "GET", appeals, "", ""), 403, "ta-role-required")

	initial := request(fx.Student, "POST", first, "appeal-http-1", explanation)
	created := check(initial, 201, "")
	firstLocation := initial.Header().Get("Location")
	if firstLocation != first+"/"+created["id"].(string) || created["status"] != "pending" || created["revision"] != float64(1) {
		t.Fatalf("unexpected create response %s", initial.Body.String())
	}
	check(request(fx.OtherStudent, "GET", firstLocation, "", ""), 404, "deduction-not-found")
	check(request(fx.Student, "POST", first, "appeal-http-1", `{"explanation":"Different wording."}`), 409, "idempotency-key-reused")
	stale := `{"expectedRevision":2,"outcome":"accepted","reason":"The student is correct."}`
	check(request(fx.TA, "POST", firstLocation+"/resolution", "", stale), 409, "revision-conflict")
	accept := `{"expectedRevision":1,"outcome":"accepted","reason":"The student is correct."}`
	check(request(fx.OtherTA, "POST", firstLocation+"/resolution", "", accept), 404, "deduction-not-found")
	acceptedAt := publishedAt.Add(time.Minute)
	now = acceptedAt
	decision := check(request(fx.TA, "POST", firstLocation+"/resolution", "", accept), 200, "")
	if outcome := decision["resolution"].(map[string]any); outcome["resolvedBy"] != fx.TA || outcome["gradeVersion"] != float64(2) {
		t.Fatalf("unexpected decision: %v", outcome)
	}
	check(request(fx.TA, "POST", firstLocation+"/resolution", "", stale), 409, "appeal-already-resolved")
	legacy := check(request(fx.Student, "GET", lab+"/grades/me", "", ""), 200, "")
	if legacy["grade"] != "4.00" || len(legacy["deductions"].([]any)) != 1 {
		t.Fatalf("effective grade with remaining deduction = %+v", legacy)
	}

	now = publishedAt.Add(publication.AppealWindow)
	check(request(fx.Student, "POST", second, "appeal-http-2", explanation), 409, "appeal-window-closed")
	check(request(fx.Student, "POST", first, "appeal-http-3", explanation), 409, "appeal-already-exists")
	reopened, err := postgres.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	register(reopened)
	publishReplay := request(fx.TA, "POST", publishPath, "publish-http-1", "")
	if publishReplay.Code != 200 || publishReplay.Body.String() != publishResponse.Body.String() {
		t.Fatalf("publication replay differs after reconnect: %d %s", publishReplay.Code, publishReplay.Body.String())
	}
	replay := request(fx.Student, "POST", first, "appeal-http-1", explanation)
	if replay.Code != 201 || replay.Header().Get("Location") != firstLocation || replay.Body.String() != initial.Body.String() {
		t.Fatalf("replay differs after resolution, cutoff and reconnect: %d %s", replay.Code, replay.Body.String())
	}
	check(request(fx.Student, "GET", firstLocation, "", ""), 200, "")

	now = publishedAt.Add(publication.AppealWindow - time.Millisecond)
	startSecond := request(fx.Student, "POST", second, "appeal-http-2", explanation)
	check(startSecond, 201, "")
	now = now.Add(time.Hour)
	pending := check(request(fx.TA, "GET", appeals+"?status=pending&limit=1", "", ""), 200, "")
	items := pending["items"].([]any)
	if len(items) != 1 || items[0].(map[string]any)["status"] != "pending" || pending["nextCursor"] != nil {
		t.Fatalf("unexpected pending appeals: %+v", pending)
	}
	secondLocation := startSecond.Header().Get("Location")
	reject := `{"expectedRevision":1,"outcome":"rejected","reason":"The original reasoning still applies."}`
	check(request(fx.SecondTA, "POST", secondLocation+"/resolution", "", reject), 200, "")
	result := check(request(fx.Student, "GET", secondLocation, "", ""), 200, "")
	if outcome := result["resolution"].(map[string]any); outcome["reason"] != "The original reasoning still applies." || outcome["resolvedBy"] != fx.SecondTA || outcome["gradeVersion"] != float64(2) {
		t.Fatalf("unexpected rejection: %+v", outcome)
	}
	check(request(fx.SecondTA, "POST", secondLocation+"/resolution", "", accept), 409, "appeal-already-resolved")
	fresh, err := postgres.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer fresh.Close()
	register(fresh)
	owner := check(request(fx.Student, "GET", grade, "", ""), 200, "")
	staff := check(request(fx.TA, "GET", appeals, "", ""), 200, "")["items"].([]any)
	other := check(request(fx.OtherStudent, "GET", grade, "", ""), 200, "")
	t.Run("A3_persisted_decisions", func(t *testing.T) {
		if other["studentId"] != fx.OtherStudent || other["grade"] != "0.00" || len(other["deductions"].([]any)) != 0 {
			t.Fatalf("another student's result changed: %+v", other)
		}
		deductions := owner["deductions"].([]any)
		if owner["studentId"] != fx.Student || owner["grade"] != "4.00" || owner["gradeVersion"] != float64(2) || len(deductions) != 2 {
			t.Fatalf("unexpected owner result: %+v", owner)
		}
		if len(staff) != 2 {
			t.Fatalf("unexpected staff results: %+v", staff)
		}
		for i, want := range []struct {
			state, outcome, actor, reason string
			at                            time.Time
		}{
			{"removed", "accepted", fx.TA, "The student is correct.", acceptedAt},
			{"confirmed", "rejected", fx.SecondTA, "The original reasoning still applies.", now},
		} {
			row := deductions[i].(map[string]any)
			appeal := row["appeal"].(map[string]any)
			resolution := appeal["resolution"].(map[string]any)
			if row["id"] != detail.Deductions[i].ID || row["status"] != want.state ||
				appeal["deductionId"] != row["id"] || appeal["status"] != want.outcome ||
				resolution["outcome"] != want.outcome || resolution["reason"] != want.reason ||
				resolution["resolvedBy"] != want.actor || resolution["gradeVersion"] != float64(2) ||
				resolution["resolvedAt"] != want.at.UTC().Format("2006-01-02T15:04:05.000Z") {
				t.Fatalf("unexpected decision after reconnect: %+v", row)
			}
			matched := false
			for _, item := range staff {
				other := item.(map[string]any)
				if other["id"] == appeal["id"] && other["studentId"] == fx.Student &&
					other["deduction"].(map[string]any)["status"] == want.state && reflect.DeepEqual(other["resolution"], resolution) {
					matched = true
				}
			}
			if !matched {
				t.Fatalf("TA view disagrees for %v: %+v", appeal["id"], staff)
			}
		}
	})
	grades := check(request(fx.TA, "GET", lab+"/grades?limit=1", "", ""), 200, "")
	check(request(fx.TA, "GET", lab+"/grades?cursor="+grades["nextCursor"].(string), "", ""), 200, "")
	staffGrade := check(request(fx.TA, "GET", lab+"/grades/"+fx.Student, "", ""), 200, "")
	if len(staffGrade["versions"].([]any)) != 2 {
		t.Fatalf("rejection affected grade history: %+v", staffGrade)
	}
	adjustment := `{"expectedGradeVersion":2,"targetGrade":"3.25","reason":"Teaching team correction."}`
	adjustPath := lab + "/grades/" + fx.Student + "/adjustment"
	check(request(fx.TA, "PUT", adjustPath, "", `{"expectedGradeVersion":2,"targetGrade":"3.25","reason":" "}`), 400, "invalid-request")
	check(request(fx.TA, "PUT", adjustPath, "", adjustment), 200, "")
	check(request(fx.TA, "PUT", adjustPath, "", adjustment), 409, "revision-conflict")
	view := check(request(fx.Student, "GET", grade, "", ""), 200, "")
	if view["grade"] != "3.25" || view["formulaGrade"] != "4.00" ||
		view["manualAdjustment"].(map[string]any)["amount"] != "-0.75" {
		t.Fatalf("student correction view: %+v", view)
	}
}
