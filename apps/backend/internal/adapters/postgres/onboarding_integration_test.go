package postgres

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

func onboardingMessage(email string) onboarding.OutboxMessage {
	return onboarding.OutboxMessage{
		Category: onboarding.PurposeVerification, Recipient: email,
		KeyID: "synthetic-key", Nonce: []byte("synthetic-nonce"),
		Ciphertext: []byte("synthetic-ciphertext"),
	}
}

func TestOnboardingVerificationLifecycleIsAtomic(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	email := "verified-" + newUUID(t) + "@example.test"
	token, err := onboarding.NewToken()
	if err != nil {
		t.Fatal(err)
	}
	created, err := store.CreateVerification(ctx, onboarding.CreateVerificationInput{
		Email: email, TokenHash: token.Hash, ExpiresAt: now.Add(onboarding.VerificationTTL),
		Now: now, Message: onboardingMessage(email),
	})
	if err != nil || created.AccountExists {
		t.Fatalf("create = %+v, %v", created, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM onboarding_tokens WHERE lower(email) = $1`, email); got != 1 {
		t.Fatalf("tokens = %d, want 1", got)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM email_outbox WHERE recipient = $1`, email); got != 1 {
		t.Fatalf("outbox = %d, want 1", got)
	}

	sessionHash := []byte("synthetic-session-token-hash-000001")
	csrfHash := []byte("synthetic-csrf-hash-000000000001")
	material := onboarding.SessionInsert{
		TokenHash: sessionHash, CSRFHash: csrfHash, ExpiresAt: now.Add(8 * time.Hour),
	}
	result, err := store.CompleteVerification(ctx, onboarding.CompleteVerificationInput{
		TokenHash: token.Hash, PasswordHash: "$argon2id$synthetic-not-used", DisplayName: "Synthetic Student",
		Session: material, Now: now,
	})
	if err != nil {
		t.Fatalf("complete: %v", err)
	}
	if result.User.Role != "student" || result.User.Email != email {
		t.Fatalf("user = %+v", result.User)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM users WHERE id = $1 AND email_verified_at IS NOT NULL`, result.User.ID); got != 1 {
		t.Fatal("verified timestamp was not recorded")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM sessions WHERE token_hash = $1`, sessionHash); got != 1 {
		t.Fatal("session was not created")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM onboarding_tokens WHERE lower(email) = $1 AND consumed_at IS NULL`, email); got != 0 {
		t.Fatal("sibling verification tokens were not consumed")
	}
	if _, err := store.CompleteVerification(ctx, onboarding.CompleteVerificationInput{
		TokenHash: token.Hash, PasswordHash: "x", DisplayName: "Again", Session: material, Now: now,
	}); !errors.Is(err, onboarding.ErrVerificationUnavailable) {
		t.Fatalf("reuse = %v, want unavailable", err)
	}
}

func TestOnboardingExistingEmailAndExpiredToken(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	existing := "existing-" + newUUID(t) + "@example.test"
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return insertDisposableUser(ctx, tx, newUUID(t), existing)
	}); err != nil {
		t.Fatal(err)
	}
	token, _ := onboarding.NewToken()
	created, err := store.CreateVerification(ctx, onboarding.CreateVerificationInput{
		Email: existing, TokenHash: token.Hash, ExpiresAt: now.Add(time.Hour),
		Now: now, Message: onboardingMessage(existing),
	})
	if err != nil || !created.AccountExists {
		t.Fatalf("existing create = %+v, %v", created, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM onboarding_tokens WHERE lower(email) = $1`, existing); got != 0 {
		t.Fatal("existing email must not get a challenge")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM email_outbox WHERE recipient = $1`, existing); got != 0 {
		t.Fatal("existing email must not get onboarding mail")
	}

	expiredEmail := "expired-" + newUUID(t) + "@example.test"
	expired, _ := onboarding.NewToken()
	past := now.Add(-25 * time.Hour)
	if _, err := store.CreateVerification(ctx, onboarding.CreateVerificationInput{
		Email: expiredEmail, TokenHash: expired.Hash, ExpiresAt: past.Add(onboarding.VerificationTTL),
		Now: past, Message: onboardingMessage(expiredEmail),
	}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := store.VerificationEmail(ctx, expired.Hash, now); err != nil {
		t.Fatal(err)
	}
	if _, ok, err := store.VerificationEmail(ctx, expired.Hash, now); err != nil || ok {
		t.Fatal("expired token must not resolve an email")
	}
}

func TestOnboardingConcurrentCompletionCreatesOneAccount(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	email := "race-" + newUUID(t) + "@example.test"
	first, _ := onboarding.NewToken()
	second, _ := onboarding.NewToken()
	for _, token := range []onboarding.Token{first, second} {
		if _, err := store.CreateVerification(ctx, onboarding.CreateVerificationInput{
			Email: email, TokenHash: token.Hash, ExpiresAt: now.Add(time.Hour),
			Now: now, Message: onboardingMessage(email),
		}); err != nil {
			t.Fatal(err)
		}
	}
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for index, token := range []onboarding.Token{first, second} {
		wg.Add(1)
		go func(index int, token onboarding.Token) {
			defer wg.Done()
			_, err := store.CompleteVerification(ctx, onboarding.CompleteVerificationInput{
				TokenHash: token.Hash, PasswordHash: "$argon2id$synthetic-not-used",
				DisplayName: "Racer",
				Session: onboarding.SessionInsert{
					TokenHash: []byte{byte(index + 1)}, CSRFHash: []byte{byte(index + 10)},
					ExpiresAt: now.Add(time.Hour),
				},
				Now: now,
			})
			results <- err
		}(index, token)
	}
	wg.Wait()
	close(results)
	success, unavailable := 0, 0
	for err := range results {
		switch {
		case err == nil:
			success++
		case errors.Is(err, onboarding.ErrVerificationUnavailable):
			unavailable++
		default:
			t.Fatalf("unexpected error: %v", err)
		}
	}
	if success != 1 || unavailable != 1 {
		t.Fatalf("success=%d unavailable=%d, want 1/1", success, unavailable)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM users WHERE lower(email) = $1`, email); got != 1 {
		t.Fatalf("accounts = %d, want 1", got)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM sessions s JOIN users u ON u.id = s.user_id WHERE lower(u.email) = $1`, email); got != 1 {
		t.Fatalf("sessions = %d, want 1", got)
	}
}

func TestOnboardingReplayIsActorScoped(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	actor, other := newUUID(t), newUUID(t)
	seedOnboardingUser(t, store, actor, "actor-"+actor+"@example.test", "admin", false)
	seedOnboardingUser(t, store, other, "other-"+other+"@example.test", "admin", false)
	record := onboarding.ReplayRecord{
		ActorID: actor, Operation: "onboarding.invite", Resource: newUUID(t),
		Key: "synthetic-replay-key-0001", Fingerprint: "fingerprint-a", Status: 201,
		Body: []byte(`{"status":"accepted"}`),
	}
	if _, found, err := store.FindOnboardingReplay(ctx, actor, record.Operation, record.Resource, record.Key); err != nil || found {
		t.Fatal("unexpected replay before save")
	}
	if err := store.SaveOnboardingReplay(ctx, record); err != nil {
		t.Fatal(err)
	}
	got, found, err := store.FindOnboardingReplay(ctx, actor, record.Operation, record.Resource, record.Key)
	if err != nil || !found || got.Fingerprint != record.Fingerprint ||
		!strings.Contains(string(got.Body), `"accepted"`) {
		t.Fatalf("replay = %+v %v %v", got, found, err)
	}
	if _, found, _ := store.FindOnboardingReplay(ctx, other, record.Operation, record.Resource, record.Key); found {
		t.Fatal("replay leaked across actors")
	}
	if err := store.SaveOnboardingReplay(ctx, record); err != nil {
		t.Fatalf("identical retry must be harmless: %v", err)
	}
}

func TestOnboardingUpgradePreservesLegacyAccountsAndGrades(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	legacyID, classID, labID := newUUID(t), newUUID(t), newUUID(t)
	seedClass(t, store, classID, "Legacy Class")
	seedOnboardingUser(t, store, legacyID, "legacy-"+legacyID+"@example.test", "student", false)
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := tx.Exec(ctx, `
			INSERT INTO sessions (user_id, token_hash, csrf_token_hash, expires_at)
			VALUES ($1::uuid, $2, $3, $4)`,
			legacyID, []byte("legacy-session-token"), []byte("legacy-session-csrf"), now.Add(time.Hour)); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO labs (id, class_id, created_by, title, statement, opens_at, deadline,
			                  cpu_seconds, memory_mib, budget_cap_micros)
			VALUES ($1::uuid, $2::uuid, $3::uuid, 'Legacy Lab', 'Statement', $4, $5, 1, 64, 250000)`,
			labID, classID, legacyID, now.Add(-time.Hour), now.Add(time.Hour)); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO lab_publications (lab_id, grading_generation, published_at, published_by)
			VALUES ($1::uuid, 1, $2, $3::uuid)`, labID, now, legacyID); err != nil {
			return err
		}
		if err := tx.Exec(ctx, `
			INSERT INTO publication_roster (lab_id, user_id, eligible) VALUES ($1::uuid, $2::uuid, true)`,
			labID, legacyID); err != nil {
			return err
		}
		return tx.Exec(ctx, `
			INSERT INTO published_grades (lab_id, user_id, version, formula_hundredths, grade_hundredths)
			VALUES ($1::uuid, $2::uuid, 1, 700, 700)`, labID, legacyID)
	}); err != nil {
		t.Fatal(err)
	}
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM users WHERE id = $1 AND email_verified_at IS NULL`, legacyID); got != 1 {
		t.Fatal("upgrade must not fabricate verification for a legacy account")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM sessions WHERE token_hash = $1`, []byte("legacy-session-token")); got != 1 {
		t.Fatal("upgrade must not revoke legacy sessions")
	}
	var grade int
	if err := store.pool.QueryRow(ctx, `SELECT grade_hundredths FROM published_grades WHERE lab_id = $1::uuid AND user_id = $2::uuid`, labID, legacyID).Scan(&grade); err != nil || grade != 700 {
		t.Fatalf("published grade = %d, %v", grade, err)
	}
}

func TestOnboardingRateLimitIsAtomic(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	window := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	for want := 1; want <= 3; want++ {
		got, err := store.TakeRateLimit(ctx, "register-email", "atomic@example.test", window)
		if err != nil || got != want {
			t.Fatalf("attempt %d = %d, %v", want, got, err)
		}
	}
}
