package httpapi

import (
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/operations"
	"github.com/JakeConal/leetkob/backend/internal/submit"
)

const maxOperationsWindow = 7 * 24 * time.Hour

// OperationsHandler exposes read-only dashboard views to dedicated observer
// accounts. The normal session and membership checks still apply.
type OperationsHandler struct {
	Accounts    access.Repository
	Repo        operations.Repository
	ObserverIDs map[string]struct{}
	Now         func() time.Time
}

// ParseObserverIDs accepts only comma-separated verified account IDs from
// server configuration. An empty value authorizes no account.
func ParseObserverIDs(raw string) (map[string]struct{}, error) {
	ids := make(map[string]struct{})
	if strings.TrimSpace(raw) == "" {
		return ids, nil
	}
	for _, value := range strings.Split(raw, ",") {
		id := strings.ToLower(strings.TrimSpace(value))
		if !submit.ValidUUID(id) {
			return nil, errors.New("invalid PA5_OBSERVER_IDS: expected comma-separated account UUIDs")
		}
		ids[id] = struct{}{}
	}
	return ids, nil
}

func (h *OperationsHandler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /v2/operations/metrics", h.metrics)
	mux.HandleFunc("GET /v2/operations/submissions/{submissionId}", h.trace)
	mux.HandleFunc("GET /v2/operations/alerts", h.alerts)
}

func (h *OperationsHandler) authorize(w http.ResponseWriter, r *http.Request) (time.Time, bool) {
	sessions := &api{deps: Dependencies{Accounts: h.Accounts, Now: h.Now}}
	authenticated, ok := sessions.authenticate(w, r)
	if !ok {
		return time.Time{}, false
	}
	principal := authenticated.Principal
	_, observer := h.ObserverIDs[principal.User.ID]
	if !observer || principal.User.Role != access.RoleStudent || len(principal.Classes) != 0 {
		writeRole(w, r)
		return time.Time{}, false
	}
	return sessions.now(), true
}

func (h *OperationsHandler) metrics(w http.ResponseWriter, r *http.Request) {
	now, ok := h.authorize(w, r)
	if !ok {
		return
	}
	query, err := parseOperationsQuery(r.URL.RawQuery, now)
	if err != nil {
		writeInvalid(w, r)
		return
	}
	metrics, err := h.Repo.Metrics(r.Context(), query)
	if err != nil {
		writeInternal(w, r)
		return
	}
	writeJSON(w, http.StatusOK, metrics)
}

func (h *OperationsHandler) trace(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.authorize(w, r); !ok {
		return
	}
	id := strings.ToLower(r.PathValue("submissionId"))
	if r.URL.RawQuery != "" || !submit.ValidUUID(id) {
		writeInvalid(w, r)
		return
	}
	trace, err := h.Repo.Trace(r.Context(), id)
	switch {
	case errors.Is(err, operations.ErrTraceNotFound):
		writeNotFound(w, r)
	case err != nil:
		writeInternal(w, r)
	default:
		writeJSON(w, http.StatusOK, trace)
	}
}

func (h *OperationsHandler) alerts(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.authorize(w, r); !ok {
		return
	}
	if r.URL.RawQuery != "" {
		writeInvalid(w, r)
		return
	}
	alerts, err := h.Repo.Alerts(r.Context())
	if err != nil {
		writeInternal(w, r)
		return
	}
	writeJSON(w, http.StatusOK, alerts)
}

func parseOperationsQuery(raw string, now time.Time) (operations.Query, error) {
	values, err := url.ParseQuery(raw)
	if err != nil {
		return operations.Query{}, access.ErrInvalid
	}
	q := operations.Query{To: now, ObservedAt: now}
	var hasFrom bool
	for key, values := range values {
		if len(values) != 1 {
			return operations.Query{}, access.ErrInvalid
		}
		switch key {
		case "from", "to":
			at, err := time.Parse(time.RFC3339, values[0])
			if err != nil {
				return operations.Query{}, access.ErrInvalid
			}
			if key == "from" {
				q.From = at.UTC()
				hasFrom = true
			} else {
				q.To = at.UTC()
			}
		case "labId":
			id := strings.ToLower(values[0])
			if !submit.ValidUUID(id) {
				return operations.Query{}, access.ErrInvalid
			}
			q.LabID = &id
		default:
			return operations.Query{}, access.ErrInvalid
		}
	}
	if !hasFrom {
		q.From = q.To.Add(-time.Hour)
	}
	if q.To.After(now) || !q.From.Before(q.To) || q.To.Sub(q.From) > maxOperationsWindow {
		return operations.Query{}, access.ErrInvalid
	}
	return q, nil
}
