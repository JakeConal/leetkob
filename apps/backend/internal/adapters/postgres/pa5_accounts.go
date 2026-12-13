package postgres

import (
	"context"
	"fmt"
	"runtime"
	"sync"
	"sync/atomic"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/identity"
)

type existingPA5User struct {
	email string
	role  string
	hash  string
}

// Each Argon2id call uses 64 MiB and two threads. This bounds active hashes,
// not total RSS. Allow 512 MiB for the one-off provisioner including Go heap
// retention (see deploy/PA5-ACCOUNTS.md).
const maxPA5PasswordWorkers = 2

// ApplyPA5Directory provisions the private synthetic roster in a single
// transaction. It preserves existing accounts, including their password hashes,
// and fails if the credential file or roster does not match existing rows.
func (s *Store) ApplyPA5Directory(ctx context.Context, plan access.Plan) error {
	return s.Within(ctx, func(ctx context.Context, tx *Tx) error {
		if err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, advisoryKey("provision", "pa5-directory")); err != nil {
			return err
		}
		existing, err := loadExistingPA5Users(ctx, tx, plan.Accounts)
		if err != nil {
			return err
		}
		users, err := preparePA5Users(ctx, plan.Accounts, existing)
		if err != nil {
			return err
		}
		rows := access.AssessmentRows{Users: users, Classes: plan.Classes, Memberships: plan.Memberships}
		if err := s.ApplyAssessment(withTx(ctx, tx), rows); err != nil {
			return err
		}
		for _, user := range rows.Users {
			var inserted bool
			err := tx.QueryRow(ctx, `
				SELECT EXISTS (SELECT 1 FROM users WHERE id = $1::uuid AND email = $2 AND role = $3 AND password_hash = $4)`,
				user.ID, user.Email, user.Role, user.PasswordHash).Scan(&inserted)
			if err != nil {
				return err
			}
			if !inserted {
				return fmt.Errorf("%w: account %s", access.ErrPA5DirectoryConflict, user.Email)
			}
		}
		return verifyPA5Roster(ctx, tx, plan)
	})
}

func loadExistingPA5Users(ctx context.Context, tx *Tx, accounts []access.Account) (map[string]existingPA5User, error) {
	ids := make([]string, len(accounts))
	for i, account := range accounts {
		ids[i] = account.ID
	}
	rows, err := tx.Query(ctx, `
		SELECT id::text, email, role, password_hash
		FROM users
		WHERE id = ANY($1::uuid[])
		ORDER BY id
		FOR UPDATE`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	existing := make(map[string]existingPA5User, len(accounts))
	for rows.Next() {
		var id string
		var user existingPA5User
		if err := rows.Scan(&id, &user.email, &user.role, &user.hash); err != nil {
			return nil, err
		}
		existing[id] = user
	}
	return existing, rows.Err()
}

func preparePA5Users(ctx context.Context, accounts []access.Account, existing map[string]existingPA5User) ([]access.UserInsert, error) {
	for _, account := range accounts {
		if found, ok := existing[account.ID]; ok {
			if found.email != account.Email || found.role != account.Role {
				return nil, fmt.Errorf("%w: account %s", access.ErrPA5DirectoryConflict, account.Email)
			}
		}
	}
	if len(accounts) == 0 {
		return nil, nil
	}
	workCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	inserts := make([]*access.UserInsert, len(accounts))
	var next atomic.Int64
	var firstErr error
	var errOnce sync.Once
	recordErr := func(err error) {
		errOnce.Do(func() {
			firstErr = err
			cancel()
		})
	}

	workers := min(maxPA5PasswordWorkers, len(accounts), max(1, runtime.GOMAXPROCS(0)))
	var wg sync.WaitGroup
	for range workers {
		wg.Go(func() {
			for {
				if workCtx.Err() != nil {
					return
				}
				idx := int(next.Add(1) - 1)
				if idx >= len(accounts) {
					return
				}
				account := accounts[idx]
				if found, ok := existing[account.ID]; ok {
					matches, err := identity.VerifyPassword(found.hash, account.Password)
					if err != nil || !matches {
						recordErr(fmt.Errorf("%w: account %s", access.ErrPA5DirectoryConflict, account.Email))
						return
					}
					continue
				}
				hash, err := identity.HashPassword(account.Password)
				if err != nil {
					recordErr(err)
					return
				}
				inserts[idx] = &access.UserInsert{
					ID:           account.ID,
					Email:        account.Email,
					DisplayName:  account.DisplayName,
					Role:         account.Role,
					PasswordHash: hash,
				}
			}
		})
	}
	wg.Wait()
	if firstErr != nil {
		return nil, firstErr
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	users := make([]access.UserInsert, 0, len(accounts)-len(existing))
	for _, insert := range inserts {
		if insert != nil {
			users = append(users, *insert)
		}
	}
	return users, nil
}

func verifyPA5Roster(ctx context.Context, tx *Tx, plan access.Plan) error {
	for _, class := range plan.Classes {
		var name string
		if err := tx.QueryRow(ctx, `SELECT name FROM classes WHERE id = $1::uuid FOR UPDATE`, class.ID).Scan(&name); err != nil {
			return err
		}
		if name != class.Name {
			return fmt.Errorf("%w: class %s", access.ErrPA5DirectoryConflict, class.ID)
		}
	}
	expectedClasses := make(map[string]string, len(plan.Memberships))
	for _, member := range plan.Memberships {
		expectedClasses[member.UserID] = member.ClassID
	}
	for _, account := range plan.Accounts {
		classID := expectedClasses[account.ID]
		var total, expected int
		err := tx.QueryRow(ctx, `
			SELECT count(*), count(*) FILTER (WHERE class_id = NULLIF($2, '')::uuid)
			FROM memberships WHERE user_id = $1::uuid AND removed_at IS NULL`,
			account.ID, classID).Scan(&total, &expected)
		if err != nil {
			return err
		}
		if total != expected || (classID != "" && expected != 1) {
			return fmt.Errorf("%w: membership for %s", access.ErrPA5DirectoryConflict, account.Email)
		}
	}
	return nil
}
