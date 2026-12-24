// Command pa6-demo is built only for the disposable local rehearsal.
package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
)

func password() string {
	var data [32]byte
	rand.Read(data[:])
	return base64.RawURLEncoding.EncodeToString(data[:])
}

func directory() (access.Plan, map[string]access.PA5Login, error) {
	plan, err := access.BuildPlan(access.Passwords{
		Admin: password(), TeachingAssistantA: password(), TeachingAssistantB: password(),
		StudentA1: password(), StudentA2: password(),
	})
	if err != nil {
		return access.Plan{}, nil, err
	}
	plan.Accounts = append(plan.Accounts, access.Account{
		ID: access.PA5ObserverID, Email: "observer@assessment.leetkob.test",
		DisplayName: "PA6 Observer", Role: access.RoleStudent, Password: password(),
	})
	logins := make(map[string]access.PA5Login)
	for _, a := range plan.Accounts {
		logins[a.ID] = access.PA5Login{Email: a.Email, Password: a.Password}
	}
	return plan, logins, nil
}

func run() error {
	// The generated Compose password is URL-safe. There is no external DB flag.
	secret, err := os.ReadFile("/run/leetkob/password")
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	store, err := postgres.New(ctx, "postgres://leetkob_local:"+string(secret)+"@postgres/leetkob_local?sslmode=disable")
	if err != nil {
		return err
	}
	defer store.Close()
	plan, logins, err := directory()
	if err != nil {
		return err
	}
	file, err := os.OpenFile("/seed/.env.pa6.json", os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer file.Close()
	if err := store.ApplyPA5Directory(ctx, plan); err != nil {
		return err
	}
	return json.NewEncoder(file).Encode(logins)
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "Could not initialize the local PA6 directory. Use a fresh demo project.")
		os.Exit(1)
	}
}
