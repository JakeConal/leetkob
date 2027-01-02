package httpapi

import (
	"strings"
	"testing"
)

func TestAppealTextMatchesOpenAPIMaxLength(t *testing.T) {
	limit := strings.Repeat("đ", 2000)
	if got, ok := appealText(limit); !ok || got != limit {
		t.Fatal("2000 Unicode code points must be accepted")
	}
	if _, ok := appealText(" " + limit + " "); ok {
		t.Fatal("OpenAPI maxLength applies to the entire request field, including padding")
	}
	inner := strings.Repeat("đ", 1998)
	if got, ok := appealText(" " + inner + " "); !ok || got != inner {
		t.Fatal("valid text must be trimmed for storage")
	}
}
