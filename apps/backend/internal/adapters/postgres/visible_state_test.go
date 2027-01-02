package postgres

import "testing"

func TestVisibleStateMapsInfrastructureErrorWithoutChangingDBState(t *testing.T) {
	ac := "AC"
	infra := "sandbox exited before running"
	empty := ""

	for _, tc := range []struct {
		name      string
		dbState   string
		verdict   *string
		infra     *string
		wantState string
		wantJudge bool
	}{
		{"queued", "queued", nil, nil, "queued", false},
		{"judging", "judging", nil, nil, "judging", false},
		{"judged with verdict", "judged", &ac, nil, "judged", true},
		{"judged with empty infra", "judged", &ac, &empty, "judged", true},
		{"judged without verdict", "judged", nil, nil, "judging", false},
		{"judging with infra error", "judging", nil, &infra, "infrastructure-failed", false},
		{"judged with infra error", "judged", &ac, &infra, "infrastructure-failed", false},
		{"queued with infra error", "queued", nil, &infra, "infrastructure-failed", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			gotState, gotJudge := visibleState(tc.dbState, tc.verdict, tc.infra)
			if gotState != tc.wantState || gotJudge != tc.wantJudge {
				t.Fatalf("visibleState(%q) = (%q, %v), want (%q, %v)", tc.dbState, gotState, gotJudge, tc.wantState, tc.wantJudge)
			}
		})
	}
}
