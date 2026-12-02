package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/mail"
	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

type fakeSealer struct{ opened []byte }

func (f *fakeSealer) Seal(plain []byte) (string, []byte, []byte, error) {
	f.opened = append([]byte(nil), plain...)
	return "synthetic-key", []byte("synthetic-nonce"), []byte("synthetic-ciphertext"), nil
}

type fakeOnboarding struct {
	created       []onboarding.CreateVerificationInput
	email         string
	complete      onboarding.CompleteVerificationInput
	completeErr   error
	counts        map[string]int
	accountExists bool
}

func (f *fakeOnboarding) CreateVerification(_ context.Context, in onboarding.CreateVerificationInput) (onboarding.CreatedVerification, error) {
	f.created = append(f.created, in)
	return onboarding.CreatedVerification{AccountExists: f.accountExists}, nil
}

func (f *fakeOnboarding) VerificationEmail(_ context.Context, _ []byte, _ time.Time) (string, bool, error) {
	if f.email == "" {
		return "", false, nil
	}
	return f.email, true, nil
}

func (f *fakeOnboarding) CompleteVerification(_ context.Context, in onboarding.CompleteVerificationInput) (onboarding.VerificationResult, error) {
	if f.completeErr != nil {
		return onboarding.VerificationResult{}, f.completeErr
	}
	f.complete = in
	return onboarding.VerificationResult{
		User: onboarding.VerifiedUser{
			ID: "6f0c1a10-7b21-4a11-8c11-444444444444", Email: f.email,
			DisplayName: in.DisplayName, Role: "student",
		},
		ExpiresAt: in.Session.ExpiresAt,
	}, nil
}

func (f *fakeOnboarding) TakeRateLimit(_ context.Context, bucket, _ string, _ time.Time) (int, error) {
	if f.counts == nil {
		f.counts = map[string]int{}
	}
	f.counts[bucket]++
	return f.counts[bucket], nil
}

func (f *fakeOnboarding) ClassForTA(context.Context, string, string) (string, error) {
	return "Synthetic Class", nil
}

func (f *fakeOnboarding) CreateInvitation(context.Context, onboarding.CreateInvitationInput) (onboarding.Invitation, bool, error) {
	return onboarding.Invitation{}, true, nil
}

func (f *fakeOnboarding) ListInvitations(context.Context, onboarding.ListInvitationsInput) (onboarding.InvitationPage, error) {
	return onboarding.InvitationPage{}, nil
}

func (f *fakeOnboarding) RevokeInvitation(context.Context, onboarding.RevokeInvitationInput) (onboarding.Invitation, error) {
	return onboarding.Invitation{}, nil
}

func (f *fakeOnboarding) AcceptInvitation(context.Context, onboarding.AcceptInvitationInput) (onboarding.AcceptedInvitation, error) {
	return onboarding.AcceptedInvitation{}, nil
}

func (f *fakeOnboarding) ListAdminClasses(context.Context, int, int) (onboarding.AdminClassPage, error) {
	return onboarding.AdminClassPage{}, nil
}

func (f *fakeOnboarding) ListTAs(context.Context, string, int, int) (onboarding.TAPage, error) {
	return onboarding.TAPage{}, nil
}

func (f *fakeOnboarding) AssignTA(context.Context, onboarding.AssignTAInput) (onboarding.TAAssignment, error) {
	return onboarding.TAAssignment{}, nil
}

func (f *fakeOnboarding) RemoveTA(context.Context, onboarding.RemoveTAInput) (onboarding.TARemoval, error) {
	return onboarding.TARemoval{}, nil
}

func (f *fakeOnboarding) FindOnboardingReplay(context.Context, string, string, string, string) (onboarding.ReplayRecord, bool, error) {
	return onboarding.ReplayRecord{}, false, nil
}

func (f *fakeOnboarding) SaveOnboardingReplay(context.Context, onboarding.ReplayRecord) error {
	return nil
}

func onboardingHandler(t *testing.T, store onboarding.InvitationStore, sealer onboarding.Sealer) *http.ServeMux {
	t.Helper()
	mux := http.NewServeMux()
	Register(mux, Dependencies{
		Onboarding: store,
		Sealer:     sealer,
		WebOrigin:  "http://127.0.0.1:3000",
		Now:        func() time.Time { return time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC) },
	})
	return mux
}

func postJSON(t *testing.T, mux http.Handler, path, origin, body string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Origin", origin)
	request.RemoteAddr = "192.0.2.10:9"
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, request)
	return rec
}

func TestRegistrationIsGenericAndQueuesOnlyForNewEmail(t *testing.T) {
	store := &fakeOnboarding{}
	sealer := &fakeSealer{}
	mux := onboardingHandler(t, store, sealer)
	for _, exists := range []bool{false, true} {
		store.accountExists = exists
		rec := postJSON(t, mux, "/v2/auth/register", "http://127.0.0.1:3000", `{"email":" New.Student@Example.Test "}`)
		if rec.Code != http.StatusAccepted || rec.Body.String() != "{\"status\":\"accepted\"}\n" {
			t.Fatalf("register = %d %q", rec.Code, rec.Body.String())
		}
	}
	if len(store.created) != 2 {
		t.Fatalf("created %d requests, want 2", len(store.created))
	}
	if store.created[0].Email != "new.student@example.test" {
		t.Fatalf("email not normalized: %q", store.created[0].Email)
	}
	if store.created[0].Message.Category != onboarding.PurposeVerification ||
		store.created[0].Message.Recipient != "new.student@example.test" {
		t.Fatalf("outbox message = %#v", store.created[0].Message)
	}
	var message mail.Message
	if err := json.Unmarshal(sealer.opened, &message); err != nil {
		t.Fatal(err)
	}
	token := strings.Split(message.Text, "#token=")[1]
	token = strings.Split(token, "\n")[0]
	if !onboarding.ValidToken(token) {
		t.Fatalf("message token = %q", token)
	}
	if !bytes.Equal(onboarding.HashToken(token), store.created[len(store.created)-1].TokenHash) {
		t.Fatal("stored digest must match the emitted token")
	}
	if strings.Contains(recString(store.created), token) {
		t.Fatal("the raw token must not be part of the stored input")
	}
}

func recString(value any) string {
	raw, _ := json.Marshal(value)
	return string(raw)
}

func TestRegistrationRejectsAuthorityFieldsAndWrongOrigin(t *testing.T) {
	store := &fakeOnboarding{}
	mux := onboardingHandler(t, store, &fakeSealer{})
	rec := postJSON(t, mux, "/v2/auth/register", "http://127.0.0.1:3000", `{"email":"a@example.test","role":"ta"}`)
	if rec.Code != http.StatusBadRequest || len(store.created) != 0 {
		t.Fatalf("authority field = %d %q", rec.Code, rec.Body.String())
	}
	rec = postJSON(t, mux, "/v2/auth/register", "http://evil.example", `{"email":"a@example.test"}`)
	if rec.Code != http.StatusForbidden || len(store.created) != 0 {
		t.Fatalf("wrong origin = %d %q", rec.Code, rec.Body.String())
	}
}

func TestRegistrationRateLimitReturnsRetryAfter(t *testing.T) {
	store := &fakeOnboarding{}
	mux := onboardingHandler(t, store, &fakeSealer{})
	for i := 0; i < registerEmailLimit; i++ {
		if rec := postJSON(t, mux, "/v2/auth/register", "http://127.0.0.1:3000", `{"email":"a@example.test"}`); rec.Code != http.StatusAccepted {
			t.Fatalf("attempt %d = %d", i+1, rec.Code)
		}
	}
	rec := postJSON(t, mux, "/v2/auth/register", "http://127.0.0.1:3000", `{"email":"a@example.test"}`)
	if rec.Code != http.StatusTooManyRequests || rec.Header().Get("Retry-After") == "" {
		t.Fatalf("rate limit = %d %q retry=%q", rec.Code, rec.Body.String(), rec.Header().Get("Retry-After"))
	}
	if len(store.created) != registerEmailLimit {
		t.Fatalf("blocked request still queued mail: %d", len(store.created))
	}
}

func TestCompleteVerificationCreatesSessionAndRejectsPolicy(t *testing.T) {
	store := &fakeOnboarding{email: "student@example.test"}
	mux := onboardingHandler(t, store, &fakeSealer{})
	token := strings.Repeat("A", 43)
	rec := postJSON(t, mux, "/v2/auth/verifications/complete", "http://127.0.0.1:3000",
		`{"token":"`+token+`","password":"synthetic-password-1","displayName":" Synthetic Student "}`)
	if rec.Code != http.StatusCreated {
		t.Fatalf("complete = %d %q", rec.Code, rec.Body.String())
	}
	if store.complete.DisplayName != "Synthetic Student" ||
		!bytes.Equal(store.complete.TokenHash, onboarding.HashToken(token)) {
		t.Fatalf("complete input = %#v", store.complete)
	}
	cookies := rec.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly || cookies[0].Name != "leetkob_session" {
		t.Fatalf("session cookie = %#v", cookies)
	}
	var body struct {
		User      struct{ Role string }
		CSRFToken string
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body.User.Role != "student" || body.CSRFToken == "" {
		t.Fatalf("session body = %q %v", rec.Body.String(), err)
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("session response must not be cached")
	}
}

func TestCompleteVerificationRejectsStalePasswordAndUnavailableToken(t *testing.T) {
	store := &fakeOnboarding{email: "student@example.test"}
	mux := onboardingHandler(t, store, &fakeSealer{})
	token := strings.Repeat("B", 43)
	rec := postJSON(t, mux, "/v2/auth/verifications/complete", "http://127.0.0.1:3000",
		`{"token":"`+token+`","password":"STUDENT@example.test","displayName":"Synthetic"}`)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("email-equal password = %d %q", rec.Code, rec.Body.String())
	}
	store.email = ""
	rec = postJSON(t, mux, "/v2/auth/verifications/complete", "http://127.0.0.1:3000",
		`{"token":"`+token+`","password":"synthetic-password-1","displayName":"Synthetic"}`)
	if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), "verification-unavailable") {
		t.Fatalf("unknown token = %d %q", rec.Code, rec.Body.String())
	}
}

func TestOnboardingWithoutKeyFailsClosed(t *testing.T) {
	store := &fakeOnboarding{}
	mux := onboardingHandler(t, store, nil)
	rec := postJSON(t, mux, "/v2/auth/register", "http://127.0.0.1:3000", `{"email":"a@example.test"}`)
	if rec.Code != http.StatusServiceUnavailable || len(store.created) != 0 {
		t.Fatalf("missing key = %d %q", rec.Code, rec.Body.String())
	}
}

func TestResendAndRegisterShareTheGenericAcceptedBody(t *testing.T) {
	store := &fakeOnboarding{}
	mux := onboardingHandler(t, store, &fakeSealer{})
	register := postJSON(t, mux, "/v2/auth/register", "http://127.0.0.1:3000", `{"email":"a@example.test"}`)
	resend := postJSON(t, mux, "/v2/auth/verifications/resend", "http://127.0.0.1:3000", `{"email":"a@example.test"}`)
	if register.Code != http.StatusAccepted || resend.Code != http.StatusAccepted ||
		register.Body.String() != resend.Body.String() {
		t.Fatalf("generic bodies differ: %q %q", register.Body.String(), resend.Body.String())
	}
	if len(store.created) != 2 {
		t.Fatalf("resend queued %d messages", len(store.created))
	}
}
