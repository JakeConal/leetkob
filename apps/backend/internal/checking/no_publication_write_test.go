package checking

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// forbiddenPublicationAuthority is the set of production names a checker or
// worker must never reference. This is a structural source test: it proves
// those code paths cannot reach publication/grade writes. It is not a database
// grant test. Runtime least-privilege roles and grants are an owner-approved
// deployment change and are intentionally not asserted or provisioned here.
var forbiddenPublicationAuthority = []string{
	"publicationrepo",
	"lab_publications",
	"publication_roster",
	"published_grades",
	"published_deductions",
	"publication_audit",
}

var forbiddenPublicationWrite = regexp.MustCompile(`(?is)\b(?:insert\s+into|update)\s+(?:only\s+)?(?:public\.)?(?:lab_publications|publication_roster|published_grades|published_deductions|publication_audit)\b`)

// TestCheckingAndWorkerHaveNoPublicationWriteAuthority scans production Go
// source only (not tests) in internal/checking and cmd/worker. A future import
// of PublicationRepo or a direct SQL write to a published-mark table fails
// this test before it can become a checker write path.
func TestCheckingAndWorkerHaveNoPublicationWriteAuthority(t *testing.T) {
	root := backendModuleRoot(t)
	for _, dir := range []string{
		filepath.Join(root, "internal", "checking"),
		filepath.Join(root, "cmd", "worker"),
	} {
		assertNoPublicationAuthority(t, dir)
	}
}

func backendModuleRoot(t *testing.T) string {
	t.Helper()
	start, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	dir := start
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			t.Fatalf("go.mod not found above %s", start)
		}
		dir = parent
	}
}

func assertNoPublicationAuthority(t *testing.T, dir string) {
	t.Helper()
	seen := 0
	err := filepath.WalkDir(dir, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			return nil
		}
		name := entry.Name()
		if !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			return nil
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		seen++
		source := string(raw)
		for lineNumber, line := range strings.Split(source, "\n") {
			lower := strings.ToLower(line)
			for _, forbidden := range forbiddenPublicationAuthority {
				if strings.Contains(lower, forbidden) {
					t.Errorf("%s:%d references %q; checker/worker code must not touch publication storage", path, lineNumber+1, forbidden)
				}
			}
		}
		if match := forbiddenPublicationWrite.FindString(source); match != "" {
			t.Errorf("%s contains a forbidden publication write %q", path, match)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("scan %s: %v", dir, err)
	}
	if seen == 0 {
		t.Fatalf("no production Go files found in %s; the source scan would be vacuous", dir)
	}
}
