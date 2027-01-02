package publication

import (
	"errors"
	"testing"
	"time"
)

func TestAppealWindow(t *testing.T) {
	published := time.Date(2026, 11, 26, 3, 0, 0, 0, time.UTC)
	for _, test := range []struct {
		offset time.Duration
		want   error
	}{
		{-time.Millisecond, ErrDeductionNotFound},
		{0, nil},
		{AppealWindow - time.Millisecond, nil},
		{AppealWindow, ErrAppealWindowClosed},
	} {
		if err := AllowAppeal(published, published.Add(test.offset)); !errors.Is(err, test.want) {
			t.Errorf("offset %v: got %v, want %v", test.offset, err, test.want)
		}
	}
}

func TestResolveAppealGradeFromAllRemainingDeductions(t *testing.T) {
	for _, test := range []struct {
		eligible                          bool
		total, adjustment, formula, grade int
	}{
		{true, 1300, 0, 0, 0},
		{true, 600, 0, 400, 400},
		{true, 400, -100, 600, 500},
		{true, 0, 300, 1000, 1000},
		{true, 1200, -300, 0, 0},
		{false, 0, 200, 0, 200},
	} {
		formula, grade := Score(test.eligible, test.total, test.adjustment)
		if formula != test.formula || grade != test.grade {
			t.Errorf("%+v: got formula %d grade %d", test, formula, grade)
		}
	}
}
