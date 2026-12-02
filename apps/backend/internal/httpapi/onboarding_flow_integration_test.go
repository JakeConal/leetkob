package httpapi

import (
	"encoding/json"
	"net/http"
	"reflect"
	"regexp"
	"sync"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/mail"
)

type captureSealer struct {
	mu       sync.Mutex
	messages []mail.Message
}

func (c *captureSealer) Seal(plain []byte) (string, []byte, []byte, error) {
	message, err := mail.UnmarshalMessage(plain)
	if err != nil {
		return "", nil, nil, err
	}
	c.mu.Lock()
	c.messages = append(c.messages, message)
	c.mu.Unlock()
	return "synthetic-key", []byte("synthetic-nonce"), []byte("synthetic-ciphertext"), nil
}

func (c *captureSealer) lastToken(t *testing.T) string {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.messages) == 0 {
		t.Fatal("no synthetic message was captured")
	}
	match := regexp.MustCompile(`#token=([A-Za-z0-9_-]{43})`).FindStringSubmatch(c.messages[len(c.messages)-1].Text)
	if match == nil {
		t.Fatal("synthetic message has no onboarding token")
	}
	return match[1]
}

func TestOnboardingEndToEndFlow(t *testing.T) {
	h := newHarness(t)
	if err := access.Provision(t.Context(), h.store, assessmentPasswords()); err != nil {
		t.Fatal(err)
	}
	origin := webOrigin
	email := "new-" + randomHex(t, 6) + "@example.test"

	rec := h.request(http.MethodPost, "/v2/auth/register", "", "", origin, "", []byte(`{"email":"`+email+`"}`), nil)
	if rec.Code != http.StatusAccepted {
		t.Fatalf("register = %d %s", rec.Code, rec.Body.String())
	}
	token := h.sealer.lastToken(t)
	rec = h.request(http.MethodPost, "/v2/auth/verifications/complete", "", "", origin, "",
		[]byte(`{"token":"`+token+`","password":"synthetic-password-1","displayName":"New Student"}`), nil)
	if rec.Code != http.StatusCreated {
		t.Fatalf("complete = %d %s", rec.Code, rec.Body.String())
	}
	var session userSessionBody
	if err := json.Unmarshal(rec.Body.Bytes(), &session); err != nil {
		t.Fatal(err)
	}
	cookie := rec.Result().Cookies()[0].Value

	ta := h.signIn(access.EmailTAA, assessmentPasswords().TeachingAssistantA)
	rec = h.request(http.MethodPost, "/v2/classes/"+access.ClassAID+"/invitations", ta.cookie, ta.csrf, origin, "",
		[]byte(`{"email":"`+email+`"}`), map[string]string{"Idempotency-Key": "synthetic-invite-0001"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("invite = %d %s", rec.Code, rec.Body.String())
	}
	inviteToken := h.sealer.lastToken(t)
	acceptKey := "synthetic-accept-0001"
	rec = h.request(http.MethodPost, "/v2/invitations/accept", cookie, session.CSRFToken, origin, "",
		[]byte(`{"token":"`+inviteToken+`"}`), map[string]string{"Idempotency-Key": acceptKey})
	if rec.Code != http.StatusOK {
		t.Fatalf("accept = %d %s", rec.Code, rec.Body.String())
	}
	firstAccept := rec.Body.String()
	if got := h.request(http.MethodPost, "/v2/invitations/accept", cookie, session.CSRFToken, origin, "",
		[]byte(`{"token":"`+inviteToken+`"}`), map[string]string{"Idempotency-Key": acceptKey}); got.Code != http.StatusOK || !sameJSON(t, got.Body.Bytes(), recBody(firstAccept)) {
		t.Fatalf("accept replay = %d %q, want %q", got.Code, got.Body.String(), firstAccept)
	}
	// Issue a second invitation and reuse the first key with different content.
	rec = h.request(http.MethodPost, "/v2/classes/"+access.ClassAID+"/invitations", ta.cookie, ta.csrf, origin, "",
		[]byte(`{"email":"`+email+`"}`), map[string]string{"Idempotency-Key": "synthetic-invite-0003"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("second invite = %d %s", rec.Code, rec.Body.String())
	}
	differentToken := h.sealer.lastToken(t)
	if got := h.request(http.MethodPost, "/v2/invitations/accept", cookie, session.CSRFToken, origin, "",
		[]byte(`{"token":"`+differentToken+`"}`), map[string]string{"Idempotency-Key": acceptKey}); got.Code != http.StatusConflict {
		t.Fatalf("changed accept payload = %d %s, want conflict", got.Code, got.Body.String())
	}
	me := h.request(http.MethodGet, "/v2/auth/me", cookie, "", origin, "", nil, nil)
	var current currentUserBody
	_ = json.Unmarshal(me.Body.Bytes(), &current)
	if len(current.Classes) != 1 || current.Classes[0].ID != access.ClassAID {
		t.Fatalf("student classes = %+v", current.Classes)
	}

	pristine := "pristine-" + randomHex(t, 6) + "@example.test"
	rec = h.request(http.MethodPost, "/v2/auth/register", "", "", origin, "", []byte(`{"email":"`+pristine+`"}`), nil)
	if rec.Code != http.StatusAccepted {
		t.Fatal("pristine register failed")
	}
	pristineToken := h.sealer.lastToken(t)
	rec = h.request(http.MethodPost, "/v2/auth/verifications/complete", "", "", origin, "",
		[]byte(`{"token":"`+pristineToken+`","password":"synthetic-password-2","displayName":"Pristine"}`), nil)
	if rec.Code != http.StatusCreated {
		t.Fatalf("pristine complete = %d %s", rec.Code, rec.Body.String())
	}
	var pristineSession userSessionBody
	_ = json.Unmarshal(rec.Body.Bytes(), &pristineSession)
	pristineCookie := rec.Result().Cookies()[0].Value

	admin := h.signIn(access.EmailAdmin, assessmentPasswords().Admin)
	rec = h.request(http.MethodPost, "/v2/admin/classes/"+access.ClassAID+"/tas", admin.cookie, admin.csrf, origin, "",
		[]byte(`{"email":"`+pristine+`"}`), map[string]string{"Idempotency-Key": "synthetic-assign-0001"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("assign = %d %s", rec.Code, rec.Body.String())
	}
	if got := h.request(http.MethodGet, "/v2/auth/me", pristineCookie, "", origin, "", nil, nil); got.Code != http.StatusUnauthorized {
		t.Fatalf("promotion must revoke the old session, got %d", got.Code)
	}
	// A deliberate same-key retry replays the original 201 without a second audit.
	rec = h.request(http.MethodPost, "/v2/admin/classes/"+access.ClassAID+"/tas", admin.cookie, admin.csrf, origin, "",
		[]byte(`{"email":"`+pristine+`"}`), map[string]string{"Idempotency-Key": "synthetic-assign-0001"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("replay = %d %s", rec.Code, rec.Body.String())
	}
	// The earlier changed-payload invitation is still active, so this call reuses it.
	if got := h.request(http.MethodPost, "/v2/classes/"+access.ClassAID+"/invitations", ta.cookie, ta.csrf, origin, "",
		[]byte(`{"email":"`+email+`"}`), map[string]string{"Idempotency-Key": "synthetic-invite-0004"}); got.Code != http.StatusOK {
		t.Fatalf("post-accept invitation = %d %s", got.Code, got.Body.String())
	}
	// Revocation replays the same keyed response without a second mutation.
	revokeEmail := "revoke-" + randomHex(t, 6) + "@example.test"
	rec = h.request(http.MethodPost, "/v2/classes/"+access.ClassAID+"/invitations", ta.cookie, ta.csrf, origin, "",
		[]byte(`{"email":"`+revokeEmail+`"}`), map[string]string{"Idempotency-Key": "synthetic-revoke-issue-0001"})
	if rec.Code != http.StatusCreated {
		t.Fatalf("revoke invite = %d %s", rec.Code, rec.Body.String())
	}
	var issued invitationBody
	_ = json.Unmarshal(rec.Body.Bytes(), &issued)
	revokePath := "/v2/classes/" + access.ClassAID + "/invitations/" + issued.ID + "/revoke"
	rec = h.request(http.MethodPost, revokePath, ta.cookie, ta.csrf, origin, "", nil,
		map[string]string{"Idempotency-Key": "synthetic-revoke-0001"})
	if rec.Code != http.StatusOK {
		t.Fatalf("revoke = %d %s", rec.Code, rec.Body.String())
	}
	firstRevoke := rec.Body.String()
	if got := h.request(http.MethodPost, revokePath, ta.cookie, ta.csrf, origin, "", nil,
		map[string]string{"Idempotency-Key": "synthetic-revoke-0001"}); got.Code != http.StatusOK || !sameJSON(t, got.Body.Bytes(), recBody(firstRevoke)) {
		t.Fatalf("revoke replay = %d %q, want %q", got.Code, got.Body.String(), firstRevoke)
	}
}

func recBody(raw string) []byte { return []byte(raw) }

func sameJSON(t *testing.T, left, right []byte) bool {
	t.Helper()
	var a, b any
	if err := json.Unmarshal(left, &a); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(right, &b); err != nil {
		t.Fatal(err)
	}
	return reflect.DeepEqual(a, b)
}
