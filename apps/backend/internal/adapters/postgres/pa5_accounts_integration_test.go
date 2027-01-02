package postgres

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
)

func TestPA5DirectoryPreservesPasswordsAndRemovedMemberships(t *testing.T) {
	store, ctx := openSchema(t)
	credentials := access.GeneratePA5Access()
	plan, err := access.BuildPA5Plan(credentials)
	if err != nil {
		t.Fatal(err)
	}
	unrelatedID := newUUID(t)
	if err := store.Within(ctx, func(ctx context.Context, tx *Tx) error {
		return insertDisposableUser(ctx, tx, unrelatedID, "unrelated-pa5@example.test")
	}); err != nil {
		t.Fatal(err)
	}
	if err := store.ApplyPA5Directory(ctx, plan); err != nil {
		t.Fatal(err)
	}
	first, found, err := store.UserByEmail(ctx, credentials.Load.TA.Email)
	if err != nil || !found {
		t.Fatal("first load TA missing")
	}
	if err := store.ApplyPA5Directory(ctx, plan); err != nil {
		t.Fatal(err)
	}
	second, found, err := store.UserByEmail(ctx, credentials.Load.TA.Email)
	if err != nil || !found || first.PasswordHash != second.PasswordHash {
		t.Fatal("repeat provisioning changed the TA credentials")
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM users`); got != 86 {
		t.Fatalf("users = %d, want 86 including the unrelated user", got)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM memberships`); got != 84 {
		t.Fatalf("memberships = %d, want 84", got)
	}
	if got := countRows(t, ctx, store, `SELECT count(*) FROM labs`); got != 0 {
		t.Fatalf("labs = %d, want 0", got)
	}
	observer, found, err := store.UserByEmail(ctx, credentials.Load.Observer.Email)
	if err != nil || !found || observer.ID != access.PA5ObserverID || observer.Role != access.RoleStudent {
		t.Fatal("observer must be an ordinary student-role account")
	}
	classes, err := store.Memberships(ctx, observer.ID)
	if err != nil || len(classes) != 0 {
		t.Fatal("observer must have no memberships")
	}
	if err := store.RemoveMembership(ctx, first.ID, access.PA5LoadClassID, time.Now()); err != nil {
		t.Fatal(err)
	}
	if err := store.ApplyPA5Directory(ctx, plan); !errors.Is(err, access.ErrPA5DirectoryConflict) {
		t.Fatalf("provision with removed membership = %v, want directory conflict", err)
	}
	classes, err = store.Memberships(ctx, first.ID)
	if err != nil || len(classes) != 0 {
		t.Fatal("removed membership was reactivated")
	}
	otherCredentials, err := access.BuildPA5Plan(access.GeneratePA5Access())
	if err != nil {
		t.Fatal(err)
	}
	if err := store.ApplyPA5Directory(ctx, otherCredentials); !errors.Is(err, access.ErrPA5DirectoryConflict) {
		t.Fatalf("provision with different credentials = %v, want directory conflict", err)
	}
}
