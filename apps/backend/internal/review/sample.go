package review

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"sort"
)

// Sample chooses who must be reviewed for one current lab-wide population.
// Every violation and every unsure is required. Pass pairs contribute a
// stable ceil(10%) sample ranked by a keyed hash of the persisted server
// seed, grading generation, and immutable finding id. Arrival order is never
// used, and an unchanged population yields the same membership.
func Sample(seed []byte, generation int64, pairs []Pair) map[string]bool {
	required := make(map[string]bool, len(pairs))
	passes := make([]rankedPass, 0, len(pairs))
	for _, pair := range pairs {
		id := pair.FindingID
		if id == "" {
			id = pair.ConstraintID
		}
		if pair.Verdict != "pass" {
			required[id] = true
			continue
		}
		required[id] = false
		passes = append(passes, rankedPass{
			id:  id,
			key: sampleKey(seed, generation, id),
		})
	}
	if len(passes) == 0 {
		return required
	}
	sort.Slice(passes, func(i, j int) bool {
		if compared := bytes.Compare(passes[i].key[:], passes[j].key[:]); compared != 0 {
			return compared < 0
		}
		return passes[i].id < passes[j].id
	})
	need := (len(passes) + 9) / 10
	for i := 0; i < need; i++ {
		required[passes[i].id] = true
	}
	return required
}

type rankedPass struct {
	id  string
	key [sha256.Size]byte
}

func sampleKey(seed []byte, generation int64, id string) [sha256.Size]byte {
	var encodedGeneration [8]byte
	binary.BigEndian.PutUint64(encodedGeneration[:], uint64(generation))
	mac := hmac.New(sha256.New, seed)
	_, _ = mac.Write(encodedGeneration[:])
	_, _ = mac.Write([]byte(id))
	var out [sha256.Size]byte
	copy(out[:], mac.Sum(nil))
	return out
}
