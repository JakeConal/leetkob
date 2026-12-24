package main

import (
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/access"
)

func TestRehearsalDirectory(t *testing.T) {
	plan, logins, err := directory()
	if err != nil {
		t.Fatal(err)
	}
	if len(plan.Classes) != 2 || len(plan.Accounts) != 6 || len(logins) != 6 || len(plan.Memberships) != 4 {
		t.Fatal("unexpected demo roster size")
	}
	expected := map[string]string{
		access.TAAID: access.ClassAID, access.TABID: access.ClassBID,
		access.StudentA1ID: access.ClassAID, access.StudentA2ID: access.ClassAID,
	}
	for _, m := range plan.Memberships {
		if expected[m.UserID] != m.ClassID {
			t.Fatal("unexpected membership")
		}
		delete(expected, m.UserID)
	}
	if len(expected) > 0 {
		t.Fatal("missing membership")
	}
	_, second, err := directory()
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, account := range plan.Accounts {
		login, ok := logins[account.ID]
		if !ok || login.Email != account.Email || login.Password != account.Password ||
			len(login.Password) < 32 || seen[login.Password] || second[account.ID].Password == login.Password {
			t.Fatal("invalid or reused demo login")
		}
		seen[login.Password] = true
	}
	if _, ok := logins[access.PA5ObserverID]; !ok {
		t.Fatal("missing observer")
	}
}
