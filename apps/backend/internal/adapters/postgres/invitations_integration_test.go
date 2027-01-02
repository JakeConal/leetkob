package postgres

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/onboarding"
)

func seedOnboardingUser(t *testing.T, store *Store, id, email, role string, verified bool) {
	t.Helper()
	var verifiedAt any
	if verified {
		verifiedAt = time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	}
	if err := store.Within(context.Background(), func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO users (id, email, display_name, role, password_hash, email_verified_at)
			VALUES ($1::uuid, $2, $3, $4, 'disposable-not-a-credential', $5)`,
			id, email, "Synthetic "+role, role, verifiedAt)
	}); err != nil {
		t.Fatal(err)
	}
}

func seedMembership(t *testing.T, store *Store, userID, classID string) {
	t.Helper()
	if err := store.Within(context.Background(), func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `INSERT INTO memberships (user_id, class_id) VALUES ($1::uuid, $2::uuid)`, userID, classID)
	}); err != nil {
		t.Fatal(err)
	}
}

func seedClass(t *testing.T, store *Store, classID, name string) {
	t.Helper()
	if err := store.Within(context.Background(), func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `INSERT INTO classes (id, name) VALUES ($1::uuid, $2)`, classID, name)
	}); err != nil {
		t.Fatal(err)
	}
}

func onboardingInvitation(email string) onboarding.OutboxMessage {
	return onboarding.OutboxMessage{
		Category: onboarding.PurposeInvitation, Recipient: email,
		KeyID: "synthetic-key", Nonce: []byte("synthetic-nonce"), Ciphertext: []byte("synthetic-ciphertext"),
	}
}

func TestInvitationIssueListAcceptAndRevoke(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	classID, taID := newUUID(t), newUUID(t)
	studentID := newUUID(t)
	seedClass(t, store, classID, "Synthetic Class")
	seedOnboardingUser(t, store, taID, "ta-"+taID+"@example.test", "ta", false)
	seedMembership(t, store, taID, classID)
	email := "invited-" + newUUID(t) + "@example.test"
	seedOnboardingUser(t, store, studentID, email, "student", true)

	if name, err := store.ClassForTA(ctx, classID, taID); err != nil || name != "Synthetic Class" {
		t.Fatalf("class for TA = %q, %v", name, err)
	}
	if _, err := store.ClassForTA(ctx, classID, studentID); !errors.Is(err, onboarding.ErrNotAuthorized) {
		t.Fatalf("student class scope = %v", err)
	}

	token, _ := onboarding.NewToken()
	first, created, err := store.CreateInvitation(ctx, onboarding.CreateInvitationInput{
		ClassID: classID, ActorID: taID, Email: email, TokenHash: token.Hash,
		ExpiresAt: now.Add(onboarding.InvitationTTL), Now: now, Message: onboardingInvitation(email),
	})
	if err != nil || !created || first.Status != onboarding.InvitationPending {
		t.Fatalf("issue = %+v %v %v", first, created, err)
	}
	secondToken, _ := onboarding.NewToken()
	second, created, err := store.CreateInvitation(ctx, onboarding.CreateInvitationInput{
		ClassID: classID, ActorID: taID, Email: email, TokenHash: secondToken.Hash,
		ExpiresAt: now.Add(onboarding.InvitationTTL), Now: now, Message: onboardingInvitation(email),
	})
	if err != nil || created || second.ID != first.ID {
		t.Fatalf("duplicate issue = %+v %v %v", second, created, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM onboarding_tokens WHERE class_id = $1`, classID); got != 1 {
		t.Fatalf("invitation tokens = %d, want 1", got)
	}

	page, err := store.ListInvitations(ctx, onboarding.ListInvitationsInput{
		ClassID: classID, ActorID: taID, Limit: 50, Now: now,
	})
	if err != nil || len(page.Items) != 1 || page.Items[0].ID != first.ID {
		t.Fatalf("list = %+v %v", page, err)
	}
	adminID := newUUID(t)
	seedOnboardingUser(t, store, adminID, "admin-"+adminID+"@example.test", "admin", false)
	adminPage, err := store.ListInvitations(ctx, onboarding.ListInvitationsInput{
		ClassID: classID, ActorID: adminID, ActorRole: "admin", Limit: 50, Now: now,
	})
	if err != nil || len(adminPage.Items) != 1 || adminPage.Items[0].ID != first.ID {
		t.Fatalf("admin list = %+v %v", adminPage, err)
	}

	result, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: studentID, TokenHash: token.Hash, Now: now,
	})
	if err != nil || result.AlreadyEnrolled || result.ClassID != classID {
		t.Fatalf("accept = %+v %v", result, err)
	}
	again, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: studentID, TokenHash: token.Hash, Now: now,
	})
	if err != nil || !again.AlreadyEnrolled {
		t.Fatalf("repeat accept = %+v %v", again, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM memberships WHERE user_id = $1 AND class_id = $2 AND removed_at IS NULL`, studentID, classID); got != 1 {
		t.Fatalf("memberships = %d, want 1", got)
	}

	revoked, err := store.RevokeInvitation(ctx, onboarding.RevokeInvitationInput{
		ClassID: classID, InvitationID: first.ID, ActorID: taID, Now: now,
	})
	if err != nil || revoked.Status != onboarding.InvitationAccepted {
		t.Fatalf("revoke accepted = %+v %v", revoked, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM memberships WHERE user_id = $1 AND class_id = $2 AND removed_at IS NULL`, studentID, classID); got != 1 {
		t.Fatal("revocation must not remove an accepted membership")
	}
}

func TestRemoveTARevokesPendingInvitationsAndAllowsReplacement(t *testing.T) {
	store, ctx := openSchema(t)
	now := time.Now().UTC().Truncate(time.Microsecond)
	classID, issuerID, replacementID, adminID := newUUID(t), newUUID(t), newUUID(t), newUUID(t)
	studentID, enrolledID := newUUID(t), newUUID(t)
	issuerEmail := issuerID + "@example.test"
	studentEmail, enrolledEmail := studentID+"@example.test", enrolledID+"@example.test"
	seedClass(t, store, classID, "Synthetic Invitation Class")
	seedOnboardingUser(t, store, issuerID, issuerEmail, "ta", false)
	seedOnboardingUser(t, store, replacementID, replacementID+"@example.test", "ta", false)
	seedOnboardingUser(t, store, adminID, adminID+"@example.test", "admin", false)
	seedOnboardingUser(t, store, studentID, studentEmail, "student", true)
	seedOnboardingUser(t, store, enrolledID, enrolledEmail, "student", true)
	seedMembership(t, store, issuerID, classID)
	seedMembership(t, store, replacementID, classID)

	newInvitation := func(actor, email string, at time.Time) onboarding.CreateInvitationInput {
		token, err := onboarding.NewToken()
		if err != nil {
			t.Fatal(err)
		}
		return onboarding.CreateInvitationInput{
			ClassID: classID, ActorID: actor, Email: email, TokenHash: token.Hash,
			ExpiresAt: at.Add(onboarding.InvitationTTL), Now: at, Message: onboardingInvitation(email),
		}
	}
	pending := newInvitation(issuerID, studentEmail, now)
	first, created, err := store.CreateInvitation(ctx, pending)
	if err != nil || !created {
		t.Fatalf("issue first invitation: created %t, err %v", created, err)
	}
	accepted := newInvitation(issuerID, enrolledEmail, now)
	if _, created, err := store.CreateInvitation(ctx, accepted); err != nil || !created {
		t.Fatalf("issue invitation for enrolled student: created %t, err %v", created, err)
	}
	if _, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: enrolledID, TokenHash: accepted.TokenHash, Now: now,
	}); err != nil {
		t.Fatal(err)
	}

	removedAt := now.Add(time.Minute)
	if _, err := store.RemoveTA(ctx, onboarding.RemoveTAInput{
		ClassID: classID, UserID: issuerID, ActorID: adminID, Now: removedAt,
	}); err != nil {
		t.Fatal(err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM onboarding_tokens WHERE id = $1 AND revoked_at = $2`, first.ID, removedAt); got != 1 {
		t.Fatal("removing the issuer did not revoke the pending invitation")
	}
	if _, _, err := store.CreateInvitation(ctx, newInvitation(issuerID, studentEmail, removedAt)); !errors.Is(err, onboarding.ErrNotAuthorized) {
		t.Fatalf("removed issuer created an invitation: %v", err)
	}

	replacement := newInvitation(replacementID, studentEmail, removedAt)
	second, created, err := store.CreateInvitation(ctx, replacement)
	if err != nil || !created || second.ID == first.ID {
		t.Fatalf("replacement invitation = %+v, created %t, err %v", second, created, err)
	}
	if _, err := store.AssignTA(ctx, onboarding.AssignTAInput{
		ClassID: classID, ActorID: adminID, Email: issuerEmail, Now: removedAt,
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: studentID, TokenHash: pending.TokenHash, Now: removedAt,
	}); !errors.Is(err, onboarding.ErrInvitationUnavailable) {
		t.Fatalf("old invitation became usable after reassignment: %v", err)
	}
	if _, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: studentID, TokenHash: replacement.TokenHash, Now: removedAt,
	}); err != nil {
		t.Fatalf("accept replacement: %v", err)
	}
	// Simulate a token left behind by an older version of RemoveTA.
	if _, err := store.pool.Exec(ctx, `UPDATE onboarding_tokens SET revoked_at = NULL WHERE id = $1`, first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: studentID, TokenHash: pending.TokenHash, Now: removedAt,
	}); !errors.Is(err, onboarding.ErrInvitationUnavailable) {
		t.Fatalf("legacy invitation became usable after reassignment: %v", err)
	}
	if _, created, err := store.CreateInvitation(ctx, newInvitation(replacementID, studentEmail, removedAt)); err != nil || !created {
		t.Fatalf("legacy invitation blocked a fresh invitation: created %t, err %v", created, err)
	}
	if again, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: enrolledID, TokenHash: accepted.TokenHash, Now: removedAt,
	}); err != nil || !again.AlreadyEnrolled {
		t.Fatalf("accepted membership changed: %+v, err %v", again, err)
	}
}

func TestInvitationRejectsWrongEmailAndCapacity(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	classID, taID, invitedID, otherID := newUUID(t), newUUID(t), newUUID(t), newUUID(t)
	seedClass(t, store, classID, "Synthetic Full Class")
	seedOnboardingUser(t, store, taID, "ta-"+taID+"@example.test", "ta", false)
	seedMembership(t, store, taID, classID)
	invitedEmail := "invited-" + newUUID(t) + "@example.test"
	seedOnboardingUser(t, store, invitedID, invitedEmail, "student", true)
	seedOnboardingUser(t, store, otherID, "other-"+newUUID(t)+"@example.test", "student", true)
	token, _ := onboarding.NewToken()
	if _, _, err := store.CreateInvitation(ctx, onboarding.CreateInvitationInput{
		ClassID: classID, ActorID: taID, Email: invitedEmail, TokenHash: token.Hash,
		ExpiresAt: now.Add(time.Hour), Now: now, Message: onboardingInvitation(invitedEmail),
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: otherID, TokenHash: token.Hash, Now: now,
	}); !errors.Is(err, onboarding.ErrInvitationUnavailable) {
		t.Fatalf("wrong email = %v", err)
	}
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := tx.Exec(ctx, `
			INSERT INTO users (email, display_name, role, password_hash)
			SELECT 'filler-' || g || '-' || $1 || '@example.test', 'Filler', 'student', 'not-a-credential'
			FROM generate_series(1, 100) AS g`, classID); err != nil {
			return err
		}
		return tx.Exec(ctx, `
			INSERT INTO memberships (user_id, class_id)
			SELECT id, $1::uuid FROM users WHERE email LIKE 'filler-%'`, classID)
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.AcceptInvitation(ctx, onboarding.AcceptInvitationInput{
		UserID: invitedID, TokenHash: token.Hash, Now: now,
	}); !errors.Is(err, onboarding.ErrClassCapacityReached) {
		t.Fatalf("capacity = %v", err)
	}
}

func TestAdminAssignmentEligibilityAndRemoval(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	store, _ := openDisposable(t, ctx)
	if err := store.Initialize(ctx); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	classID, adminID := newUUID(t), newUUID(t)
	pristineID, historyID, unverifiedID := newUUID(t), newUUID(t), newUUID(t)
	seedClass(t, store, classID, "Synthetic Admin Class")
	seedOnboardingUser(t, store, adminID, "admin-"+adminID+"@example.test", "admin", false)
	pristineEmail := "pristine-" + newUUID(t) + "@example.test"
	seedOnboardingUser(t, store, pristineID, pristineEmail, "student", true)
	historyEmail := "history-" + newUUID(t) + "@example.test"
	seedOnboardingUser(t, store, historyID, historyEmail, "student", true)
	seedMembership(t, store, historyID, classID)
	unverifiedEmail := "unverified-" + newUUID(t) + "@example.test"
	seedOnboardingUser(t, store, unverifiedID, unverifiedEmail, "student", false)
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return tx.Exec(ctx, `
			INSERT INTO sessions (user_id, token_hash, csrf_token_hash, expires_at)
			VALUES ($1::uuid, $2, $3, $4)`,
			pristineID, []byte("synthetic-promotion-session"), []byte("synthetic-promotion-csrf"), now.Add(time.Hour))
	}); err != nil {
		t.Fatal(err)
	}

	assigned, err := store.AssignTA(ctx, onboarding.AssignTAInput{
		ClassID: classID, Email: pristineEmail, ActorID: adminID, Now: now,
	})
	if err != nil || !assigned.Created {
		t.Fatalf("assign = %+v %v", assigned, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM sessions WHERE token_hash = $1 AND revoked_at IS NOT NULL`, []byte("synthetic-promotion-session")); got != 1 {
		t.Fatal("promotion must revoke the target's existing sessions")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM users WHERE id = $1 AND role = 'ta'`, pristineID); got != 1 {
		t.Fatal("role was not promoted")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM ta_assignment_audit WHERE target_user_id = $1 AND action = 'assign'`, pristineID); got != 1 {
		t.Fatalf("assign audits = %d", got)
	}
	repeat, err := store.AssignTA(ctx, onboarding.AssignTAInput{
		ClassID: classID, Email: pristineEmail, ActorID: adminID, Now: now,
	})
	if err != nil || repeat.Created {
		t.Fatalf("repeat assign = %+v %v", repeat, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM ta_assignment_audit WHERE target_user_id = $1 AND action = 'assign'`, pristineID); got != 1 {
		t.Fatal("repeat assignment added an audit row")
	}

	for _, tc := range []struct {
		email  string
		reason string
	}{
		{historyEmail, "student-history"},
		{unverifiedEmail, "unverified"},
	} {
		_, err := store.AssignTA(ctx, onboarding.AssignTAInput{
			ClassID: classID, Email: tc.email, ActorID: adminID, Now: now,
		})
		var rejection onboarding.AssignmentRejection
		if !errors.As(err, &rejection) || rejection.SafeReason() != tc.reason {
			t.Fatalf("assign %s = %v, want %s", tc.email, err, tc.reason)
		}
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM users WHERE id = $1 AND role = 'student'`, historyID); got != 1 {
		t.Fatal("ineligible account changed role")
	}

	removed, err := store.RemoveTA(ctx, onboarding.RemoveTAInput{
		ClassID: classID, UserID: pristineID, ActorID: adminID, Now: now.Add(time.Hour),
	})
	if err != nil || removed.UserID != pristineID {
		t.Fatalf("remove = %+v %v", removed, err)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM memberships WHERE user_id = $1 AND class_id = $2 AND removed_at IS NULL`, pristineID, classID); got != 0 {
		t.Fatal("assignment not removed")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM users WHERE id = $1 AND role = 'ta'`, pristineID); got != 1 {
		t.Fatal("removal must not demote the global TA role")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM ta_assignment_audit WHERE target_user_id = $1 AND action = 'remove'`, pristineID); got != 1 {
		t.Fatalf("remove audits = %d", got)
	}
}
