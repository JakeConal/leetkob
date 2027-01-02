package httpapi

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/labs"
	"github.com/JakeConal/leetkob/backend/internal/mail"
	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

const (
	bucketInviteClass = "invitation-issue-class"
	bucketInviteActor = "invitation-issue-actor"
	bucketInviteToken = "invitation-accept-token"
	bucketAcceptUser  = "invitation-accept-user"
	bucketAdminChange = "admin-ta-change"

	inviteClassLimit = 60
	inviteActorLimit = 120
	inviteTokenLimit = 10
	acceptUserLimit  = 20
	adminChangeLimit = 60
)

type invitationDeliveryBody struct {
	State         string  `json:"state"`
	Attempts      int     `json:"attempts"`
	LastAttemptAt *string `json:"lastAttemptAt"`
}

type invitationBody struct {
	ID         string                 `json:"id"`
	ClassID    string                 `json:"classId"`
	Email      string                 `json:"email"`
	Status     string                 `json:"status"`
	CreatedAt  string                 `json:"createdAt"`
	ExpiresAt  string                 `json:"expiresAt"`
	AcceptedAt *string                `json:"acceptedAt"`
	RevokedAt  *string                `json:"revokedAt"`
	Delivery   invitationDeliveryBody `json:"delivery"`
}

type invitationListBody struct {
	Items      []invitationBody `json:"items"`
	NextCursor *string          `json:"nextCursor"`
}

type invitationIssueRequest struct {
	Email string `json:"email"`
}

type invitationAcceptRequest struct {
	Token string `json:"token"`
}

type acceptedInvitationBody struct {
	ClassID         string `json:"classId"`
	ClassName       string `json:"className"`
	EnrolledAt      string `json:"enrolledAt"`
	AlreadyEnrolled bool   `json:"alreadyEnrolled"`
}

type adminClassBody struct {
	ID                 string `json:"id"`
	Name               string `json:"name"`
	ActiveStudentCount int    `json:"activeStudentCount"`
	TACount            int    `json:"taCount"`
}

type adminClassListBody struct {
	Items      []adminClassBody `json:"items"`
	NextCursor *string          `json:"nextCursor"`
}

type taEntryBody struct {
	UserID       string `json:"userId"`
	Email        string `json:"email"`
	DisplayName  string `json:"displayName"`
	AssignedAt   string `json:"assignedAt"`
	Verification string `json:"verification"`
}

type taListBody struct {
	Items      []taEntryBody `json:"items"`
	NextCursor *string       `json:"nextCursor"`
}

type taAssignRequest struct {
	Email string `json:"email"`
}

type taAssignmentBody struct {
	UserID     string `json:"userId"`
	ClassID    string `json:"classId"`
	Role       string `json:"role"`
	AssignedAt string `json:"assignedAt"`
}

type taRemovalBody struct {
	UserID    string `json:"userId"`
	ClassID   string `json:"classId"`
	Role      string `json:"role"`
	RemovedAt string `json:"removedAt"`
}

func (h *api) listInvitations(w http.ResponseWriter, r *http.Request) {
	authn, ok := h.authenticate(w, r)
	if !ok {
		return
	}
	if authn.Principal.User.Role != access.RoleTA && authn.Principal.User.Role != access.RoleAdmin {
		writeRole(w, r)
		return
	}
	classID, ok := pathID(w, r, "classId")
	if !ok {
		return
	}
	limit, cursor, err := parseListQuery(r.URL.Query())
	if err != nil {
		writeInvalid(w, r)
		return
	}
	offset, err := decodeOffset(cursor)
	if err != nil {
		writeInvalid(w, r)
		return
	}
	if h.deps.Onboarding == nil {
		writeOnboardingUnavailable(w, r)
		return
	}
	page, err := h.deps.Onboarding.ListInvitations(r.Context(), onboarding.ListInvitationsInput{
		ClassID: classID, ActorID: authn.Principal.User.ID, ActorRole: authn.Principal.User.Role,
		Limit: limit, Offset: offset, Now: h.now(),
	})
	if err != nil {
		writeOnboardingError(w, r, err, true)
		return
	}
	items := make([]invitationBody, 0, len(page.Items))
	for _, item := range page.Items {
		items = append(items, presentInvitation(item))
	}
	var next *string
	if page.HasMore {
		encoded := encodeOffset(offset + limit)
		next = &encoded
	}
	writeJSON(w, http.StatusOK, invitationListBody{Items: items, NextCursor: next})
}

func (h *api) createInvitation(w http.ResponseWriter, r *http.Request) {
	authn, ok := h.authenticate(w, r)
	if !ok {
		return
	}
	if authn.Principal.User.Role != access.RoleTA {
		writeRole(w, r)
		return
	}
	if !h.allowMutation(w, r, authn.CSRFHash) {
		return
	}
	classID, ok := pathID(w, r, "classId")
	if !ok {
		return
	}
	key, ok := idempotencyKey(w, r)
	if !ok {
		return
	}
	body, ok := readInvitationEmail(w, r)
	if !ok {
		return
	}
	if h.deps.Onboarding == nil || h.deps.Sealer == nil {
		writeProblem(w, http.StatusServiceUnavailable, "unavailable", "Service unavailable", "Onboarding is temporarily unavailable.", r.URL.Path)
		return
	}
	now := h.now()
	hour := access.WindowStart(now, time.Hour)
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketInviteActor, authn.Principal.User.ID, hour); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > inviteActorLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, hour, time.Hour))
		return
	}
	className, err := h.deps.Onboarding.ClassForTA(r.Context(), classID, authn.Principal.User.ID)
	if err != nil {
		writeOnboardingError(w, r, err, true)
		return
	}
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketInviteClass, classID, hour); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > inviteClassLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, hour, time.Hour))
		return
	}
	h.replayable(w, r, authn.Principal.User.ID, "onboarding.invite", classID, key,
		fingerprintOf(body), true, func(ctx context.Context) (int, any, error) {
			token, err := onboarding.NewToken()
			if err != nil {
				return 0, nil, err
			}
			expires := now.Add(onboarding.InvitationTTL)
			message, err := mail.InvitationMessage(h.deps.WebOrigin, token.Secret, className, expires)
			if err != nil {
				return 0, nil, err
			}
			plain, err := message.Marshal()
			if err != nil {
				return 0, nil, err
			}
			keyID, nonce, ciphertext, err := h.deps.Sealer.Seal(plain)
			if err != nil {
				return 0, nil, err
			}
			item, created, err := h.deps.Onboarding.CreateInvitation(ctx, onboarding.CreateInvitationInput{
				ClassID: classID, ActorID: authn.Principal.User.ID, Email: body,
				TokenHash: token.Hash, ExpiresAt: expires, Now: now,
				Message: onboarding.OutboxMessage{
					Category: onboarding.PurposeInvitation, Recipient: body,
					KeyID: keyID, Nonce: nonce, Ciphertext: ciphertext,
				},
			})
			if err != nil {
				return 0, nil, err
			}
			status := http.StatusOK
			if created {
				status = http.StatusCreated
			}
			return status, presentInvitation(item), nil
		})
}

func (h *api) revokeInvitation(w http.ResponseWriter, r *http.Request) {
	authn, ok := h.authenticate(w, r)
	if !ok {
		return
	}
	if authn.Principal.User.Role != access.RoleTA {
		writeRole(w, r)
		return
	}
	if !h.allowMutation(w, r, authn.CSRFHash) {
		return
	}
	classID, ok := pathID(w, r, "classId")
	if !ok {
		return
	}
	invitationID, ok := pathID(w, r, "invitationId")
	if !ok {
		return
	}
	key, ok := idempotencyKey(w, r)
	if !ok {
		return
	}
	if h.deps.Onboarding == nil {
		writeOnboardingUnavailable(w, r)
		return
	}
	if _, err := h.deps.Onboarding.ClassForTA(r.Context(), classID, authn.Principal.User.ID); err != nil {
		writeOnboardingError(w, r, err, true)
		return
	}
	h.replayable(w, r, authn.Principal.User.ID, "onboarding.revoke-invitation",
		classID+"/"+invitationID, key, fingerprintOf(classID, invitationID), true,
		func(ctx context.Context) (int, any, error) {
			item, err := h.deps.Onboarding.RevokeInvitation(ctx, onboarding.RevokeInvitationInput{
				ClassID: classID, InvitationID: invitationID, ActorID: authn.Principal.User.ID, Now: h.now(),
			})
			if err != nil {
				return 0, nil, err
			}
			return http.StatusOK, presentInvitation(item), nil
		})
}

func (h *api) acceptInvitation(w http.ResponseWriter, r *http.Request) {
	authn, ok := h.authenticate(w, r)
	if !ok {
		return
	}
	if authn.Principal.User.Role != access.RoleStudent {
		writeRole(w, r)
		return
	}
	if !h.allowMutation(w, r, authn.CSRFHash) {
		return
	}
	key, ok := idempotencyKey(w, r)
	if !ok {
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
	var request invitationAcceptRequest
	if !decodeClosed(body, &request) || !onboarding.ValidToken(request.Token) {
		writeInvalid(w, r)
		return
	}
	if h.deps.Onboarding == nil {
		writeOnboardingUnavailable(w, r)
		return
	}
	tokenHash := onboarding.HashToken(request.Token)
	now := h.now()
	window := access.WindowStart(now, 15*time.Minute)
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketInviteToken, hex.EncodeToString(tokenHash), window); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > inviteTokenLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, window, 15*time.Minute))
		return
	}
	hour := access.WindowStart(now, time.Hour)
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketAcceptUser, authn.Principal.User.ID, hour); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > acceptUserLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, hour, time.Hour))
		return
	}
	h.replayable(w, r, authn.Principal.User.ID, "onboarding.accept-invitation",
		authn.Principal.User.ID, key, fingerprintOf(hex.EncodeToString(tokenHash)), false,
		func(ctx context.Context) (int, any, error) {
			result, err := h.deps.Onboarding.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
				UserID: authn.Principal.User.ID, TokenHash: tokenHash, Now: now,
			})
			if err != nil {
				return 0, nil, err
			}
			return http.StatusOK, acceptedInvitationBody{
				ClassID: result.ClassID, ClassName: result.ClassName,
				EnrolledAt: labs.FormatInstant(result.EnrolledAt), AlreadyEnrolled: result.AlreadyEnrolled,
			}, nil
		})
}

func (h *api) adminListClasses(w http.ResponseWriter, r *http.Request) {
	if !h.requireAdmin(w, r) {
		return
	}
	limit, cursor, err := parseListQuery(r.URL.Query())
	if err != nil {
		writeInvalid(w, r)
		return
	}
	offset, err := decodeOffset(cursor)
	if err != nil {
		writeInvalid(w, r)
		return
	}
	if h.deps.Onboarding == nil {
		writeOnboardingUnavailable(w, r)
		return
	}
	page, err := h.deps.Onboarding.ListAdminClasses(r.Context(), limit, offset)
	if err != nil {
		writeInternal(w, r)
		return
	}
	items := make([]adminClassBody, 0, len(page.Items))
	for _, item := range page.Items {
		items = append(items, adminClassBody{
			ID: item.ID, Name: item.Name,
			ActiveStudentCount: item.ActiveStudentCount, TACount: item.TACount,
		})
	}
	var next *string
	if page.HasMore {
		encoded := encodeOffset(offset + limit)
		next = &encoded
	}
	writeJSON(w, http.StatusOK, adminClassListBody{Items: items, NextCursor: next})
}

func (h *api) adminListTAs(w http.ResponseWriter, r *http.Request) {
	if !h.requireAdmin(w, r) {
		return
	}
	classID, ok := pathID(w, r, "classId")
	if !ok {
		return
	}
	limit, cursor, err := parseListQuery(r.URL.Query())
	if err != nil {
		writeInvalid(w, r)
		return
	}
	offset, err := decodeOffset(cursor)
	if err != nil {
		writeInvalid(w, r)
		return
	}
	if h.deps.Onboarding == nil {
		writeOnboardingUnavailable(w, r)
		return
	}
	page, err := h.deps.Onboarding.ListTAs(r.Context(), classID, limit, offset)
	if err != nil {
		writeOnboardingError(w, r, err, false)
		return
	}
	items := make([]taEntryBody, 0, len(page.Items))
	for _, item := range page.Items {
		items = append(items, taEntryBody{
			UserID: item.UserID, Email: item.Email, DisplayName: item.DisplayName,
			AssignedAt: labs.FormatInstant(item.AssignedAt), Verification: item.Verification,
		})
	}
	var next *string
	if page.HasMore {
		encoded := encodeOffset(offset + limit)
		next = &encoded
	}
	writeJSON(w, http.StatusOK, taListBody{Items: items, NextCursor: next})
}

func (h *api) adminAssignTA(w http.ResponseWriter, r *http.Request) {
	authn, ok := h.authenticate(w, r)
	if !ok {
		return
	}
	if authn.Principal.User.Role != access.RoleAdmin {
		writeRole(w, r)
		return
	}
	if !h.allowMutation(w, r, authn.CSRFHash) {
		return
	}
	classID, ok := pathID(w, r, "classId")
	if !ok {
		return
	}
	key, ok := idempotencyKey(w, r)
	if !ok {
		return
	}
	body, ok := readInvitationEmail(w, r)
	if !ok {
		return
	}
	if h.deps.Onboarding == nil {
		writeOnboardingUnavailable(w, r)
		return
	}
	now := h.now()
	hour := access.WindowStart(now, time.Hour)
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketAdminChange, authn.Principal.User.ID, hour); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > adminChangeLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, hour, time.Hour))
		return
	}
	h.replayable(w, r, authn.Principal.User.ID, "onboarding.assign-ta", classID, key,
		fingerprintOf(body), false, func(ctx context.Context) (int, any, error) {
			result, err := h.deps.Onboarding.AssignTA(ctx, onboarding.AssignTAInput{
				ClassID: classID, Email: body, ActorID: authn.Principal.User.ID, Now: now,
			})
			if err != nil {
				return 0, nil, err
			}
			status := http.StatusOK
			if result.Created {
				status = http.StatusCreated
			}
			return status, taAssignmentBody{
				UserID: result.UserID, ClassID: result.ClassID, Role: "ta",
				AssignedAt: labs.FormatInstant(result.AssignedAt),
			}, nil
		})
}

func (h *api) adminRemoveTA(w http.ResponseWriter, r *http.Request) {
	authn, ok := h.authenticate(w, r)
	if !ok {
		return
	}
	if authn.Principal.User.Role != access.RoleAdmin {
		writeRole(w, r)
		return
	}
	if !h.allowMutation(w, r, authn.CSRFHash) {
		return
	}
	classID, ok := pathID(w, r, "classId")
	if !ok {
		return
	}
	userID, ok := pathID(w, r, "userId")
	if !ok {
		return
	}
	key, ok := idempotencyKey(w, r)
	if !ok {
		return
	}
	if h.deps.Onboarding == nil {
		writeOnboardingUnavailable(w, r)
		return
	}
	now := h.now()
	hour := access.WindowStart(now, time.Hour)
	if attempts, err := h.deps.Onboarding.TakeRateLimit(r.Context(), bucketAdminChange, authn.Principal.User.ID, hour); err != nil {
		writeInternal(w, r)
		return
	} else if attempts > adminChangeLimit {
		writeRateLimited(w, r, access.RetryAfterSeconds(now, hour, time.Hour))
		return
	}
	h.replayable(w, r, authn.Principal.User.ID, "onboarding.remove-ta", classID+"/"+userID, key,
		fingerprintOf(classID, userID), false, func(ctx context.Context) (int, any, error) {
			result, err := h.deps.Onboarding.RemoveTA(ctx, onboarding.RemoveTAInput{
				ClassID: classID, UserID: userID, ActorID: authn.Principal.User.ID, Now: now,
			})
			if err != nil {
				return 0, nil, err
			}
			return http.StatusOK, taRemovalBody{
				UserID: result.UserID, ClassID: result.ClassID, Role: "ta",
				RemovedAt: labs.FormatInstant(result.RemovedAt),
			}, nil
		})
}

func writeOnboardingUnavailable(w http.ResponseWriter, r *http.Request) {
	writeProblem(w, http.StatusServiceUnavailable, "unavailable", "Service unavailable", "Onboarding is temporarily unavailable.", r.URL.Path)
}

func (h *api) requireAdmin(w http.ResponseWriter, r *http.Request) bool {
	authn, ok := h.authenticate(w, r)
	if !ok {
		return false
	}
	if authn.Principal.User.Role != access.RoleAdmin {
		writeRole(w, r)
		return false
	}
	return true
}

func readInvitationEmail(w http.ResponseWriter, r *http.Request) (string, bool) {
	if !jsonMedia(r.Header.Get("Content-Type")) {
		writeProblem(w, http.StatusUnsupportedMediaType, "unsupported-media-type", "Unsupported media type", "The request body must be JSON.", r.URL.Path)
		return "", false
	}
	body, tooBig, err := readBounded(w, r, maxLoginBody)
	if tooBig {
		writeTooLarge(w, r)
		return "", false
	}
	if err != nil {
		writeInvalid(w, r)
		return "", false
	}
	var request invitationIssueRequest
	if !decodeClosed(body, &request) {
		writeInvalid(w, r)
		return "", false
	}
	email, err := onboarding.NormalizeEmail(request.Email)
	if err != nil {
		writeInvalid(w, r)
		return "", false
	}
	return email, true
}

func decodeClosed(body []byte, target any) bool {
	if err := rejectDuplicateJSON(body); err != nil {
		return false
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(target); err != nil {
		return false
	}
	var extra any
	return dec.Decode(&extra) == io.EOF
}

func presentInvitation(item onboarding.Invitation) invitationBody {
	body := invitationBody{
		ID: item.ID, ClassID: item.ClassID, Email: item.Email, Status: item.Status,
		CreatedAt: labs.FormatInstant(item.CreatedAt), ExpiresAt: labs.FormatInstant(item.ExpiresAt),
		Delivery: invitationDeliveryBody{State: item.Delivery.State, Attempts: item.Delivery.Attempts},
	}
	if item.AcceptedAt != nil {
		value := labs.FormatInstant(*item.AcceptedAt)
		body.AcceptedAt = &value
	}
	if item.RevokedAt != nil {
		value := labs.FormatInstant(*item.RevokedAt)
		body.RevokedAt = &value
	}
	if item.Delivery.LastAttemptAt != nil {
		value := labs.FormatInstant(*item.Delivery.LastAttemptAt)
		body.Delivery.LastAttemptAt = &value
	}
	return body
}

func writeOnboardingError(w http.ResponseWriter, r *http.Request, err error, concealed bool) {
	var rejection onboarding.AssignmentRejection
	switch {
	case errors.Is(err, onboarding.ErrNotAuthorized):
		if concealed {
			writeNotFound(w, r)
		} else {
			writeRole(w, r)
		}
	case errors.Is(err, onboarding.ErrClassNotFound):
		writeNotFound(w, r)
	case errors.Is(err, onboarding.ErrInvitationUnavailable):
		writeProblem(w, http.StatusConflict, "invitation-unavailable", "Invitation unavailable", "This invitation cannot be used.", r.URL.Path)
	case errors.Is(err, onboarding.ErrClassCapacityReached):
		writeProblemExtra(w, http.StatusConflict, "class-capacity-reached", "Class capacity reached", "This class already has the maximum number of students.", r.URL.Path, map[string]any{"capacity": onboarding.ClassCapacity})
	case errors.As(err, &rejection):
		writeProblemExtra(w, http.StatusConflict, "ta-assignment-rejected", "TA assignment rejected", "The account is not eligible for TA assignment.", r.URL.Path, map[string]any{"reason": rejection.SafeReason()})
	default:
		writeInternal(w, r)
	}
}

func encodeOffset(offset int) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.Itoa(offset)))
}

func decodeOffset(cursor string) (int, error) {
	if cursor == "" {
		return 0, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil {
		return 0, err
	}
	offset, err := strconv.Atoi(string(raw))
	if err != nil || offset < 0 || offset > 1_000_000 {
		return 0, errors.New("invalid cursor")
	}
	return offset, nil
}

func fingerprintOf(values ...string) string {
	hash := sha256.New()
	for _, value := range values {
		_, _ = hash.Write([]byte(value))
		_, _ = hash.Write([]byte{0})
	}
	return hex.EncodeToString(hash.Sum(nil))
}

func (h *api) replayable(
	w http.ResponseWriter,
	r *http.Request,
	actorID, operation, resource, key, fingerprint string,
	concealed bool,
	mutate func(ctx context.Context) (int, any, error),
) {
	if atomic, ok := h.deps.Onboarding.(onboarding.AtomicReplayStore); ok {
		record, err := atomic.WithOnboardingReplay(
			r.Context(), actorID, operation, resource, key, fingerprint,
			func(ctx context.Context) (int, []byte, error) {
				status, body, err := mutate(ctx)
				if err != nil {
					return 0, nil, err
				}
				payload, err := json.Marshal(body)
				if err != nil {
					return 0, nil, err
				}
				return status, payload, nil
			},
		)
		if err != nil {
			if errors.Is(err, onboarding.ErrReplayMismatch) {
				writeConflict(w, r)
				return
			}
			writeOnboardingError(w, r, err, concealed)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(record.Status)
		_, _ = w.Write(record.Body)
		return
	}
	record, found, err := h.deps.Onboarding.FindOnboardingReplay(r.Context(), actorID, operation, resource, key)
	if err != nil {
		writeInternal(w, r)
		return
	}
	if found {
		if record.Fingerprint != fingerprint {
			writeConflict(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(record.Status)
		_, _ = w.Write(record.Body)
		return
	}
	status, body, err := mutate(r.Context())
	if err != nil {
		writeOnboardingError(w, r, err, concealed)
		return
	}
	payload, err := json.Marshal(body)
	if err != nil {
		writeInternal(w, r)
		return
	}
	if err := h.deps.Onboarding.SaveOnboardingReplay(r.Context(), onboarding.ReplayRecord{
		ActorID: actorID, Operation: operation, Resource: resource, Key: key,
		Fingerprint: fingerprint, Status: status, Body: payload,
	}); err != nil {
		writeInternal(w, r)
		return
	}
	writeJSON(w, status, body)
}
