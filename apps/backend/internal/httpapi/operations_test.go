package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/operations"
)

const (
	observerID = "24cf4bd5-aab4-4a3e-af1e-97038f1b0105"
	opsLabID   = "6f0c1a10-7b21-4a11-8c11-aaaaaaaaaaaa"
	opsSubID   = "6f0c1a10-7b21-4a11-8c11-444444444444"
)

var operationsNow = time.Date(2026, 12, 13, 8, 0, 0, 0, time.UTC)

type operationsAccounts struct {
	access.Repository
	session access.SessionRow
	classes []access.Class
}

func (a operationsAccounts) SessionByTokenHash(_ context.Context, hash []byte) (access.SessionRow, bool, error) {
	return a.session, string(hash) == string(access.HashToken("synthetic-observer-session")), nil
}

func (a operationsAccounts) Memberships(context.Context, string) ([]access.Class, error) {
	return a.classes, nil
}

func (a operationsAccounts) AllClasses(context.Context) ([]access.Class, error) {
	return nil, nil
}

type operationsRepository struct {
	reads int
	query operations.Query
	trace operations.Trace
	err   error
}

func (s *operationsRepository) Metrics(_ context.Context, query operations.Query) (operations.Metrics, error) {
	s.reads++
	s.query = query
	return operations.Metrics{From: query.From, To: query.To, ObservedAt: query.ObservedAt, LabID: query.LabID}, s.err
}

func (s *operationsRepository) Trace(context.Context, string) (operations.Trace, error) {
	s.reads++
	return s.trace, s.err
}

func (s *operationsRepository) Alerts(context.Context) (operations.Alerts, error) {
	s.reads++
	return operations.Alerts{SLO: operations.SLO(nil, 0, 0), History: []operations.Alert{}}, s.err
}

func TestOperationsRequireDedicatedObserverSession(t *testing.T) {
	for _, tc := range []struct {
		name    string
		userID  string
		role    string
		classes []access.Class
		token   string
		want    int
	}{
		{"no session", observerID, access.RoleStudent, nil, "", http.StatusUnauthorized},
		{"invalid session", observerID, access.RoleStudent, nil, "fake-session", http.StatusUnauthorized},
		{"ordinary student", access.StudentA1ID, access.RoleStudent, nil, "synthetic-observer-session", http.StatusForbidden},
		{"observer with class", observerID, access.RoleStudent, []access.Class{{ID: opsLabID}}, "synthetic-observer-session", http.StatusForbidden},
		{"allowlisted TA", observerID, access.RoleTA, nil, "synthetic-observer-session", http.StatusForbidden},
		{"allowlisted administrator", observerID, access.RoleAdmin, nil, "synthetic-observer-session", http.StatusForbidden},
		{"dedicated observer", observerID, access.RoleStudent, nil, "synthetic-observer-session", http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			accounts := operationsAccounts{
				session: access.SessionRow{UserID: tc.userID, Role: tc.role, ExpiresAt: operationsNow.Add(time.Hour)},
				classes: tc.classes,
			}
			repo := &operationsRepository{}
			mux := operationsTestMux(t, accounts, repo)
			for _, path := range []string{"/v2/operations/metrics", "/v2/operations/submissions/" + opsSubID, "/v2/operations/alerts"} {
				res := operationsRequest(mux, http.MethodGet, path, tc.token)
				if res.Code != tc.want || res.Header().Get("Cache-Control") != "no-store" {
					t.Fatalf("%s got %d %q", path, res.Code, res.Body.String())
				}
				if tc.want != http.StatusOK {
					assertOperationsProblem(t, res)
				}
			}
			if tc.want == http.StatusOK && repo.reads != 3 || tc.want != http.StatusOK && repo.reads != 0 {
				t.Fatalf("dashboard reads = %d", repo.reads)
			}
		})
	}
}

func TestOperationsMetricsContract(t *testing.T) {
	repo := &operationsRepository{}
	mux := operationsTestMux(t, validOperationsAccounts(), repo)
	filtered := "/v2/operations/metrics?to=2026-12-13T07:30:00Z&labId=" + strings.ToUpper(opsLabID)
	res := operationsRequest(mux, http.MethodGet, filtered, "synthetic-observer-session")
	if res.Code != http.StatusOK || !strings.HasPrefix(res.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("metrics got %d %q", res.Code, res.Body.String())
	}
	if repo.query.From.Format(time.RFC3339) != "2026-12-13T06:30:00Z" ||
		repo.query.To.Format(time.RFC3339) != "2026-12-13T07:30:00Z" ||
		repo.query.LabID == nil || *repo.query.LabID != opsLabID || !repo.query.ObservedAt.Equal(operationsNow) {
		t.Fatalf("unexpected query %#v", repo.query)
	}
	var metrics map[string]json.RawMessage
	if err := json.Unmarshal(res.Body.Bytes(), &metrics); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"from", "to", "observedAt", "labId", "requests", "queue", "judge", "model", "findings"} {
		if _, exists := metrics[key]; !exists {
			t.Errorf("missing metrics property %q", key)
		}
	}
	for _, filter := range []string{
		"from=", "from=unparseable", "from=2026-12-01T07:30:00Z", "from=2026-12-13T08:00:00Z",
		"to=2026-12-13T08:00:01Z", "labId=", "labId=hidden-name", "from=a&from=b", "secret-filter=1", "unknown=%zz",
	} {
		res := operationsRequest(mux, http.MethodGet, "/v2/operations/metrics?"+filter, "synthetic-observer-session")
		if res.Code != http.StatusBadRequest {
			t.Fatalf("%s got %d %q", filter, res.Code, res.Body.String())
		}
		assertOperationsProblem(t, res)
	}
	res = operationsRequest(mux, http.MethodPost, "/v2/operations/metrics", "synthetic-observer-session")
	if res.Code != http.StatusNotFound || repo.reads != 1 {
		t.Fatalf("mutation attempt got %d, total reads %d", res.Code, repo.reads)
	}
	assertOperationsProblem(t, res)
}

func TestOperationsTraceProblemsDoNotExposeRepositoryError(t *testing.T) {
	repo := &operationsRepository{}
	mux := operationsTestMux(t, validOperationsAccounts(), repo)
	for _, tc := range []struct {
		id   string
		err  error
		want int
	}{
		{"no-id", nil, http.StatusBadRequest},
		{opsSubID, operations.ErrTraceNotFound, http.StatusNotFound},
		{opsSubID, errors.New("synthetic-provider-prompt"), http.StatusInternalServerError},
	} {
		repo.err = tc.err
		res := operationsRequest(mux, http.MethodGet, "/v2/operations/submissions/"+tc.id, "synthetic-observer-session")
		if res.Code != tc.want || strings.Contains(res.Body.String(), "synthetic-provider-prompt") {
			t.Fatalf("got %d %q", res.Code, res.Body.String())
		}
		assertOperationsProblem(t, res)
	}
}

func operationsTestMux(t *testing.T, accounts access.Repository, repo operations.Repository) *http.ServeMux {
	t.Helper()
	ids, err := ParseObserverIDs(" " + strings.ToUpper(observerID) + " ")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	Register(mux, Dependencies{})
	(&OperationsHandler{Accounts: accounts, Repo: repo, ObserverIDs: ids, Now: func() time.Time { return operationsNow }}).Register(mux)
	return mux
}

func validOperationsAccounts() operationsAccounts {
	return operationsAccounts{
		session: access.SessionRow{UserID: observerID, Role: access.RoleStudent, ExpiresAt: operationsNow.Add(time.Hour)},
	}
}

func operationsRequest(mux http.Handler, method, path, token string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	if token != "" {
		req.AddCookie(&http.Cookie{Name: access.SessionCookieName, Value: token})
	}
	req.Header.Set("X-Role", "observer")
	req.Header.Set("X-User-Id", observerID)
	res := httptest.NewRecorder()
	mux.ServeHTTP(res, req)
	return res
}

func assertOperationsProblem(t *testing.T, res *httptest.ResponseRecorder) {
	t.Helper()
	var problem struct {
		Type   string `json:"type"`
		Status int    `json:"status"`
	}
	if res.Header().Get("Content-Type") != "application/problem+json" ||
		json.Unmarshal(res.Body.Bytes(), &problem) != nil ||
		!strings.HasPrefix(problem.Type, ProblemNamespace) || problem.Status != res.Code {
		t.Fatalf("not a documented problem: %d %q", res.Code, res.Body.String())
	}
}
