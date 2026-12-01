package checker_test

import (
	"context"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/checker"
)

func TestHardenedImageRequiresTheFixedParserLauncher(t *testing.T) {
	t.Setenv("MODEL_OFF", "1")
	t.Setenv("CHECKER_REQUIRE_PARSER_ISOLATION", "1")
	t.Setenv("CHECKER_ANALYZER", "")
	if _, err := checker.NewNativeAnalyzer(context.Background()); err == nil {
		t.Fatal("hardened mode accepted a missing parser launcher")
	}
	t.Setenv("CHECKER_ANALYZER", "/usr/local/bin/cpp-analyzer")
	if _, err := checker.NewNativeAnalyzer(context.Background()); err == nil {
		t.Fatal("hardened mode accepted the raw analyzer instead of the launcher")
	}
	t.Setenv("CHECKER_ANALYZER", "/usr/local/bin/parser-launcher")
	if _, err := checker.NewNativeAnalyzer(context.Background()); err == nil {
		t.Fatal("hardened mode accepted a launcher without a successful self-check")
	}
}

func TestBrokerModeDoesNotRequireTheDockerAnalyzer(t *testing.T) {
	t.Setenv("MODEL_OFF", "0")
	t.Setenv("MODEL_BROKER_URL", "http://broker:8090/v1/semantic")
	t.Setenv("CHECKER_ISOLATED_ANALYZER", "")
	t.Setenv("CHECKER_ANALYZER", "")
	t.Setenv("CHECKER_REQUIRE_PARSER_ISOLATION", "")
	engine, err := checker.NewNativeAnalyzer(context.Background())
	if err != nil {
		t.Fatalf("broker mode incorrectly required the Docker analyzer: %v", err)
	}
	if engine != nil {
		t.Fatal("no analyzer was configured, so the engine should be nil")
	}
}
