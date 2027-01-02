package judge

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"testing"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/domain"
	"github.com/JakeConal/leetkob/backend/internal/sandbox"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

func TestTimingLogAggregatesCasesAndExcludesPayloads(t *testing.T) {
	const marker = "private-marker"
	job := domain.Job{SourceSHA256: "digest", Attempt: 2}
	work := Work{SourceSHA256: job.SourceSHA256, Source: []byte(marker), CPUSeconds: 1, MemoryMiB: 64,
		Tests: []Case{{ID: marker, Input: marker, Expected: marker}, {ID: "second"}}}
	var logs bytes.Buffer
	rt := &fakeRuntime{compile: sandbox.CompileResult{OK: true, Observation: sandbox.Observation{
		Timings: sandbox.PhaseTimings{Create: 20, CopyIn: 30, Start: 40, Inspect: 50, CopyOut: 60, Cleanup: 70},
		Stderr:  []byte(marker), Invocation: []string{marker}}}}
	calls := 0
	rt.exec = func([]byte) (sandbox.Observation, error) {
		calls++
		obs := sandbox.Observation{Stdout: []byte(marker), Timings: sandbox.PhaseTimings{Create: 1, CopyIn: 2, Start: 3, Inspect: 4, Cleanup: 5}}
		if calls == 2 {
			return obs, errors.New(marker)
		}
		return obs, nil
	}
	rec := &telemetry.Recorder{Service: "worker"}
	now := time.Now()
	ctx := rec.Claim(context.Background(), telemetry.JudgeQueue, telemetry.Link{}, "", "", "", 2, now, now)
	ctx, _ = telemetry.Start(ctx, telemetry.JudgeRun)
	j := SandboxJudge{Runtime: rt, Loader: memLoader{work}, Log: slog.New(slog.NewJSONHandler(&logs, nil))}
	if _, err := j.Execute(ctx, job); !errors.Is(err, ErrExecuteInfra) {
		t.Fatalf("err=%v", err)
	}
	if bytes.Contains(logs.Bytes(), []byte(marker)) {
		t.Fatal("private payload in timings")
	}
	var event struct {
		TraceID, SpanID      string
		CompileUs, ExecuteUs sandbox.PhaseTimings
	}
	if err := json.Unmarshal(logs.Bytes(), &event); err != nil {
		t.Fatal(err)
	}
	link := telemetry.CurrentLink(ctx)
	want := sandbox.PhaseTimings{Create: 2, CopyIn: 4, Start: 6, Inspect: 8, Cleanup: 10}
	if event.CompileUs != rt.compile.Timings || event.ExecuteUs != want || event.TraceID != link.TraceID || event.SpanID != link.SpanID || link.SpanID == "" {
		t.Fatalf("bad timing event %+v", event)
	}
}
