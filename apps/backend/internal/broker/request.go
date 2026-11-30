package broker

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

// Request is the closed candidate-to-broker schema. It intentionally has no
// model, host, system prompt, tools, execution, role, identity, lab or run
// field: those are trusted configuration and capability state.
type Request struct {
	Statement   string       `json:"statement"`
	Constraints []Constraint `json:"constraints"`
	Source      string       `json:"source"`
	// Repair requests the fixed schema-repair note on a retry. It is a
	// bounded control flag, never free text: the candidate cannot change
	// the system prompt body, model, host, tools or identity.
	Repair bool `json:"repair,omitempty"`
}

// Constraint is one sanitized semantic constraint.
type Constraint struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

type outboundPayload struct {
	Statement   string               `json:"statement"`
	Constraints []outboundConstraint `json:"constraints"`
	Source      string               `json:"source"`
}

type outboundConstraint struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

var (
	constraintIDPattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$`)
	identifierPattern   = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$`)
)

// decodeRequest enforces one JSON object with no unknown fields and no
// trailing document. A caller cannot smuggle model, host, tool, exec, role
// or identity fields into the provider request.
func decodeRequest(body io.Reader, maxBytes int64) (Request, *Rejection) {
	raw, err := io.ReadAll(io.LimitReader(body, maxBytes+1))
	if err != nil {
		return Request{}, rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
	}
	if int64(len(raw)) > maxBytes {
		return Request{}, rejection("request-too-large", http.StatusRequestEntityTooLarge, ErrRequestTooLarge)
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	var req Request
	if err := decoder.Decode(&req); err != nil {
		return Request{}, rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return Request{}, rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
	}
	return req, nil
}

// validateRequest accepts only the sanitizer's numbered source form and
// bounded, safe identifiers. Rejection precedence is fixed so tests and
// operators see deterministic behavior without dispatch.
func validateRequest(req Request, cfg Config) *Rejection {
	if int64(len(req.Statement)) > cfg.MaxStatementBytes || int64(len(req.Source)) > cfg.MaxSourceBytes {
		return rejection("request-too-large", http.StatusRequestEntityTooLarge, ErrRequestTooLarge)
	}
	if len(req.Constraints) == 0 || len(req.Constraints) > cfg.MaxConstraints {
		return rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
	}
	if !validNumberedSource(req.Source) || containsNUL(req.Statement) {
		return rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
	}
	seen := make(map[string]struct{}, len(req.Constraints))
	for _, constraint := range req.Constraints {
		if !constraintIDPattern.MatchString(constraint.ID) {
			return rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
		}
		if constraint.Text == "" || int64(len(constraint.Text)) > cfg.MaxConstraintTextBytes || containsNUL(constraint.Text) {
			return rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
		}
		if _, duplicate := seen[constraint.ID]; duplicate {
			return rejection("invalid-request", http.StatusBadRequest, ErrInvalidRequest)
		}
		seen[constraint.ID] = struct{}{}
	}
	return nil
}

func marshalUserPayload(req Request) (string, error) {
	payload := outboundPayload{
		Statement:   req.Statement,
		Constraints: make([]outboundConstraint, len(req.Constraints)),
		Source:      req.Source,
	}
	for i, constraint := range req.Constraints {
		payload.Constraints[i] = outboundConstraint{ID: constraint.ID, Text: constraint.Text}
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

// validNumberedSource proves the source is the shape produced by
// semantic.Sanitize: one sequential "N|" prefix per physical line. A raw C++
// submission is rejected before reservation or dispatch.
func validNumberedSource(source string) bool {
	if source == "" || !strings.HasSuffix(source, "\n") || strings.ContainsAny(source, "\x00\r") {
		return false
	}
	lines := strings.Split(strings.TrimSuffix(source, "\n"), "\n")
	if len(lines) == 0 {
		return false
	}
	for i, line := range lines {
		if !strings.HasPrefix(line, strconv.Itoa(i+1)+"|") {
			return false
		}
	}
	return true
}

func containsNUL(value string) bool {
	return strings.IndexByte(value, 0) >= 0
}

func validIdentifier(value string) bool {
	return identifierPattern.MatchString(value)
}
