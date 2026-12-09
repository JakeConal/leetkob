package httpapi

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/identity"
	"github.com/JakeConal/leetkob/backend/internal/labs"
	"github.com/JakeConal/leetkob/backend/internal/mail"
	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

const (
	bucketRegisterEmail = "register-email"
	bucketRegisterHost  = "register-client"
	bucketComplete      = "verification-complete"

	registerEmailLimit = 3
	registerHostLimit  = 10
	completeLimit      = 10
)

func (h *api) register(w http.ResponseWriter, r *http.Request) {
	h.createVerification(w, r)
}

func (h *api) resendVerification(w http.ResponseWriter, r *http.Request) {
	h.createVerification(w, r)
}

func (h *api) createVerification(w http.ResponseWriter, r *http.Request) {
	if !singleOrigin(r, h.deps.WebOrigin) {
		writeRole(w, r)
		return
	}
	if !jsonMedia(r.Header.Get("Content-Type")) {
		writeProblem(w, http.StatusUnsupportedMediaType, "unsupported-media-type", "Unsupported media type", "The request body must be JSON.", r.URL.Path)
		return
	}
	body, tooBig, err := readBounded(w, r, maxLoginBody)
	if tooBig {
		writeTooLarge(w, r)
		return
	}
	if err != nil {
		writeInvalid(w, r)
		return
	}
	email, ok := parseVerificationEmail(body)
	if !ok {
		writeInvalid(w, r)
		return
	}
	if h.deps.Onboarding == nil || h.deps.Sealer == nil {
		writeProblem(w, http.StatusServiceUnavailable, "unavailable", "Service unavailable", "Onboarding is temporarily unavailable.", r.URL.Path)
		return
	}
	now := h.now()
	hour := access.WindowStart(now, time.Hour)
	forwarded := strings.Join(r.Header.Values("X-Forwarded-For"), ",")
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketRegisterHost, clientHost(r.RemoteAddr, forwarded, h.deps.TrustedProxies), hour); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > registerHostLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, hour, time.Hour))
		return
	}
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketRegisterEmail, email, hour); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > registerEmailLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, hour, time.Hour))
		return
	}

	token, err := onboarding.NewToken()
	if err != nil {
		writeInternal(w, r)
		return
	}
	expires := now.Add(onboarding.VerificationTTL)
	message, err := mail.VerificationMessage(h.deps.WebOrigin, token.Secret, expires)
	if err != nil {
		writeInternal(w, r)
		return
	}
	plain, err := message.Marshal()
	if err != nil {
		writeInternal(w, r)
		return
	}
	keyID, nonce, ciphertext, err := h.deps.Sealer.Seal(plain)
	if err != nil {
		writeInternal(w, r)
		return
	}
	if _, err := h.deps.Onboarding.CreateVerification(r.Context(), onboarding.CreateVerificationInput{
		Email:     email,
		TokenHash: token.Hash,
		ExpiresAt: expires,
		Now:       now,
		Message: onboarding.OutboxMessage{
			Category:   onboarding.PurposeVerification,
			Recipient:  email,
			KeyID:      keyID,
			Nonce:      nonce,
			Ciphertext: ciphertext,
		},
	}); err != nil {
		writeInternal(w, r)
		return
	}
	writeJSON(w, http.StatusAccepted, acceptedBody{Status: "accepted"})
}

func (h *api) completeVerification(w http.ResponseWriter, r *http.Request) {
	if !singleOrigin(r, h.deps.WebOrigin) {
		writeRole(w, r)
		return
	}
	if !jsonMedia(r.Header.Get("Content-Type")) {
		writeProblem(w, http.StatusUnsupportedMediaType, "unsupported-media-type", "Unsupported media type", "The request body must be JSON.", r.URL.Path)
		return
	}
	body, tooBig, err := readBounded(w, r, maxLoginBody)
	if tooBig {
		writeTooLarge(w, r)
		return
	}
	if err != nil {
		writeInvalid(w, r)
		return
	}
	request, ok := parseVerificationComplete(body)
	if !ok {
		writeInvalid(w, r)
		return
	}
	if h.deps.Onboarding == nil {
		writeProblem(w, http.StatusServiceUnavailable, "unavailable", "Service unavailable", "Onboarding is temporarily unavailable.", r.URL.Path)
		return
	}
	tokenHash := onboarding.HashToken(request.Token)
	now := h.now()
	window := access.WindowStart(now, 15*time.Minute)
	subject := hex.EncodeToString(tokenHash)
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketComplete, subject, window); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > completeLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, window, 15*time.Minute))
		return
	}
	email, ok, err := h.deps.Onboarding.VerificationEmail(r.Context(), tokenHash, now)
	if err != nil {
		writeInternal(w, r)
		return
	}
	if !ok {
		writeVerificationUnavailable(w, r)
		return
	}
	if err := onboarding.ValidatePassword(email, request.Password); err != nil {
		writeInvalid(w, r)
		return
	}
	hash, err := identity.HashPassword(request.Password)
	if err != nil {
		writeInternal(w, r)
		return
	}
	material, err := access.NewMaterial()
	if err != nil {
		writeInternal(w, r)
		return
	}
	expires := now.Add(access.SessionTTL)
	result, err := h.deps.Onboarding.CompleteVerification(r.Context(), onboarding.CompleteVerificationInput{
		TokenHash:    tokenHash,
		PasswordHash: hash,
		DisplayName:  request.DisplayName,
		Session: onboarding.SessionInsert{
			TokenHash: material.TokenHash,
			CSRFHash:  material.CSRFHash,
			ExpiresAt: expires,
		},
		Now: now,
	})
	if errors.Is(err, onboarding.ErrVerificationUnavailable) {
		writeVerificationUnavailable(w, r)
		return
	}
	if err != nil {
		writeInternal(w, r)
		return
	}
	h.setSessionCookie(w, material.Token, result.ExpiresAt)
	writeJSON(w, http.StatusCreated, userSessionBody{
		User: userBody{
			ID:          result.User.ID,
			DisplayName: result.User.DisplayName,
			Role:        result.User.Role,
		},
		CSRFToken: material.CSRF,
		ExpiresAt: labs.FormatInstant(result.ExpiresAt),
	})
}

func writeVerificationUnavailable(w http.ResponseWriter, r *http.Request) {
	writeProblem(w, http.StatusConflict, "verification-unavailable", "Verification unavailable", "This verification link cannot be used.", r.URL.Path)
}

type acceptedBody struct {
	Status string `json:"status"`
}

type verificationEmailRequest struct {
	Email string `json:"email"`
}

type verificationCompleteRequest struct {
	Token       string `json:"token"`
	Password    string `json:"password"`
	DisplayName string `json:"displayName"`
}

func parseVerificationEmail(raw []byte) (string, bool) {
	if err := rejectDuplicateJSON(raw); err != nil {
		return "", false
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var request verificationEmailRequest
	if err := dec.Decode(&request); err != nil {
		return "", false
	}
	var extra any
	if err := dec.Decode(&extra); err != io.EOF {
		return "", false
	}
	email, err := onboarding.NormalizeEmail(request.Email)
	if err != nil {
		return "", false
	}
	return email, true
}

func parseVerificationComplete(raw []byte) (verificationCompleteRequest, bool) {
	if err := rejectDuplicateJSON(raw); err != nil {
		return verificationCompleteRequest{}, false
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var request verificationCompleteRequest
	if err := dec.Decode(&request); err != nil {
		return verificationCompleteRequest{}, false
	}
	var extra any
	if err := dec.Decode(&extra); err != io.EOF {
		return verificationCompleteRequest{}, false
	}
	if !onboarding.ValidToken(request.Token) {
		return verificationCompleteRequest{}, false
	}
	if err := onboarding.ValidatePasswordShape(request.Password); err != nil {
		return verificationCompleteRequest{}, false
	}
	displayName, err := onboarding.ValidDisplayName(request.DisplayName)
	if err != nil {
		return verificationCompleteRequest{}, false
	}
	request.DisplayName = displayName
	return request, true
}

func writeRateLimited(w http.ResponseWriter, r *http.Request, seconds int) {
	if seconds < 1 {
		seconds = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	writeProblem(w, http.StatusTooManyRequests, "rate-limited", "Rate limited", "Too many attempts. Retry after the indicated delay.", r.URL.Path)
}
