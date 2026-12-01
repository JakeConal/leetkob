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
)

type durableResultAuth struct {
	store *postgres.Store
	now   time.Time
}

func (a durableResultAuth) Identify(r *http.Request) (httpapi.Identity, bool) {
	cookie, err := r.Cookie(access.SessionCookieName)
	if err != nil {
		return httpapi.Identity{}, false
	}
	session, err := access.Load(r.Context(), a.store, cookie.Value, a.now)
	if err != nil {
		return httpapi.Identity{}, false
	}
	return httpapi.Identity{UserID: session.Principal.User.ID, CSRFHash: session.CSRFHash}, true
}

func TestPublishedResultFollowsCurrentSessionAndClass(t *testing.T) {
	fixture := postgres.SeedPublishedResultRoute(t)
	now := func() time.Time { return fixture.AfterDeadline }
	auth := durableResultAuth{store: fixture.Store, now: now()}
	publication := &httpapi.PublicationHandler{
		Auth: auth, Now: now, WebOrigin: webOrigin,
		Reviews: &postgres.ReviewRepo{Store: fixture.Store}, Publications: &postgres.PublicationRepo{Store: fixture.Store},
	}
	mux := http.NewServeMux()
	httpapi.Register(mux, httpapi.Dependencies{
		Accounts: fixture.Store, Labs: fixture.Store, Now: now, WebOrigin: webOrigin,
	})
	mux.Handle("POST /v2/labs/{labId}/publish", publication)
	mux.Handle("GET /v2/labs/{labId}/grades/me", publication)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	session := func(userID string) access.Material {
		t.Helper()
		material, err := access.NewMaterial()
		if err != nil {
			t.Fatal(err)
		}
		if err := fixture.Store.InsertSession(ctx, access.SessionInsert{
			UserID: userID, TokenHash: material.TokenHash, CSRFHash: material.CSRFHash,
			ExpiresAt: now().Add(time.Hour),
		}); err != nil {
			t.Fatal(err)
		}
		return material
	}
	ta, owner := session(fixture.TA), session(fixture.Owner)
	classmate, outsider := session(fixture.OtherStudent), session(fixture.OutsideStudent)
	labPath := "/v2/labs/" + fixture.LabID
	gradePath := labPath + "/grades/me"
	request := func(method, path string, material access.Material) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, nil).WithContext(ctx)
		req.AddCookie(&http.Cookie{Name: access.SessionCookieName, Value: material.Token})
		if method == http.MethodPost {
			req.Header.Set("X-CSRF-Token", material.CSRF)
			req.Header.Set("Origin", webOrigin)
			req.Header.Set("Idempotency-Key", "publish-result-route")
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s %s did not send Cache-Control: no-store", method, path)
		}
		return rec
	}
	assertProblem := func(rec *httptest.ResponseRecorder, status int, problem string) {
		t.Helper()
		if rec.Code != status || !strings.Contains(rec.Body.String(), "/"+problem+"\"") ||
			!strings.HasPrefix(rec.Header().Get("Content-Type"), "application/problem+json") {
			t.Fatalf("response = %d %s, want %d %s", rec.Code, rec.Body.String(), status, problem)
		}
		for _, key := range []string{`"grade"`, `"formulaGrade"`, `"deductions"`, "ban-sort"} {
			if strings.Contains(rec.Body.String(), key) {
				t.Errorf("error response exposed %q", key)
			}
		}
	}
	assertGrade := func(rec *httptest.ResponseRecorder, grade string, deductions []any) {
		t.Helper()
		var got map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
			t.Fatal(err)
		}
		want := map[string]any{"labId": fixture.LabID, "grade": grade, "formulaGrade": grade, "deductions": deductions}
		if rec.Code != http.StatusOK || !reflect.DeepEqual(got, want) {
			t.Fatalf("grade response = %d %+v, want 200 %+v", rec.Code, got, want)
		}
	}

	assertProblem(request(http.MethodGet, gradePath, owner), http.StatusNotFound, "grade-not-found")
	assertProblem(request(http.MethodGet, gradePath, classmate), http.StatusNotFound, "grade-not-found")
	assertProblem(request(http.MethodGet, gradePath, outsider), http.StatusNotFound, "resource-not-found")
	if rec := request(http.MethodPost, labPath+"/publish", ta); rec.Code != http.StatusOK {
		t.Fatalf("publish = %d %s", rec.Code, rec.Body.String())
	}
	assertGrade(request(http.MethodGet, gradePath, owner), "7.00", []any{
		map[string]any{"constraintId": "ban-sort", "amount": "3.00", "reason": "fixture decision"},
	})
	assertGrade(request(http.MethodGet, gradePath+"?userId="+fixture.Owner, classmate), "0.00", []any{})
	assertProblem(request(http.MethodGet, gradePath, outsider), http.StatusNotFound, "resource-not-found")
	if rec := request(http.MethodPost, "/v2/auth/logout", owner); rec.Code != http.StatusNoContent {
		t.Fatalf("logout = %d %s", rec.Code, rec.Body.String())
	}
	assertProblem(request(http.MethodGet, gradePath, owner), http.StatusUnauthorized, "authentication-required")
	assertGrade(request(http.MethodGet, gradePath, classmate), "0.00", []any{})
}
