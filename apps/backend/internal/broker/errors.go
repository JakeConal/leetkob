package broker

import "errors"

var (
	// ErrUnauthorized means the run-scoped capability is absent, malformed,
	// tampered with, or expired.
	ErrUnauthorized = errors.New("broker: unauthorized")
	// ErrInvalidRequest means the closed schema or sanitized shape failed.
	ErrInvalidRequest = errors.New("broker: invalid request")
	// ErrRequestTooLarge means the HTTP body or one bounded field is too large.
	ErrRequestTooLarge = errors.New("broker: request too large")
	// ErrInputTooLarge means the outbound request exceeds the priced bound.
	ErrInputTooLarge = errors.New("broker: input exceeds the priced bound")
	// ErrBudgetExceeded means a lab or run spending ceiling would be crossed.
	ErrBudgetExceeded = errors.New("broker: budget exceeded")
	// ErrCallCeiling means a lab or run call ceiling is already reached.
	ErrCallCeiling = errors.New("broker: call ceiling reached")
	// ErrProvider means the fixed provider call failed.
	ErrProvider = errors.New("broker: provider call failed")
	// ErrTimeout means the fixed provider call missed its deadline.
	ErrTimeout = errors.New("broker: provider timeout")
	// ErrCanceled means the caller canceled the request.
	ErrCanceled = errors.New("broker: request canceled")
)

// Rejection is a safe error for candidates. Error returns a fixed code and
// never a provider URL, prompt, credential, or raw transport message.
type Rejection struct {
	Code   string
	Status int
	cause  error
}

func (r *Rejection) Error() string { return r.Code }

func (r *Rejection) Unwrap() error { return r.cause }

func rejection(code string, status int, cause error) *Rejection {
	return &Rejection{Code: code, Status: status, cause: cause}
}
