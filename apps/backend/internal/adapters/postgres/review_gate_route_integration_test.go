package postgres_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/httpapi"
	"github.com/JakeConal/leetkob/backend/internal/review"
)

type gateItem struct {
	ID, ConstraintID, CheckerVerdict, UnsureCause string
	RequiredReview                                bool
	Deduction                                     json.Number
	Evidence                                      []review.Evidence
	Decision                                      *review.TADecision
}

func TestReviewGateFromSampleToStudentGrade(t *testing.T) {
	fx := postgres.SeedReviewGate(t)
	now := func() time.Time { return fx.AfterDeadline }
	auth := durableResultAuth{store: fx.Store, now: now()}
	repo := &postgres.ReviewRepo{Store: fx.Store}
	reviews := &httpapi.ReviewsHandler{Auth: auth, Reviews: repo, WebOrigin: webOrigin, Now: now}
	publish := &httpapi.PublicationHandler{
		Auth: auth, Reviews: repo, Publications: &postgres.PublicationRepo{Store: fx.Store},
		WebOrigin: webOrigin, Now: now,
	}
	mux := http.NewServeMux()
	mux.Handle("GET /v2/labs/{labId}/reviews", reviews)
	mux.Handle("POST /v2/labs/{labId}/reviews/{findingId}/decision", reviews)
	mux.Handle("POST /v2/labs/{labId}/publish", publish)
	mux.Handle("GET /v2/labs/{labId}/grades/me", publish)
	session := func(user string) access.Material {
		t.Helper()
		m, err := access.NewMaterial()
		if err != nil {
			t.Fatal(err)
		}
		if err := fx.Store.InsertSession(t.Context(), access.SessionInsert{UserID: user, TokenHash: m.TokenHash, CSRFHash: m.CSRFHash, ExpiresAt: now().Add(time.Hour)}); err != nil {
			t.Fatal(err)
		}
		return m
	}
	ta, student, other := session(fx.TA), session(fx.Student), session(fx.OtherTA)
	request := func(actor access.Material, path, body string, want int, problem string) []byte {
		t.Helper()
		method := http.MethodGet
		if path == "/publish" || body != "" {
			method = http.MethodPost
		}
		req := httptest.NewRequest(method, "/v2/labs/"+fx.LabID+path, strings.NewReader(body))
		req.AddCookie(&http.Cookie{Name: access.SessionCookieName, Value: actor.Token})
		req.Header.Set("X-Role", "ta")
		if method == http.MethodPost {
			req.Header.Set("Origin", webOrigin)
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("X-CSRF-Token", actor.CSRF)
			req.Header.Set("Idempotency-Key", "review-gate-test-01")
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != want || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s %s: %d %s", method, path, rec.Code, rec.Body.String())
		}
		if problem != "" {
			var p struct {
				Type, Detail string
				Status       int
			}
			if !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/problem+json") ||
				json.Unmarshal(rec.Body.Bytes(), &p) != nil || !strings.HasSuffix(p.Type, "/"+problem) ||
				p.Detail == "" || p.Status != want || strings.Contains(rec.Body.String(), `"deductions"`) {
				t.Fatalf("expected %s, got %s", problem, rec.Body.String())
			}
		}
		return rec.Body.Bytes()
	}
	load := func(limit, pending int) []gateItem {
		t.Helper()
		var items []gateItem
		cursor := ""
		for {
			path := fmt.Sprintf("/reviews?limit=%d", limit)
			if cursor != "" {
				path += "&cursor=" + url.QueryEscape(cursor)
			}
			var page struct {
				Items             []gateItem
				ReviewPending     int
				ProcessingPending bool
				NextCursor        *string
			}
			if err := json.Unmarshal(request(ta, path, "", 200, ""), &page); err != nil {
				t.Fatal(err)
			}
			if page.ReviewPending != pending || page.ProcessingPending || len(page.Items) == 0 || len(page.Items) > limit {
				t.Fatalf("wrong readiness or page size: %d pending, processing=%t, items=%d", page.ReviewPending, page.ProcessingPending, len(page.Items))
			}
			items = append(items, page.Items...)
			if page.NextCursor == nil {
				break
			}
			cursor = *page.NextCursor
			if cursor == "" || len(items) >= 13 {
				t.Fatal("invalid pagination")
			}
		}
		if len(items) != 13 {
			t.Fatalf("got %d findings", len(items))
		}
		return items
	}
	concealed := func() {
		t.Helper()
		fx.AssertUnpublished(t)
		request(student, "/grades/me", "", 404, "grade-not-found")
	}
	// H1. A cursor and a different page size must not redraw the sample.
	first := load(3, 4)
	if !reflect.DeepEqual(first, load(13, 4)) {
		t.Fatal("pagination changed the sample")
	}
	if first[0].CheckerVerdict != "violation" || !first[0].RequiredReview || first[0].Deduction != "3.00" ||
		len(first[0].Evidence) != 1 || first[0].Evidence[0].Line != 2 || first[0].Evidence[0].Text != "  std::sort(a, a + n);" {
		t.Fatal("missing violation evidence or deduction")
	}
	if first[1].CheckerVerdict != "unsure" || !first[1].RequiredReview ||
		first[1].UnsureCause != "provider-timeout" || first[1].Deduction != "1.50" {
		t.Fatal("missing unsure review or cause")
	}
	var sample []gateItem
	for _, f := range first[2:] {
		if f.CheckerVerdict != "pass" || f.Deduction != "1.00" {
			t.Fatalf("unexpected pass %s", f.ID)
		}
		if f.RequiredReview {
			sample = append(sample, f)
		}
	}
	if len(sample) != 2 || sample[0].ID == sample[1].ID {
		t.Fatalf("sample size = %d, want two distinct passes", len(sample))
	}
	decide := func(f gateItem, body string) {
		t.Helper()
		request(ta, "/reviews/"+f.ID+"/decision", body, 200, "")
	}
	const pass = `{"expectedRevision":1,"verdict":"pass","reason":"Checked the source."}`
	decide(first[0], `{"expectedRevision":1,"verdict":"violation","reason":"Uses std::sort.","evidence":{"line":2,"text":"  std::sort(a, a + n);"}}`)
	decide(first[1], pass)
	decide(sample[0], pass)
	// H2. Only the second sampled pass remains undecided.
	pending := load(4, 1)
	request(ta, "/publish", "", 409, "reviews-pending")
	concealed()
	if !reflect.DeepEqual(pending, load(13, 1)) {
		t.Fatal("refusal changed the queue")
	}
	decide(sample[1], pass)
	ready := load(13, 0)
	if ready[0].Decision == nil || ready[0].Decision.Verdict != "violation" || ready[0].Decision.DecidedBy != fx.TA {
		t.Fatal("missing TA confirmation")
	}
	concealed()
	// H3. Neither role may release even a fully reviewed lab.
	request(student, "/publish", "", 403, "role-required")
	concealed()
	request(other, "/publish", "", 404, "resource-not-found")
	concealed()
	if !reflect.DeepEqual(ready, load(5, 0)) {
		t.Fatal("wrong-role request changed decisions")
	}
	request(ta, "/publish", "", 200, "")
	var grade struct {
		Grade      string
		Deductions []struct{ ConstraintID, Amount, Reason string }
	}
	if err := json.Unmarshal(request(student, "/grades/me", "", 200, ""), &grade); err != nil {
		t.Fatal(err)
	}
	if grade.Grade != "7.00" || len(grade.Deductions) != 1 || grade.Deductions[0].ConstraintID != "ban-sort" ||
		grade.Deductions[0].Amount != "3.00" || grade.Deductions[0].Reason != "Uses std::sort." {
		t.Fatalf("unexpected published grade %+v", grade)
	}
}
