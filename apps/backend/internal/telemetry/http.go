package telemetry

import (
	"context"
	"net/http"
	"strings"
	"time"
)

// HTTP captures matched route templates and classifications. It deliberately
// ignores raw URLs, headers, body, network addresses and incoming trace IDs.
func (r *Recorder) HTTP(next http.Handler) http.Handler {
	if r == nil {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		t := &trace{recorder: r, link: Link{TraceID: newID(), SpanID: newID()}}
		span := &ActiveSpan{trace: t, operation: HTTPRequest, started: time.Now()}
		ctx := context.WithValue(req.Context(), contextKey{}, t)
		req = req.WithContext(ctx)
		writer := &responseStatus{ResponseWriter: w}
		returned := false
		defer func() {
			statusCode := writer.code
			switch {
			case !returned:
				statusCode = http.StatusInternalServerError
			case statusCode == 0:
				statusCode = http.StatusOK
			}
			status := OK
			switch {
			case statusCode >= 500:
				status = Error
			case statusCode >= 400:
				status = Rejected
			}
			if t.labID == "" {
				t.labID = safeID(req.PathValue("labId"))
			}
			route := req.Pattern
			if _, path, ok := strings.Cut(route, " "); ok {
				route = path
			}
			span.End(ctx, status, Fields{HTTPStatus: statusCode, Method: safeMethod(req.Method), Route: route})
		}()
		next.ServeHTTP(writer, req)
		returned = true
	})
}

func safeMethod(method string) string {
	switch method {
	case http.MethodGet, http.MethodHead, http.MethodPost, http.MethodPut, http.MethodPatch,
		http.MethodDelete, http.MethodConnect, http.MethodOptions, http.MethodTrace:
		return method
	default:
		return "OTHER"
	}
}

type responseStatus struct {
	http.ResponseWriter
	code int
}

func (w *responseStatus) WriteHeader(code int) {
	if w.code == 0 && (code >= 200 || code == http.StatusSwitchingProtocols) {
		w.code = code
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *responseStatus) Write(data []byte) (int, error) {
	if w.code == 0 {
		w.code = http.StatusOK
	}
	return w.ResponseWriter.Write(data)
}

func (w *responseStatus) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}
