package httpapi

import (
	"net/netip"
	"testing"
)

func TestClientHostTrustsForwardedAddressOnlyBehindConfiguredProxy(t *testing.T) {
	trusted := []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8")}
	cases := []struct {
		name      string
		remote    string
		forwarded string
		want      string
	}{
		{"untrusted ignores spoofed header", "192.0.2.10:1234", "203.0.113.9", "192.0.2.10"},
		{"trusted proxy uses first valid hop", "10.1.2.3:1234", "203.0.113.9, 10.1.2.3", "203.0.113.9"},
		{"trusted proxy ignores spoofed leftmost hop", "10.1.2.3:1234", "198.51.100.7, 203.0.113.9, 10.1.2.3", "203.0.113.9"},
		{"trusted proxy with invalid value falls back", "10.1.2.3:1234", "not-an-ip", "10.1.2.3"},
		{"mapped IPv4 is normalized", "[::ffff:192.0.2.10]:1234", "203.0.113.9", "192.0.2.10"},
		{"unparseable peer is unknown", "nonsense", "203.0.113.9", "unknown"},
	}
	for _, tc := range cases {
		if got := clientHost(tc.remote, tc.forwarded, trusted); got != tc.want {
			t.Fatalf("%s: clientHost = %q, want %q", tc.name, got, tc.want)
		}
	}
	if got := clientHost("192.0.2.10:1", "203.0.113.9", nil); got != "192.0.2.10" {
		t.Fatalf("no trusted proxies = %q", got)
	}
}
