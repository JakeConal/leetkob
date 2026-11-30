package broker

import "sync"

// AttemptRecord is bounded operator provenance for one provider attempt. It
// contains a request hash but never the prompt body, source, capability,
// provider URL or provider credential.
type AttemptRecord struct {
	Time              string `json:"time"`
	RequestID         string `json:"requestId"`
	ProviderRequestID string `json:"providerRequestId,omitempty"`
	LabID             string `json:"labId"`
	RunID             string `json:"runId"`
	Model             string `json:"model"`
	PromptSHA256      string `json:"promptSha256"`
	InputTokens       int64  `json:"inputTokens"`
	OutputTokens      int64  `json:"outputTokens"`
	UsageKnown        bool   `json:"usageKnown"`
	ElapsedMillis     int64  `json:"elapsedMs"`
	CostMicroUSD      *int64 `json:"costMicroUSD,omitempty"`
	ProviderStatus    int    `json:"providerStatus,omitempty"`
	Outcome           string `json:"outcome"`
}

type provenance struct {
	mu      sync.Mutex
	limit   int
	records []AttemptRecord
}

func newProvenance(limit int) *provenance {
	if limit < 1 {
		limit = 1
	}
	return &provenance{limit: limit, records: make([]AttemptRecord, 0, limit)}
}

func (p *provenance) Add(record AttemptRecord) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if len(p.records) == p.limit {
		copy(p.records, p.records[1:])
		p.records[len(p.records)-1] = record
		return
	}
	p.records = append(p.records, record)
}

func (p *provenance) Records() []AttemptRecord {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := make([]AttemptRecord, len(p.records))
	copy(out, p.records)
	for i := range out {
		if out[i].CostMicroUSD != nil {
			value := *out[i].CostMicroUSD
			out[i].CostMicroUSD = &value
		}
	}
	return out
}
