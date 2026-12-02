package httpapi

import (
	"net"
	"net/netip"
	"strings"
)

// clientHost derives the durable rate-limit subject. A forwarded address is
// trusted only when the direct peer belongs to an explicitly configured proxy
// CIDR; otherwise any X-Forwarded-For value is ignored.
func clientHost(remoteAddr, forwarded string, trusted []netip.Prefix) string {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	peer, err := netip.ParseAddr(strings.TrimSpace(host))
	if err != nil {
		return "unknown"
	}
	peer = peer.Unmap()
	if !within(peer, trusted) {
		return peer.String()
	}
	for _, candidate := range strings.Split(forwarded, ",") {
		address, err := netip.ParseAddr(strings.TrimSpace(candidate))
		if err == nil {
			return address.Unmap().String()
		}
	}
	return peer.String()
}

func within(address netip.Addr, prefixes []netip.Prefix) bool {
	for _, prefix := range prefixes {
		if prefix.Contains(address) {
			return true
		}
	}
	return false
}
