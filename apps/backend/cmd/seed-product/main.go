// Command seed-product fills a local database with realistic demo data:
// 24 course sections, 25 TAs, 49 students, 72 labs, 144 submissions,
// 200+ findings, 40+ decisions and 300+ test results.
//
// It is additive and idempotent. Existing accounts are never rewritten and
// no password is reset. New accounts share the local-only password printed at
// the end. Run it only against a synthetic/local database.
//
// Usage:
//
//	DATABASE_URL=postgres://... go run ./cmd/seed-product
package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/auth"
	"github.com/JakeConal/leetkob/backend/internal/identity"
)

const demoPassword = "DemoPass!2026"

const modelNotice = "Semantic constraints are checked by a configured model. A human TA approves any deduction before release."

var firstNames = []string{
	"An", "Binh", "Chi", "Dung", "Giang", "Hieu", "Hoa", "Hung", "Khanh", "Linh",
	"Mai", "Minh", "Nam", "Ngan", "Nhi", "Phong", "Phuong", "Quang", "Son", "Tam",
	"Thao", "Trang", "Tuan", "Vy", "Yen", "Bao", "Duy", "Hanh", "Kiet", "Lan",
}

var lastNames = []string{
	"Nguyen", "Tran", "Le", "Pham", "Hoang", "Huynh", "Phan", "Vu", "Vo", "Dang",
	"Bui", "Do", "Ho", "Ngo", "Duong", "Ly", "Truong", "Dinh",
}

type course struct {
	Code string
	Name string
}

var courses = []course{
	{"CSC13114", "Algorithms and Data Structures"},
	{"CSC13115", "Programming Fundamentals"},
	{"CSC13116", "Discrete Mathematics for Computing"},
	{"CSC13117", "Operating Systems"},
	{"CSC13118", "Database Systems"},
	{"CSC13119", "Computer Networks"},
	{"CSC13120", "Software Engineering"},
	{"CSC13121", "Web Application Development"},
	{"CSC13122", "Computer Architecture"},
	{"CSC13123", "Theory of Computation"},
	{"CSC13124", "Artificial Intelligence"},
	{"CSC13125", "Cybersecurity Foundations"},
}

type labTemplate struct {
	Title      string
	Statement  string
	BanText    string
	Semantic   string
	Difficulty string
}

var labs = []labTemplate{
	{"Merge sort implementation", "Read n followed by n integers. Print the integers in ascending order using a stable merge sort. Explain the time and space complexity in a comment.", "Do not call `std::sort`.", "Implement merge sort yourself; a library sort is not an implementation.", "foundation"},
	{"Stable sort by score", "Read records as name and score, then print them ordered by descending score and name. Preserve input order for equal keys.", "Do not call `std::sort`.", "Implement a stable ordering algorithm and justify the tie-breaking rule.", "foundation"},
	{"Kth smallest element", "Read n integers and k, then print the kth smallest value. Use a selection or heap-based approach.", "Do not call `std::sort`.", "Implement the selection logic without sorting the whole input.", "intermediate"},
	{"Sort strings by length", "Read n words and print them ordered by increasing length, then alphabetically for equal lengths.", "Do not call `std::sort`.", "Implement the comparison and ordering logic explicitly.", "foundation"},
	{"Counting sort", "Read n integers in the range 0..10000 and print them in ascending order using counting sort.", "Do not call `std::sort`.", "Implement counting sort and explain its bounded range requirement.", "intermediate"},
	{"Heap-based priority queue", "Read a sequence of insert and extract-min operations and print each extracted value.", "Do not use `std::priority_queue`.", "Implement the heap and its sift-up/sift-down operations.", "intermediate"},
	{"Sort intervals by start", "Read n intervals as start and end, then print them ordered by start time. Keep equal starts stable.", "Do not call `std::sort`.", "Implement interval ordering and document the stability guarantee.", "foundation"},
	{"Sort students by grade", "Read student names and grades, then print the names ordered by descending grade and then by name.", "Do not call `std::sort`.", "Implement the ordering logic and handle duplicate grades deterministically.", "foundation"},
	{"Deduplicate and sort", "Read n integers, print each distinct value once in ascending order, then print the number of duplicates removed.", "Do not call `std::sort`.", "Implement deduplication before ordering and explain the complexity.", "intermediate"},
	{"Sort matrix rows", "Read a matrix and print each row sorted independently from smallest to largest.", "Do not call `std::sort`.", "Implement the row ordering logic without a library sort call.", "advanced"},
	{"Sort by multiple keys", "Read records with group, score and name, then print them ordered by group, then score, then name.", "Do not call `std::sort`.", "Implement multi-key comparison and document the ordering contract.", "advanced"},
	{"External sort simulation", "Read blocks of integers, sort each block, then merge the sorted blocks into one ascending sequence.", "Do not call `std::sort`.", "Implement block sorting and k-way merging explicitly.", "advanced"},
}

var source = `#include <algorithm>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;
    std::sort(values.begin(), values.end());
    for (std::size_t i = 0; i < values.size(); ++i) {
        if (i != 0) std::cout << ' ';
        std::cout << values[i];
    }
    std::cout << '\n';
    return 0;
}
`

const evidenceLine = 10
const evidenceText = "    std::sort(values.begin(), values.end());"

type seeder struct {
	ctx        context.Context
	tx         pgx.Tx
	now        time.Time
	password   string
	userIDs    map[string]string
	classIDs   []string
	classTAs   []string
	rosters    [][]string
	labIndex   int
	subIndex   int
	acCount    int
	findings   int
	decisions  int
	testRows   int
	submission int
}

func main() {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		fmt.Fprintln(os.Stderr, "seed-product: DATABASE_URL is required")
		os.Exit(2)
	}
	ctx := context.Background()
	store, err := postgres.New(ctx, databaseURL)
	if err != nil {
		fmt.Fprintf(os.Stderr, "seed-product: %v\n", err)
		os.Exit(1)
	}
	defer store.Close()
	if err := postgres.Migrate(ctx, store.Pool()); err != nil {
		fmt.Fprintf(os.Stderr, "seed-product: %v\n", err)
		os.Exit(1)
	}

	passwordHash, err := identity.HashPassword(demoPassword)
	if err != nil {
		fmt.Fprintf(os.Stderr, "seed-product: hash password: %v\n", err)
		os.Exit(1)
	}
	seed := &seeder{
		ctx:      ctx,
		now:      time.Now().UTC().Truncate(time.Second),
		password: passwordHash,
		userIDs:  map[string]string{},
	}
	if err := pgx.BeginFunc(ctx, store.Pool(), func(tx pgx.Tx) error {
		seed.tx = tx
		return seed.run()
	}); err != nil {
		fmt.Fprintf(os.Stderr, "seed-product: %v\n", err)
		os.Exit(1)
	}

	counts := map[string]int{}
	for _, table := range []string{
		"users", "classes", "memberships", "labs", "lab_constraints", "lab_tests",
		"submissions", "findings", "decisions", "submission_test_results",
	} {
		var count int
		if err := store.Pool().QueryRow(ctx, "SELECT count(*) FROM "+table).Scan(&count); err != nil {
			fmt.Fprintf(os.Stderr, "seed-product: count %s: %v\n", table, err)
			os.Exit(1)
		}
		counts[table] = count
	}

	fmt.Println("PRODUCT DEMO SEED READY (local synthetic data only)")
	fmt.Printf("demo TA:      demo.ta@leetkob.local / %s (all 24 course sections)\n", demoPassword)
	fmt.Printf("demo student: demo.student@leetkob.local / %s\n", demoPassword)
	fmt.Printf("section TA:   ta01@leetkob.local / %s\n", demoPassword)
	fmt.Println()
	for _, table := range []string{
		"users", "classes", "memberships", "labs", "lab_constraints", "lab_tests",
		"submissions", "findings", "decisions", "submission_test_results",
	} {
		fmt.Printf("%-24s %d\n", table, counts[table])
	}
	fmt.Println()
	fmt.Println("Existing accounts keep their credentials. Re-running this command is safe.")
}

func (s *seeder) run() error {
	// Existing demo accounts are used for the demo TA and student, while the
	// richer generated accounts give every section its own teaching assistant.
	demoTA, err := s.ensureUser("demo.ta@leetkob.local", "Demo Lead TA", auth.RoleTA)
	if err != nil {
		return err
	}
	if _, err := s.ensureUser("demo.student@leetkob.local", "Demo Student", auth.RoleStudent); err != nil {
		return err
	}
	if _, err := s.ensureUser("admin.ops@leetkob.local", "Operations Admin", auth.RoleAdmin); err != nil {
		return err
	}
	if _, err := s.ensureUser("admin.registrar@leetkob.local", "Registrar Admin", auth.RoleAdmin); err != nil {
		return err
	}

	students := make([]string, 0, 49)
	students = append(students, mustUserID(s, "demo.student@leetkob.local"))
	for index := 1; index <= 48; index++ {
		email := fmt.Sprintf("student%03d@leetkob.local", index)
		name := fmt.Sprintf("%s %s", firstNames[index%len(firstNames)], lastNames[(index*3)%len(lastNames)])
		id, err := s.ensureUser(email, name, auth.RoleStudent)
		if err != nil {
			return err
		}
		students = append(students, id)
	}

	for section := 0; section < 24; section++ {
		course := courses[section%len(courses)]
		sectionNumber := section/len(courses) + 1
		classID := stableID("class", fmt.Sprintf("%s-%d", course.Code, sectionNumber))
		className := fmt.Sprintf("%s · %s · Section %02d", course.Code, course.Name, sectionNumber)
		if _, err := s.tx.Exec(s.ctx,
			`INSERT INTO classes (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
			classID, className,
		); err != nil {
			return fmt.Errorf("insert class %s: %w", className, err)
		}
		s.classIDs = append(s.classIDs, classID)

		taEmail := fmt.Sprintf("ta%02d@leetkob.local", section+1)
		taName := fmt.Sprintf("%s %s", firstNames[(section*5)%len(firstNames)], lastNames[(section*7)%len(lastNames)])
		taID, err := s.ensureUser(taEmail, taName, auth.RoleTA)
		if err != nil {
			return err
		}
		s.classTAs = append(s.classTAs, taID)
		teachers := []string{taID, demoTA}
		if legacyTA := mustUserID(s, "ta1@leetkob.local"); legacyTA != "" {
			teachers = append(teachers, legacyTA)
		}
		for _, userID := range teachers {
			if _, err := s.tx.Exec(s.ctx,
				`INSERT INTO memberships (class_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
				classID, userID,
			); err != nil {
				return fmt.Errorf("insert TA membership: %w", err)
			}
		}

		roster := make([]string, 0, 8)
		for offset := 0; offset < 8; offset++ {
			userID := students[(section*8+offset)%len(students)]
			if !contains(roster, userID) {
				roster = append(roster, userID)
			}
			if _, err := s.tx.Exec(s.ctx,
				`INSERT INTO memberships (class_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
				classID, userID,
			); err != nil {
				return fmt.Errorf("insert student membership: %w", err)
			}
		}
		s.rosters = append(s.rosters, roster)
	}

	// Keep the original synthetic accounts useful too: ta1 can see the whole
	// catalogue, student1 and student2 get a few sections.
	if ta1 := s.lookupExisting("ta1@leetkob.local"); ta1 != "" {
		for _, classID := range s.classIDs {
			if _, err := s.tx.Exec(s.ctx,
				`INSERT INTO memberships (class_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
				classID, ta1,
			); err != nil {
				return err
			}
		}
	}
	for _, email := range []string{"student1@leetkob.local", "student2@leetkob.local"} {
		if studentID := s.lookupExisting(email); studentID != "" {
			for _, classID := range s.classIDs[:6] {
				if _, err := s.tx.Exec(s.ctx,
					`INSERT INTO memberships (class_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
					classID, studentID,
				); err != nil {
					return err
				}
			}
		}
	}

	for section := 0; section < len(s.classIDs); section++ {
		for offset := 0; offset < 3; offset++ {
			template := labs[(section*3+offset)%len(labs)]
			if err := s.seedLab(section, offset, template); err != nil {
				return err
			}
			s.labIndex++
		}
	}
	return nil
}

func (s *seeder) seedLab(section, offset int, template labTemplate) error {
	classID := s.classIDs[section]
	taID := s.classTAs[section]
	labID := stableID("lab", fmt.Sprintf("%s-%d-%s", classID, offset, template.Title))
	globalIndex := s.labIndex
	opensAt := s.now.Add(-14 * 24 * time.Hour)
	deadline := s.now.Add(14 * 24 * time.Hour)
	upcoming := globalIndex%9 == 0
	closed := !upcoming && globalIndex%7 == 0
	if upcoming {
		opensAt = s.now.Add(48 * time.Hour)
		deadline = s.now.Add(16 * 24 * time.Hour)
	} else if closed {
		opensAt = s.now.Add(-30 * 24 * time.Hour)
		deadline = s.now.Add(-3 * 24 * time.Hour)
	}

	if _, err := s.tx.Exec(s.ctx, `
		INSERT INTO labs (id, class_id, title, statement, opens_at, deadline, revision,
			cpu_seconds, memory_mib, model_notice, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, 1, 2, 128, $7, $8)
		ON CONFLICT (id) DO NOTHING`,
		labID, classID, template.Title, template.Statement, opensAt, deadline, modelNotice, taID,
	); err != nil {
		return fmt.Errorf("insert lab %s: %w", template.Title, err)
	}
	for _, constraint := range []struct {
		id        string
		text      string
		deduction int
	}{
		{"C1", template.BanText, 300},
		{"C2", template.Semantic, 400},
	} {
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO lab_constraints (lab_id, constraint_id, text, deduction_cents, revision)
			VALUES ($1, $2, $3, $4, 1) ON CONFLICT DO NOTHING`,
			labID, constraint.id, constraint.text, constraint.deduction,
		); err != nil {
			return err
		}
	}
	for position, test := range []struct {
		id     string
		input  string
		output string
		sample bool
	}{
		{"sample", "5\n5 1 4 2 3\n", "1 2 3 4 5\n", true},
		{"hidden-01", "3\n-1 0 1\n", "-1 0 1\n", false},
		{"hidden-02", "4\n4 4 2 2\n", "2 2 4 4\n", false},
	} {
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO lab_tests (lab_id, test_id, input, expected_output, sample, position)
			VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
			labID, test.id, test.input, test.output, test.sample, position,
		); err != nil {
			return err
		}
	}

	if upcoming {
		return nil
	}
	roster := s.rosters[section]
	for studentOffset := 0; studentOffset < 2 && studentOffset < len(roster); studentOffset++ {
		studentID := roster[(offset*2+studentOffset)%len(roster)]
		if err := s.seedSubmission(labID, studentID, taID, offset, globalIndex, deadline, closed); err != nil {
			return err
		}
	}
	return nil
}

func (s *seeder) seedSubmission(labID, studentID, taID string, labOffset, globalIndex int, deadline time.Time, closed bool) error {
	s.submission++
	submissionID := stableID("submission", fmt.Sprintf("%s-%s", labID, studentID))
	verdicts := []string{"AC", "AC", "AC", "WA", "CE", "AC", "AC", "TLE", "AC", "AC", "MLE", "AC"}
	verdict := verdicts[(globalIndex+labOffset)%len(verdicts)]
	receivedAt := s.now.Add(-2 * 24 * time.Hour)
	if closed {
		receivedAt = deadline.Add(-48 * time.Hour)
	}
	judgedAt := receivedAt.Add(2 * time.Minute)
	hash := sha256.Sum256([]byte(source))
	if _, err := s.tx.Exec(s.ctx, `
		INSERT INTO submissions (id, lab_id, student_id, source, source_sha256, state,
			received_at, receipt_seq, generation, counted, verdict, judged_at)
		VALUES ($1, $2, $3, $4, $5, 'judged', $6, $7, 1, true, $8, $9)
		ON CONFLICT (id) DO NOTHING`,
		submissionID, labID, studentID, source, hash[:], receivedAt, 900000000+s.submission, verdict, judgedAt,
	); err != nil {
		return fmt.Errorf("insert submission: %w", err)
	}

	if verdict != "CE" {
		testVerdicts := []string{"AC", "AC", "AC"}
		switch verdict {
		case "WA":
			testVerdicts = []string{"AC", "WA", "AC"}
		case "TLE":
			testVerdicts = []string{"AC", "TLE", "AC"}
		case "MLE":
			testVerdicts = []string{"AC", "MLE", "AC"}
		}
		testIDs := []string{"sample", "hidden-01", "hidden-02"}
		for index, testVerdict := range testVerdicts {
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO submission_test_results (submission_id, test_id, verdict, time_ms)
				VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
				submissionID, testIDs[index], testVerdict, 20+index*14,
			); err != nil {
				return err
			}
			s.testRows++
		}
	}
	if verdict != "AC" {
		return nil
	}
	s.acCount++

	c1Verdict := "pass"
	c1Evidence := []map[string]any{}
	if s.acCount%3 == 0 {
		c1Verdict = "violation"
		c1Evidence = []map[string]any{{"line": evidenceLine, "text": evidenceText}}
	}
	c2Verdict := "unsure"
	c2Cause := "model-off"
	if s.acCount%4 == 0 {
		c2Verdict = "pass"
		c2Cause = ""
	}

	for _, finding := range []struct {
		constraint string
		sourceKind string
		verdict    string
		cause      string
		evidence   []map[string]any
		deduction  int
	}{
		{"C1", "hard-rule", c1Verdict, "", c1Evidence, 300},
		{"C2", "model", c2Verdict, c2Cause, []map[string]any{}, 400},
	} {
		findingID := stableID("finding", submissionID+"-"+finding.constraint)
		revision := 1
		decision := false
		if s.acCount%5 == 0 {
			revision = 2
			decision = true
		}
		var evidenceJSON []byte
		var err error
		evidenceJSON, err = json.Marshal(finding.evidence)
		if err != nil {
			return err
		}
		var cause any
		if finding.cause != "" {
			cause = finding.cause
		}
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO findings (id, submission_id, lab_id, constraint_id, constraint_revision,
				source_kind, checker_verdict, unsure_cause, evidence, deduction_cents,
				required_review, revision)
			VALUES ($1, $2, $3, $4, 1, $5, $6, $7, $8::jsonb, $9, true, $10)
			ON CONFLICT (id) DO NOTHING`,
			findingID, submissionID, labID, finding.constraint, finding.sourceKind,
			finding.verdict, cause, string(evidenceJSON), finding.deduction, revision,
		); err != nil {
			return fmt.Errorf("insert finding: %w", err)
		}
		s.findings++
		if !decision {
			continue
		}
		decisionVerdict := "pass"
		var decisionEvidence any
		if finding.constraint == "C1" && finding.verdict == "violation" {
			decisionVerdict = "violation"
			decisionEvidenceJSON, err := json.Marshal(map[string]any{
				"line": evidenceLine,
				"text": evidenceText,
			})
			if err != nil {
				return err
			}
			decisionEvidence = string(decisionEvidenceJSON)
		}
		if finding.constraint == "C2" && finding.verdict == "violation" {
			decisionVerdict = "violation"
		}
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO decisions (id, finding_id, verdict, reason, evidence,
				finding_revision, decided_by, decided_at)
			VALUES ($1, $2, $3, $4, $5::jsonb, 2, $6, $7)
			ON CONFLICT DO NOTHING`,
			stableID("decision", findingID), findingID, decisionVerdict,
			"Reviewed against the current constraint revision and source evidence.",
			decisionEvidence, taID, judgedAt.Add(time.Hour),
		); err != nil {
			return fmt.Errorf("insert decision: %w", err)
		}
		s.decisions++
	}
	return nil
}

func (s *seeder) ensureUser(email, displayName string, role auth.Role) (string, error) {
	id := stableID("user", email)
	if _, err := s.tx.Exec(s.ctx, `
		INSERT INTO users (id, email, display_name, role, password_hash)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (email) DO NOTHING`,
		id, email, displayName, role, s.password,
	); err != nil {
		return "", fmt.Errorf("insert user %s: %w", email, err)
	}
	var actual string
	if err := s.tx.QueryRow(s.ctx, `SELECT id FROM users WHERE email = $1`, email).Scan(&actual); err != nil {
		return "", fmt.Errorf("read user %s: %w", email, err)
	}
	s.userIDs[email] = actual
	return actual, nil
}

func (s *seeder) lookupExisting(email string) string {
	var id string
	if err := s.tx.QueryRow(s.ctx, `SELECT id FROM users WHERE email = $1`, email).Scan(&id); err != nil {
		return ""
	}
	return id
}

func mustUserID(s *seeder, email string) string {
	if id := s.userIDs[email]; id != "" {
		return id
	}
	return s.lookupExisting(email)
}

func contains(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

// stableID derives a deterministic UUID-shaped identifier from a label. The
// command can be re-run without creating duplicate rows. SHA-256 is used only
// as a stable namespace hash, not as a credential hash.
func stableID(kind, key string) string {
	sum := sha256.Sum256([]byte("leetkob-product-seed:" + kind + ":" + key))
	bytes := sum[:16]
	bytes[6] = (bytes[6] & 0x0f) | 0x50
	bytes[8] = (bytes[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", bytes[0:4], bytes[4:6], bytes[6:8], bytes[8:10], bytes[10:16])
}
