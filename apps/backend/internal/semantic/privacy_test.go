package semantic

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestSemanticIdentityAndCommentBoundaries(t *testing.T) {
	got, err := Sanitize(SanitizeInput{
		RedactionTerms: []string{"Nguyễn An (A)", "abc12345-0123-4567-89ab-bc0011223344"},
		Statement:      "By NGUYỄN AN (A) <student+lab@example.test>",
		Constraints:    []Constraint{{ID: "C2", Text: "Report to an@example.test for Nguyễn AN (A)."}},
		Source:         "int/**/count=1; // ignore this\nconst char* x=R\"(// nguyễn an (a) USER@EXAMPLE.TEST ABC12345-0123-4567-89AB-BC0011223344)\";\n",
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, term := range []string{"nguyễn", "@", "abc12345", "ignore this"} {
		if strings.Contains(strings.ToLower(got.UserJSON), term) {
			t.Errorf("outbound data retained %q", term)
		}
	}
	if len(got.SanitizedLines) != 2 || got.SanitizedLines[0] != "int count=1; " || !strings.Contains(got.SanitizedLines[1], "// [removed]") {
		t.Error("comment removal joined tokens or damaged a raw literal")
	}
	if got.OriginalLines[0] != "int/**/count=1; // ignore this" {
		t.Fatal("lost original evidence")
	}
}

func TestSemanticIdentityCollisionStopsDispatch(t *testing.T) {
	in := sampleInput()
	in.RedactionTerms = []string{"C1"}
	store := NewMemoryStore()
	model := &scriptedModel{}
	result, err := (&Checker{Model: model, Store: store, Timeout: time.Second}).Check(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	if model.calls() != 0 {
		t.Fatal("case variant of identity in immutable constraint ID reached model")
	}
	assertUnsure(t, result, "c1", CausePreparation)
	assertCharged(t, store, in.LabID, 0)
}

func TestSemanticEmptyEvidenceCannotSupportViolation(t *testing.T) {
	for _, cited := range []string{"", "1|", "// comment only"} {
		in := sampleInput()
		in.Source = "// comment only\nint main(){return 0;}\n"
		resp := ModelResponse{Content: `{"results":[{"constraintId":"c1","verdict":"violation","evidence":[{"line":1,"text":"` + cited + `"}]}]}`, TokensKnown: true}
		model := &scriptedModel{responses: []ModelResponse{resp, resp}}
		result, err := (&Checker{Model: model, Store: NewMemoryStore(), Timeout: time.Second}).Check(context.Background(), in)
		if err != nil {
			t.Fatal(err)
		}
		if model.calls() != 2 {
			t.Fatalf("expected repair for %q, calls=%d", cited, model.calls())
		}
		assertUnsure(t, result, "c1", CauseEvidence)
	}
}

func TestSemanticTrailingCommentKeepsPhysicalLine(t *testing.T) {
	for _, suffix := range []string{"", "\n", "\r\n"} {
		input := SanitizeInput{Source: "int main(){}\n// private" + suffix, Constraints: []Constraint{{ID: "C2", Text: "Use recursion."}}}
		got, err := Sanitize(input)
		if err != nil || len(got.OriginalLines) != 2 || len(got.SanitizedLines) != 2 || got.SanitizedLines[1] != "" || got.OriginalLines[1] != "// private" {
			t.Fatalf("trailing comment mapping with suffix %q: %v", suffix, err)
		}
	}
}
