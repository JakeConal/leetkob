package checker

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/model"
)

// Every cause this package can persist must be a value the browser review
// queue can parse. The published contract is the shared vocabulary; a new
// internal cause must be added there deliberately instead of breaking the
// whole queue at runtime.
func TestPersistedUnsureCausesAreDocumented(t *testing.T) {
	causes := []string{
		CauseModelOff,
		CauseSanitizeUnsafe,
		CauseModelNotConfigured,
		CauseBudgetUnavailable,
		CauseBudgetUnknownPrice,
		CauseBudgetCapExceeded,
		CauseBudgetFailed,
		CauseSemanticFailed,
		CauseSemanticIncomplete,
		CauseEvidenceInvalid,
		CauseHardRuleUnavailable,
		CauseBanListWithoutNames,
		CauseHardRuleEvidenceBad,
		CauseModelOffAfterSelect,
		string(model.CauseTimeout),
		string(model.CauseProviderFailure),
		string(model.CauseSchemaInvalid),
		string(model.CauseEvidenceInvalid),
	}

	path := filepath.Join("..", "..", "..", "..", "docs", "contract", "pa3-openapi.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read contract: %v", err)
	}
	var document struct {
		Components struct {
			Schemas map[string]struct {
				Enum []string `json:"enum"`
			} `json:"schemas"`
		} `json:"components"`
	}
	if err := json.Unmarshal(raw, &document); err != nil {
		t.Fatalf("decode contract: %v", err)
	}
	allowed := make(map[string]bool)
	for _, cause := range document.Components.Schemas["UnsureCause"].Enum {
		allowed[cause] = true
	}
	if len(allowed) == 0 {
		t.Fatal("contract has no UnsureCause enum")
	}
	for _, cause := range causes {
		if !allowed[cause] {
			t.Errorf("persisted cause %q is missing from the published UnsureCause enum", cause)
		}
	}
}
