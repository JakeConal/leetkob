package db

import (
	"strings"
	"testing"
)

// Tables the later PA#3 flow needs. Initialization may leave them empty.
var requiredTables = []string{
	"schema_migrations",
	"users",
	"sessions",
	"classes",
	"memberships",
	"labs",
	"lab_revisions",
	"lab_tests",
	"lab_constraints",
	"submissions",
	"counted_selections",
	"judge_verdicts",
	"judge_result_tests",
	"jobs",
	"findings",
	"finding_evidence",
	"decisions",
	"replays",
	"lab_publications",
	"publication_roster",
	"published_grades",
	"published_deductions",
	"publication_audit",
	"budget_reservations",
	"admission_leases",
	"auth_rate_limits",
	"email_outbox",
	"email_delivery_attempts",
	"onboarding_tokens",
	"ta_assignment_audit",
	"operations_slo_latest",
	"operations_slo_alerts",
	"deduction_appeals",
	"appeal_resolutions",
	"grade_adjustments",
	"publication_events",
	"published_deduction_evidence",
	"telemetry_spans",
}

func TestInitSQLDeclaresRequiredTables(t *testing.T) {
	script := strings.ToLower(stripSQLComments(InitSQL))
	if strings.TrimSpace(script) == "" {
		t.Fatal("initialization script is empty")
	}
	for _, table := range requiredTables {
		needle := "create table if not exists " + table
		if !strings.Contains(script, needle) {
			t.Fatalf("script missing %q", needle)
		}
	}
	if !strings.Contains(script, "token_hash") {
		t.Fatal("sessions must store a token hash")
	}
	if strings.Contains(script, "create trigger") || strings.Contains(script, "execute function") || strings.Contains(script, "execute procedure") {
		t.Fatal("initialization must not install triggers")
	}
}

func TestInitSQLAddsNullableVerificationWithoutBackfill(t *testing.T) {
	script := strings.ToLower(InitSQL)
	if !strings.Contains(script, "alter table users add column if not exists email_verified_at timestamptz") {
		t.Fatal("users must gain a nullable email_verified_at column additively")
	}
	if strings.Contains(script, "update users") {
		t.Fatal("initialization must not backfill or rewrite existing accounts")
	}
	for _, table := range []string{"email_outbox", "email_delivery_attempts", "onboarding_tokens", "ta_assignment_audit"} {
		if !strings.Contains(script, "create table if not exists "+table) {
			t.Fatalf("missing onboarding table %q", table)
		}
	}
}

func TestMailPermissionsAreLeastPrivilege(t *testing.T) {
	script := strings.ToLower(MailDispatcherSQL)
	for _, allowed := range []string{"email_outbox", "email_delivery_attempts", "email_delivery_attempts_id_seq"} {
		if !strings.Contains(script, allowed) {
			t.Fatalf("mail grants missing %q", allowed)
		}
	}
	for _, forbidden := range []string{
		"public.users", "public.sessions", "public.memberships", "public.onboarding_tokens",
		"public.submissions", "public.findings", "public.decisions", "public.lab_publications",
		"public.publication_roster", "public.published_grades", "public.published_deductions",
	} {
		if strings.Contains(script, forbidden) {
			t.Fatalf("mail dispatcher must not access %q", forbidden)
		}
	}
	if strings.Contains(script, "create table") || strings.Contains(script, "alter table") {
		t.Fatal("mail grants must not change schema")
	}
}

func TestInitSQLHasNoDestructiveStatements(t *testing.T) {
	script := stripSQLComments(InitSQL)
	for _, stmt := range strings.Split(script, ";") {
		fields := strings.Fields(strings.ToLower(stmt))
		if len(fields) == 0 {
			continue
		}
		switch fields[0] {
		case "drop", "truncate", "delete":
			t.Fatalf("destructive statement %q", fields[0])
		}
		if fields[0] == "alter" {
			for _, field := range fields[1:] {
				if field == "drop" {
					t.Fatal("destructive ALTER ... DROP")
				}
			}
		}
	}
}

func stripSQLComments(script string) string {
	var b strings.Builder
	for len(script) > 0 {
		switch {
		case strings.HasPrefix(script, "--"):
			if i := strings.IndexByte(script, '\n'); i >= 0 {
				script = script[i+1:]
			} else {
				return b.String()
			}
		case strings.HasPrefix(script, "/*"):
			if i := strings.Index(script, "*/"); i >= 0 {
				script = script[i+2:]
			} else {
				return b.String()
			}
		default:
			b.WriteByte(script[0])
			script = script[1:]
		}
	}
	return b.String()
}
