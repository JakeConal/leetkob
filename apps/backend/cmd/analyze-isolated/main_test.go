package main

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/analyzer"
)

type boundary struct {
	calls   int
	request analyzer.Request
}

func (b *boundary) Analyze(_ context.Context, request analyzer.Request) (analyzer.Report, error) {
	b.calls++
	b.request = request
	return analyzer.Report{Version: 1, Results: []analyzer.Result{{Name: "std::sort", Verdict: analyzer.VerdictPass, Evidence: []analyzer.Evidence{}}}}, nil
}

func TestBridgeForwardsSourceOnlyToIsolationBoundary(t *testing.T) {
	b := &boundary{}
	var out bytes.Buffer
	if err := run(context.Background(), strings.NewReader(`{"source":"int main(){}","bannedNames":["std::sort"]}`), &out, b); err != nil {
		t.Fatal(err)
	}
	if b.calls != 1 || b.request.Source != "int main(){}" || len(b.request.BannedNames) != 1 {
		t.Fatalf("unexpected boundary call: %+v", b)
	}
	var report analyzer.Report
	if err := json.Unmarshal(out.Bytes(), &report); err != nil || report.Results[0].Verdict != analyzer.VerdictPass {
		t.Fatalf("invalid wire reply: %s", out.String())
	}
}

func TestBridgeRejectsMalformedAndOversizedInputBeforeDispatch(t *testing.T) {
	for _, input := range []string{`{`, `{} {}`, strings.Repeat("x", analyzer.MaxInputBytes+1)} {
		b := &boundary{}
		if err := run(context.Background(), strings.NewReader(input), &bytes.Buffer{}, b); err == nil || b.calls != 0 {
			t.Fatal("invalid input reached analyzer")
		}
	}
}
