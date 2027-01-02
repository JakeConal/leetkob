package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
)

// Resolve the opaque login cookie against the same store and clock as the lab API.
type reviewSession struct{ h *harness }

func (s reviewSession) Identify(r *http.Request) (Identity, bool) {
	cookie, err := r.Cookie(access.SessionCookieName)
	if err != nil {
		return Identity{}, false
	}
	current, err := access.Load(r.Context(), s.h.store, cookie.Value, s.h.now)
	if err != nil {
		return Identity{}, false
	}
	return Identity{UserID: current.Principal.User.ID, CSRFHash: current.CSRFHash}, true
}

func TestClassAccessWithPopulatedReviewQueue(t *testing.T) {
	h := newHarness(t)
	h.mux.Handle("GET /v2/labs/{labId}/reviews", &ReviewsHandler{
		Auth: reviewSession{h}, Reviews: &postgres.ReviewRepo{Store: h.store}, WebOrigin: webOrigin,
	})
	passwords := assessmentPasswords()
	if err := access.Provision(t.Context(), h.store, passwords); err != nil {
		t.Fatal(err)
	}
	ta := h.signIn(access.EmailTAA, passwords.TeachingAssistantA)
	other := h.signIn(access.EmailTAB, passwords.TeachingAssistantB)
	admin := h.signIn(access.EmailAdmin, passwords.Admin)
	student := h.signIn(access.EmailStudentA1, passwords.StudentA1)

	body := labBody(t, "Private class A lab", "Sort the integers.", "2026-11-20T04:00:00Z", "2026-11-25T15:00:00Z", "hidden", false)
	created := h.request(http.MethodPost, "/v2/classes/"+access.ClassAID+"/labs", ta.cookie, ta.csrf, webOrigin, "", body, map[string]string{"Idempotency-Key": "class-access-lab"})
	var lab struct{ ID, ClassID string }
	if created.Code != http.StatusCreated || json.Unmarshal(created.Body.Bytes(), &lab) != nil || lab.ClassID != access.ClassAID || lab.ID == "" {
		t.Fatalf("lab creation = %d %s", created.Code, created.Body.String())
	}
	// Populate persisted evidence without a worker or provider.
	checkGuardrailReview(t, h.store, lab.ID, guardrailCase{cause: "provider-timeout", err: context.DeadlineExceeded, calls: 1, charged: 120})
	path := "/v2/labs/" + lab.ID
	const missing = "/v2/labs/6f0c1a10-7b21-4a11-8c11-cccccccccccc"
	get := func(actor signedIn, url string) *httptest.ResponseRecorder {
		return h.request(http.MethodGet, url, actor.cookie, "", "", "", nil, map[string]string{"X-Role": "admin", "X-Class-Ids": access.ClassAID})
	}
	visible := func(actor signedIn, url, marker string) {
		t.Helper()
		rec := get(actor, url)
		if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" || !strings.Contains(rec.Body.String(), marker) {
			t.Fatalf("%s expected private marker for authorized reader, status %d", url, rec.Code)
		}
	}
	concealed := func(actor signedIn, suffix string) {
		t.Helper()
		rec := get(actor, path+suffix)
		assertSameConcealment(t, rec, get(actor, missing+suffix))
		var problem contractProblem
		if json.Unmarshal(rec.Body.Bytes(), &problem) != nil || problem.Instance != path+suffix {
			t.Fatal("unexpected concealed instance")
		}
	}
	for _, actor := range []signedIn{ta, admin, student} {
		visible(actor, path, "Private class A lab")
	}
	visible(ta, path+"/reviews", "std::sort(")
	visible(admin, path+"/reviews", "std::sort(")
	concealed(student, "/reviews")
	for _, suffix := range []string{"", "/reviews"} {
		concealed(other, suffix)
		assertProblem(t, get(signedIn{}, path+suffix), http.StatusUnauthorized, "authentication-required", "Authentication required", detailAuth)
	}
	if err := h.store.RemoveMembership(t.Context(), access.TAAID, access.ClassAID, h.now); err != nil {
		t.Fatal(err)
	}
	// Still logged in, but no longer assigned. Both resources must disappear together.
	if me := h.me(ta); me.Code != http.StatusOK || !strings.Contains(me.Body.String(), `"classes":[]`) {
		t.Fatal("stale class membership")
	}
	concealed(ta, "")
	concealed(ta, "/reviews")
	visible(admin, path+"/reviews", "std::sort(")
}
