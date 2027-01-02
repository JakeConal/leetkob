package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/checker/hardrule"
	"github.com/JakeConal/leetkob/backend/internal/labs"
)

func TestLabSetupPersistsExactRulesAndPrivateTests(t *testing.T) {
	h := newHarness(t)
	passwords := assessmentPasswords()
	if err := access.Provision(t.Context(), h.store, passwords); err != nil {
		t.Fatal(err)
	}
	ta := h.signIn(access.EmailTAA, passwords.TeachingAssistantA)
	student := h.signIn(access.EmailStudentA1, passwords.StudentA1)
	post := func(body string) *httptest.ResponseRecorder {
		return h.request(http.MethodPost, "/v2/classes/"+access.ClassAID+"/labs", ta.cookie, ta.csrf, webOrigin, "", []byte(body), map[string]string{"Idempotency-Key": "f2-create-retry"})
	}
	const statement = "Sắp xếp các số.\nKeep duplicates."
	data := string(labBody(t, "F2 sort", statement, "2026-11-20T04:00:00Z", "2026-11-25T15:00:00Z", "private-input", false))
	data = strings.NewReplacer(`"deduction":3`, `"deduction":1.25`, `"deduction":4`, `"deduction":2.75`).Replace(data)
	for name, bad := range map[string]string{
		"string deduction":    strings.Replace(data, `"deduction":1.25`, `"deduction":"1.25"`, 1),
		"oversized deduction": strings.Replace(data, "1.25", "4611686018427387904", 1),
		"excess precision":    strings.Replace(data, "1.25", "1.255", 1),
		"duplicate test ID":   strings.Replace(data, `"id":"02"`, `"id":"01"`, 1),
		"equal deadline":      strings.Replace(data, "2026-11-25T15:00:00Z", "2026-11-20T04:00:00Z", 1),
	} {
		t.Run(name, func(t *testing.T) {
			if bad == data {
				t.Fatal("missing fixture substitution")
			}
			assertProblem(t, post(bad), http.StatusBadRequest, "invalid-request", "Invalid request", detailInvalid)
		})
	}
	if len(h.labIDs(ta, access.ClassAID)) != 0 {
		t.Fatal("invalid lab persisted")
	}
	var id string
	for range 2 {
		rec := post(data)
		var lab labs.LabView
		if rec.Code != http.StatusCreated || json.Unmarshal(rec.Body.Bytes(), &lab) != nil ||
			lab.ID == "" || (id != "" && id != lab.ID) || lab.ClassID != access.ClassAID ||
			strings.Contains(rec.Body.String(), "private-input") || strings.Contains(rec.Body.String(), "hidden-output") {
			t.Fatalf("unexpected create/replay response %d", rec.Code)
		}
		id = lab.ID
	}
	if post(strings.Replace(data, "1.25", "1.26", 1)).Code != http.StatusConflict ||
		!slices.Equal(h.labIDs(ta, access.ClassAID), []string{id}) {
		t.Fatal("replay must leave exactly one lab")
	}
	wantRules := []labs.Constraint{{ID: "C1", Text: "Do not call `std::sort`.", Deduction: 125}, {ID: "C2", Text: "Implement merge sort.", Deduction: 275}}
	samples := []labs.Test{{ID: "01", Input: "1\n42\n", ExpectedOutput: "42\n", Sample: true}}
	for _, actor := range []signedIn{ta, student} {
		rec := h.request(http.MethodGet, "/v2/labs/"+id, actor.cookie, "", "", "", nil, nil)
		var lab labs.LabDetailView
		if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &lab) != nil ||
			lab.ID != id || lab.ClassID != access.ClassAID || lab.Statement != statement || lab.ModelNotice != labs.ModelNotice {
			t.Fatalf("unexpected lab detail for %s", actor.user.Role)
		}
		if !slices.Equal(lab.SampleTests, samples) || strings.Contains(rec.Body.String(), "private-input") ||
			strings.Contains(rec.Body.String(), "hidden-output") {
			t.Fatal("private test data leaked or sample changed")
		}
		if !slices.Equal(lab.Constraints, wantRules) {
			t.Fatalf("saved constraints = %+v", lab.Constraints)
		}
		result := hardrule.Result{Version: 1, Status: "ok"}
		if !hardrule.Decide(lab.Constraints[0].Text, "", result).HardRule ||
			hardrule.Decide(lab.Constraints[1].Text, "", result).HardRule {
			t.Fatal("expected one ban and one semantic constraint")
		}
	}
	err := h.store.WithinReadOnlyRepeatable(t.Context(), func(ctx context.Context, tx *postgres.Tx) error {
		var count, hidden int
		if err := tx.QueryRow(ctx, `SELECT count(*), count(*) FILTER (
    WHERE position = 2 AND test_id = '02' AND NOT sample AND input = $2 AND expected_output = $3
   ) FROM lab_tests WHERE lab_id = $1 AND revision = 1`, id, "private-input\n", "hidden-output\n").Scan(&count, &hidden); err != nil {
			return err
		}
		if count != 2 || hidden != 1 {
			t.Errorf("stored tests %d matching hidden %d", count, hidden)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
