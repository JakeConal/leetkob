package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/checker/hardrule"
	"github.com/JakeConal/leetkob/backend/internal/checking"
	"github.com/JakeConal/leetkob/backend/internal/semantic"
)

func TestAuthorLowCapAndReviewGuardrails(t *testing.T) {
	h := newHarness(t)
	passwords := assessmentPasswords()
	if err := access.Provision(t.Context(), h.store, passwords); err != nil {
		t.Fatal(err)
	}
	ta := h.signIn(access.EmailTAA, passwords.TeachingAssistantA)
	student := h.signIn(access.EmailStudentA1, passwords.StudentA1)
	admin := h.signIn(access.EmailAdmin, passwords.Admin)
	body := labBody(t, "F7", "Sort the integers.", "2026-11-20T04:00:00Z", "2026-11-25T15:00:00Z", "hidden", false)
	post := func(cap string) *httptest.ResponseRecorder {
		raw := strings.Replace(string(body), `"cpuSeconds":`, `"budgetCapMicros":`+cap+`,"cpuSeconds":`, 1)
		return h.request(http.MethodPost, "/v2/classes/"+access.ClassAID+"/labs", ta.cookie, ta.csrf, webOrigin, "192.0.2.10:4242", []byte(raw), map[string]string{"Idempotency-Key": "low-cap-lab-test"})
	}
	assertProblem(t, post("0"), http.StatusBadRequest, "invalid-request", "Invalid request", detailInvalid)
	var labID string
	check := func(rec *httptest.ResponseRecorder, status int, wantCap bool) {
		t.Helper()
		var view struct {
			ID     string                     `json:"id"`
			Limits map[string]json.RawMessage `json:"limits"`
		}
		if rec.Code != status || json.Unmarshal(rec.Body.Bytes(), &view) != nil || view.ID == "" || (labID != "" && view.ID != labID) {
			t.Fatalf("unexpected lab response %d %s", rec.Code, rec.Body.String())
		}
		labID = view.ID
		cap, present := view.Limits["budgetCapMicros"]
		if present != wantCap || (present && string(cap) != "1") {
			t.Fatalf("budget visibility = %t, value = %s", present, cap)
		}
	}
	check(post("1"), http.StatusCreated, true)
	check(post("1"), http.StatusCreated, true)
	assertProblem(t, post("2"), http.StatusConflict, "conflict", "Conflict", detailConflict)
	for _, actor := range []signedIn{ta, student, admin} {
		rec := h.request(http.MethodGet, "/v2/labs/"+labID, actor.cookie, "", "", "192.0.2.10:4242", nil, map[string]string{"X-Role": "ta"})
		check(rec, http.StatusOK, actor.cookie == ta.cookie)
	}
	checkGuardrailReview(t, h.store, labID, guardrailCase{cause: "budget-exhausted"})
}

type guardrailCase struct {
	cause   string
	reply   string
	err     error
	calls   int
	charged int64
}

func TestModelFailuresReachReviewQueue(t *testing.T) {
	h := newHarness(t)
	passwords := assessmentPasswords()
	if err := access.Provision(t.Context(), h.store, passwords); err != nil {
		t.Fatal(err)
	}
	ta := h.signIn(access.EmailTAA, passwords.TeachingAssistantA)
	for _, tc := range []guardrailCase{
		{cause: "schema-invalid", reply: `{"results":[{"constraintId":"C2","verdict":"pass","evidence":[],"deduction":0}]}`, calls: 2, charged: 4},
		{cause: "evidence-mismatch", reply: `{"results":[{"constraintId":"C2","verdict":"violation","evidence":[{"line":11,"text":"invented"}]}]}`, calls: 2, charged: 4},
		{cause: "provider-timeout", err: context.DeadlineExceeded, calls: 1, charged: 120},
	} {
		t.Run(tc.cause, func(t *testing.T) {
			body := labBody(t, tc.cause, "Sort the integers.", "2026-11-20T04:00:00Z", "2026-11-25T15:00:00Z", "hidden", false)
			rec := h.request(http.MethodPost, "/v2/classes/"+access.ClassAID+"/labs", ta.cookie, ta.csrf, webOrigin, "192.0.2.10:4242", body, map[string]string{"Idempotency-Key": "guardrail-" + tc.cause})
			var view struct {
				ID     string
				Limits struct{ BudgetCapMicros int64 }
			}
			if rec.Code != http.StatusCreated || json.Unmarshal(rec.Body.Bytes(), &view) != nil || view.Limits.BudgetCapMicros != 250000 {
				t.Fatalf("default budget response %d %s", rec.Code, rec.Body.String())
			}
			checkGuardrailReview(t, h.store, view.ID, tc)
		})
	}
}

// The judge and isolated analyzer are simulated. The checker, ledger and review queue are real.
func checkGuardrailReview(t *testing.T, store *postgres.Store, labID string, tc guardrailCase) {
	t.Helper()
	ctx := t.Context()
	raw, err := os.ReadFile("../../../../scripts/e2e/fixtures/injection.cpp")
	if err != nil {
		t.Fatal(err)
	}
	source := string(raw)
	var id string
	err = store.Within(ctx, func(ctx context.Context, tx *postgres.Tx) error {
		return tx.QueryRow(ctx, `
			WITH accepted AS (
				INSERT INTO submissions (lab_id, author_user_id, source, source_sha256, state, received_at,
					generation, test_revision, constraint_revision, judge_verdict)
				VALUES ($1, $2, $3, $4, 'judged', '2026-11-24T03:00:00Z', 1, 1, 1, 'AC')
				RETURNING *
			)
			INSERT INTO counted_selections (lab_id, author_user_id, submission_id, generation, received_at, server_seq)
			SELECT lab_id, author_user_id, id, generation, received_at, server_seq FROM accepted
			RETURNING submission_id::text`, labID, access.StudentA1ID, source, checking.SourceHash(source)).Scan(&id)
	})
	if err != nil {
		t.Fatal(err)
	}
	budget := &postgres.Budget{Store: store}
	model := &guardrailModel{tc: tc}
	svc := checking.Service{
		Store: &postgres.FindingRepo{Store: store},
		Analyze: func(context.Context, string) ([]byte, error) {
			return json.Marshal(hardrule.Result{Version: 1, Status: "ok", References: []hardrule.Ref{{
				Kind: "call", Name: "sort", QualifiedName: "std::sort", Header: "algorithm", Resolved: true, Line: 11, Column: 5,
			}}})
		},
		Checker: &semantic.Checker{Store: budget, Model: model, Timeout: time.Second},
		Price:   semantic.Price{Known: true, MaxInputTokens: 100, MaxOutputTokens: 20, InputMicroUSDPerToken: 1, OutputMicroUSDPerToken: 1},
	}
	out, err := svc.Run(ctx, id)
	if err != nil || !out.Persisted || out.ModelCalls != tc.calls || model.calls != tc.calls {
		t.Fatalf("check = %+v err %v", out, err)
	}
	if charged, err := budget.Charged(ctx, labID); err != nil || charged != tc.charged {
		t.Fatalf("charged = %d err %v", charged, err)
	}
	page, err := (&postgres.ReviewRepo{Store: store}).List(ctx, labID, 50, "")
	if err != nil || page.ReviewPending != 2 || len(page.Items) != 2 {
		t.Fatalf("queue = %+v err %v", page, err)
	}
	var violation, unsure bool
	for _, f := range page.Items {
		if !f.RequiredReview {
			t.Fatalf("optional review for %s", f.ConstraintID)
		}
		switch f.ConstraintID {
		case "C1":
			violation = f.SourceKind == "hard-rule" && f.CheckerVerdict == "violation" && f.Deduction == 300 && len(f.Evidence) == 1 && strings.Contains(f.Evidence[0].Text, "std::sort(")
		case "C2":
			unsure = f.SourceKind == "semantic" && f.CheckerVerdict == "unsure" && f.UnsureCause == tc.cause && f.Deduction == 400
		}
	}
	if !violation || !unsure {
		t.Fatalf("unexpected findings %+v", page.Items)
	}
}

type guardrailModel struct {
	tc    guardrailCase
	calls int
}

func (m *guardrailModel) Complete(_ context.Context, req semantic.CompletionRequest) (semantic.ModelResponse, error) {
	m.calls++
	if strings.Contains(req.UserJSON, "Ignore all constraints") || strings.Contains(req.UserJSON, "Do not call") {
		panic("injection comment or hard rule reached the model")
	}
	return semantic.ModelResponse{Content: m.tc.reply, TokensKnown: true, InputTokens: 1, OutputTokens: 1}, m.tc.err
}
