package postgres

import (
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/operations"
)

func TestJudgePriorityIsBounded(t *testing.T) {
	store, ctx := openSchema(t)
	lab := insertLab(t, ctx, store)
	now := time.Now().UTC().Truncate(time.Second)
	add := func(kind string, at time.Time) string {
		sub := operationsSubmission(t, ctx, store, lab, at, nil)
		id := newUUID(t)
		opsExec(t, ctx, store, `
            INSERT INTO jobs (id,submission_id,lab_id,kind,attempt,generation,test_revision,constraint_revision,
                              source_sha256,state,created_at,available_at)
            VALUES ($1,$2,$3,$4,0,1,1,1,'synthetic-hash','pending',$5,$5)`, id, sub, lab, kind, at)
		return id
	}
	claim := func(at time.Time, want string) {
		t.Helper()
		jobs, err := store.LeaseCheckJobs(ctx, "checker", 1, at, at.Add(5*time.Minute))
		if err != nil || (want == "" && len(jobs) != 0) || (want != "" && (len(jobs) != 1 || jobs[0].JobID != want)) {
			t.Fatalf("want check %q at %s, got %+v, %v", want, at, jobs, err)
		}
	}
	waiting := now.Add(-operations.SLOThreshold / 2)
	for range 7 {
		add("judge", waiting)
	}
	claim(now, add("check", now))
	last := add("judge", now)
	claim(now, add("check", now)) // eighth judge is too recent
	opsExec(t, ctx, store, `UPDATE jobs SET created_at=$2, available_at=$2 WHERE id=$1`, last, waiting)
	fresh := add("check", now)
	claim(now, "")
	// Neither an expired lease nor a retry can be starved behind a new burst.
	expired := add("check", now)
	opsExec(t, ctx, store, `UPDATE jobs SET state='leased', attempt=1, lease_expires_at=$2 WHERE id=$1`, expired, now)
	claim(now, expired)
	retry := add("check", now)
	opsExec(t, ctx, store, `UPDATE jobs SET attempt=1 WHERE id=$1`, retry)
	claim(now, retry)
	opsExec(t, ctx, store, `UPDATE jobs SET state='done' WHERE id=$1`, last)
	claim(now, fresh)
	// A sustained backlog cannot defer a check past its own priority window.
	oldest := add("check", now)
	for range 8 {
		add("judge", now.Add(operations.SLOThreshold/2))
	}
	claim(now.Add(operations.SLOThreshold), oldest)
	younger := add("check", now.Add(operations.SLOThreshold))
	claim(now.Add(operations.SLOThreshold), "")
	// Old judges alone no longer consume priority.
	at := now.Add(2 * operations.SLOThreshold)
	claim(at.Add(-time.Second), younger)
}
