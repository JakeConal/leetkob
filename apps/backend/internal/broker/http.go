package broker

import (
	"context"
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"strings"
)

const contentJSON = "application/json"

// requestHeaders is the complete set of headers a candidate may send. Any
// other header, especially a role, identity, model or host header, is
// rejected before authentication or dispatch.
var requestHeaders = map[string]struct{}{
	"accept":            {},
	"accept-encoding":   {},
	"authorization":     {},
	"cache-control":     {},
	"connection":        {},
	"content-length":    {},
	"content-type":      {},
	"expect":            {},
	"pragma":            {},
	"te":                {},
	"trailer":           {},
	"transfer-encoding": {},
	"user-agent":        {},
}

// Handler returns the broker's bounded HTTP surface: one semantic POST and
// a health read. It exposes no filesystem, tool, execution, or arbitrary
// network operation.
func (b *Broker) Handler() http.Handler {
	return &handler{broker: b}
}

type handler struct {
	broker *Broker
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/healthz" {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", http.MethodGet)
			writeProblem(w, http.StatusMethodNotAllowed, "method-not-allowed")
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
		return
	}
	if r.URL.Path != "/v1/semantic" {
		writeProblem(w, http.StatusNotFound, "not-found")
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeProblem(w, http.StatusMethodNotAllowed, "method-not-allowed")
		return
	}
	if !onlyBoundedHeaders(r.Header) {
		writeProblem(w, http.StatusBadRequest, "invalid-request")
		return
	}
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != contentJSON {
		writeProblem(w, http.StatusUnsupportedMediaType, "unsupported-media-type")
		return
	}
	capability, ok := bearer(r.Header.Values("Authorization"))
	if !ok {
		w.Header().Set("WWW-Authenticate", "Bearer")
		writeProblem(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	defer r.Body.Close()
	request, rejected := decodeRequest(r.Body, h.broker.cfg.MaxRequestBytes)
	if rejected != nil {
		writeRejection(w, rejected)
		return
	}
	response, err := h.broker.Complete(r.Context(), capability, request)
	if err != nil {
		writeRejection(w, safeRejection(err))
		return
	}
	writeJSON(w, http.StatusOK, response)
}

func onlyBoundedHeaders(header http.Header) bool {
	for name := range header {
		if _, ok := requestHeaders[strings.ToLower(name)]; !ok {
			return false
		}
	}
	return true
}

func bearer(values []string) (string, bool) {
	if len(values) != 1 {
		return "", false
	}
	const prefix = "Bearer "
	if !strings.HasPrefix(values[0], prefix) {
		return "", false
	}
	token := strings.TrimPrefix(values[0], prefix)
	return token, token != ""
}

func safeRejection(err error) *Rejection {
	var rejected *Rejection
	if errors.As(err, &rejected) {
		return rejected
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return rejection("provider-timeout", http.StatusGatewayTimeout, ErrTimeout)
	}
	if errors.Is(err, context.Canceled) {
		return rejection("request-canceled", http.StatusRequestTimeout, ErrCanceled)
	}
	return rejection("internal-error", http.StatusInternalServerError, errors.New("broker: internal failure"))
}

type problem struct {
	Type   string `json:"type"`
	Title  string `json:"title"`
	Status int    `json:"status"`
}

func writeRejection(w http.ResponseWriter, rejected *Rejection) {
	if rejected == nil {
		writeProblem(w, http.StatusInternalServerError, "internal-error")
		return
	}
	if rejected.Status == http.StatusUnauthorized {
		w.Header().Set("WWW-Authenticate", "Bearer")
	}
	writeProblem(w, rejected.Status, rejected.Code)
}

func writeProblem(w http.ResponseWriter, status int, code string) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(problem{
		Type:   "urn:leetkob:broker:" + code,
		Title:  problemTitle(code),
		Status: status,
	})
}

func problemTitle(code string) string {
	switch code {
	case "invalid-request":
		return "The request does not match the closed sanitized semantic schema."
	case "request-too-large":
		return "The request or one bounded field is too large."
	case "input-too-large":
		return "The sanitized input exceeds the priced model bound."
	case "unauthorized":
		return "A valid run-scoped capability is required."
	case "budget-exceeded":
		return "The lab or run spending ceiling would be exceeded."
	case "call-ceiling":
		return "The lab or run call ceiling has been reached."
	case "provider-timeout":
		return "The provider call exceeded its deadline. The reservation was retained."
	case "provider-failed":
		return "The provider call failed. No provider detail is exposed."
	case "request-canceled":
		return "The request was canceled."
	case "unsupported-media-type":
		return "Content-Type must be application/json."
	case "method-not-allowed":
		return "The method is not allowed for this resource."
	case "not-found":
		return "The resource does not exist."
	default:
		return "The trusted broker could not complete the request."
	}
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", contentJSON)
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
