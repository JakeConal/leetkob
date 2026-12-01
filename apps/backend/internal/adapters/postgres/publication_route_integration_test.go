package postgres_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/httpapi"
)

const (
	csrfToken = "synthetic-direct-publish-csrf"
	webOrigin = "http://127.0.0.1:3000"
)

type publicationTestAuth map[string]httpapi.Identity

func (a publicationTestAuth) Identify(r *http.Request) (httpapi.Identity, bool) {
	session, err := r.Cookie("leetkob_session")
	if err != nil {
		return httpapi.Identity{}, false
	}
	identity, ok := a[session.Value]
	return identity, ok
}

func TestDirectPublishRefusesPendingReviewsAndUnassignedRoles(t *testing.T) {
	fixture := postgres.SeedPendingPublicationRoute(t)
	handler := &httpapi.PublicationHandler{
		Auth: publicationTestAuth{
			"assigned-ta": {UserID: fixture.TA, CSRF: csrfToken},
			"other-ta":    {UserID: fixture.OtherTA, CSRF: csrfToken},
			"student":     {UserID: fixture.Student, CSRF: csrfToken},
		},
		Reviews: &postgres.ReviewRepo{Store: fixture.Store}, Publications: &postgres.PublicationRepo{Store: fixture.Store},
		WebOrigin: webOrigin, Now: func() time.Time { return fixture.AfterDeadline },
	}
	path := "/v2/labs/" + fixture.LabID + "/publish"
	for _, tc := range []struct {
		session, problem string
		status           int
	}{
		{"assigned-ta", "reviews-pending", http.StatusConflict},
		{"other-ta", "resource-not-found", http.StatusNotFound},
		{"student", "role-required", http.StatusForbidden},
	} {
		t.Run(tc.session, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, path, nil)
			req.AddCookie(&http.Cookie{Name: "leetkob_session", Value: tc.session})
			req.Header.Set("X-CSRF-Token", csrfToken)
			req.Header.Set("Origin", webOrigin)
			req.Header.Set("Idempotency-Key", "direct-publish-"+tc.session)
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			if rec.Code != tc.status || !strings.Contains(rec.Body.String(), "/"+tc.problem) ||
				!strings.HasPrefix(rec.Header().Get("Content-Type"), "application/problem+json") {
				t.Fatalf("direct Publish = %d %s, want %d %s", rec.Code, rec.Body.String(), tc.status, tc.problem)
			}
		})
	}
	fixture.AssertUnpublished(t)
}
