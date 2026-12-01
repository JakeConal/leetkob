package broker

import (
	"context"
	"time"
)

// dispatchPacer is shared by every caller of one trusted broker. Its channel
// serializes provider attempts and protects next; canceled waiters must not
// reset a cooldown installed by another request.
type dispatchPacer struct {
	permit chan struct{}
	next   time.Time
}

func newDispatchPacer() *dispatchPacer {
	p := &dispatchPacer{permit: make(chan struct{}, 1)}
	p.permit <- struct{}{}
	return p
}

func (p *dispatchPacer) acquire(ctx context.Context) (func(time.Duration), error) {
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-p.permit:
	}
	if err := sleepContext(ctx, time.Until(p.next)); err != nil {
		p.permit <- struct{}{}
		return nil, err
	}
	return func(delay time.Duration) {
		if delay > 0 {
			p.next = time.Now().Add(delay)
		}
		p.permit <- struct{}{}
	}, nil
}
