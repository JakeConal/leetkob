package postgres

import (
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/publication"
)

func TestPublishFailureLeavesNoSnapshot(t *testing.T) {
	store, ctx := openSchema(t)
	fx := preparePublishableLab(t, ctx, store)
	after := labDeadline(t, ctx, store, fx.labID).Add(time.Hour)
	repo := &PublicationRepo{Store: store}
	unknownActor := newUUID(t)
	if _, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: unknownActor, Now: after, IdempotencyKey: "publish-failure-0001", Fingerprint: "failure",
	}); err == nil {
		t.Fatal("publish with an unknown actor was accepted")
	}
	for _, table := range []string{"lab_publications", "publication_roster", "published_grades", "published_deductions", "publication_audit"} {
		if got := countRows(t, ctx, store, "SELECT count(*) FROM "+table+" WHERE lab_id = $1::uuid", fx.labID); got != 0 {
			t.Fatalf("%s rows after failed publish = %d, want 0", table, got)
		}
	}
	if _, err := repo.Publish(ctx, publication.PublishInput{
		LabID: fx.labID, ActorID: fx.ta, Now: after, IdempotencyKey: "publish-failure-0002", Fingerprint: "success",
	}); err != nil {
		t.Fatalf("retry after rollback: %v", err)
	}
}
