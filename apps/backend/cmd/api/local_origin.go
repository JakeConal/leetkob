package main

import (
	"net/http"
	"strconv"
	"strings"
)

// The local launchers bind the web app to IPv4 loopback. Browsers can use
// localhost for that listener, so forward its exact same-port alias to the
// existing origin checks as the configured address.
func withLocalWebOriginAlias(next http.Handler, webOrigin string) http.Handler {
	port, local := strings.CutPrefix(webOrigin, "http://127.0.0.1:")
	number, err := strconv.ParseUint(port, 10, 16)
	if !local || err != nil || number == 0 {
		return next
	}
	alias := "http://localhost:" + port
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if origins := r.Header.Values("Origin"); len(origins) == 1 && origins[0] == alias {
			r = r.Clone(r.Context())
			r.Header.Set("Origin", webOrigin)
		}
		next.ServeHTTP(w, r)
	})
}

func isLocalHTTPOrigin(origin string) bool {
	for _, prefix := range []string{"http://127.0.0.1:", "http://localhost:"} {
		port, ok := strings.CutPrefix(origin, prefix)
		if !ok {
			continue
		}
		number, err := strconv.ParseUint(port, 10, 16)
		if err == nil && number > 0 {
			return true
		}
	}
	return false
}
