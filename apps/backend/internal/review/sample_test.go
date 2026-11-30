package review

import (
	"fmt"
	"sort"
	"testing"
)

func TestSampleFixedSeedCeilTenPercent(t *testing.T) {
	pairs := passPairs(11)
	pairs = append(pairs,
		Pair{FindingID: "violation-1", Verdict: "violation"},
		Pair{FindingID: "unsure-1", Verdict: "unsure"},
	)
	required := Sample([]byte("pa4-fixed-seed-0001"), 7, pairs)
	// Independently computed with HMAC-SHA256 over the big-endian generation
	// and finding id, then the two lowest digests.
	want := []string{"pass-06", "pass-07"}
	if got := selected(required, pairs); !equalStrings(got, want) {
		t.Fatalf("selected passes = %v, want fixed-seed %v", got, want)
	}
	if !required["violation-1"] || !required["unsure-1"] {
		t.Fatalf("violation and unsure must be required: %+v", required)
	}
}

func TestSampleCeilTenPercentBoundaries(t *testing.T) {
	cases := []struct {
		passes int
		want   int
	}{
		{passes: 0, want: 0},
		{passes: 1, want: 1},
		{passes: 9, want: 1},
		{passes: 10, want: 1},
		{passes: 11, want: 2},
		{passes: 20, want: 2},
		{passes: 21, want: 3},
	}
	for _, tc := range cases {
		t.Run(fmt.Sprintf("%d passes", tc.passes), func(t *testing.T) {
			pairs := passPairs(tc.passes)
			required := Sample([]byte("boundary-seed"), 3, pairs)
			got := selected(required, pairs)
			if len(got) != tc.want {
				t.Fatalf("required passes = %d (%v), want ceil(10%%) = %d", len(got), got, tc.want)
			}
		})
	}
}

func TestSampleIsIndependentOfArrivalOrder(t *testing.T) {
	seed := []byte("order-independent-seed")
	pairs := passPairs(11)
	pairs = append(pairs, Pair{FindingID: "violation-1", Verdict: "violation"})
	want := selected(Sample(seed, 9, pairs), pairs)
	orders := [][]Pair{
		reversePairs(pairs),
		append(append([]Pair{}, pairs[5:]...), pairs[:5]...),
		interleavePairs(pairs),
	}
	for i, order := range orders {
		got := selected(Sample(seed, 9, order), order)
		if !equalStrings(got, want) {
			t.Fatalf("order %d selected %v, want %v", i, got, want)
		}
	}
}

func TestSampleReconcilesAChangedPopulation(t *testing.T) {
	seed := []byte("changed-population-seed")
	pairs := passPairs(11)
	first := selected(Sample(seed, 4, pairs), pairs)
	if len(first) != 2 {
		t.Fatalf("first sample = %v, want two passes", first)
	}
	again := selected(Sample(seed, 4, pairs), pairs)
	if !equalStrings(first, again) {
		t.Fatalf("unchanged population redrew %v -> %v", first, again)
	}

	pairs = append(pairs, Pair{FindingID: "pass-11", Verdict: "pass"})
	changed := selected(Sample(seed, 4, pairs), pairs)
	if len(changed) != 2 {
		t.Fatalf("changed population sample = %v, want ceil(10%%) of 12 = 2", changed)
	}
	if stable := selected(Sample(seed, 4, pairs), pairs); !equalStrings(changed, stable) {
		t.Fatalf("changed population redrew %v -> %v", changed, stable)
	}
}

func passPairs(n int) []Pair {
	pairs := make([]Pair, n)
	for i := 0; i < n; i++ {
		id := fmt.Sprintf("pass-%02d", i)
		pairs[i] = Pair{FindingID: id, ConstraintID: id, Verdict: "pass"}
	}
	return pairs
}

func selected(required map[string]bool, pairs []Pair) []string {
	out := make([]string, 0, len(pairs))
	for _, pair := range pairs {
		if pair.Verdict == "pass" && required[pair.FindingID] {
			out = append(out, pair.FindingID)
		}
	}
	sort.Strings(out)
	return out
}

func reversePairs(pairs []Pair) []Pair {
	out := make([]Pair, len(pairs))
	for i := range pairs {
		out[len(pairs)-1-i] = pairs[i]
	}
	return out
}

func interleavePairs(pairs []Pair) []Pair {
	out := make([]Pair, 0, len(pairs))
	for i := 0; i < len(pairs); i += 2 {
		out = append(out, pairs[i])
	}
	for i := 1; i < len(pairs); i += 2 {
		out = append(out, pairs[i])
	}
	return out
}

func equalStrings(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
