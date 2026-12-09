package main

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
)

func TestLocalWebOriginAlias(t *testing.T) {
	const localOrigin = "http://127.0.0.1:3300"
	const alias = "http://localhost:3300"
	for _, tc := range []struct {
		name       string
		configured string
		origins    []string
		want       []string
	}{
		{"same port alias", localOrigin, []string{alias}, []string{localOrigin}},
		{"canonical origin", localOrigin, []string{localOrigin}, []string{localOrigin}},
		{"missing origin", localOrigin, nil, nil},
		{"multiple origins", localOrigin, []string{alias, localOrigin}, []string{alias, localOrigin}},
		{"different port", localOrigin, []string{"http://localhost:3000"}, []string{"http://localhost:3000"}},
		{"different host", localOrigin, []string{"http://localhost.example:3300"}, []string{"http://localhost.example:3300"}},
		{"public origin", "https://leetkob.example", []string{alias}, []string{alias}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, "/v2/auth/login", nil)
			for _, origin := range tc.origins {
				request.Header.Add("Origin", origin)
			}
			handler := withLocalWebOriginAlias(http.HandlerFunc(func(_ http.ResponseWriter, got *http.Request) {
				if origins := got.Header.Values("Origin"); !slices.Equal(origins, tc.want) {
					t.Errorf("downstream origins = %v, want %v", origins, tc.want)
				}
			}), tc.configured)
			handler.ServeHTTP(httptest.NewRecorder(), request)
			if got := request.Header.Values("Origin"); !slices.Equal(got, tc.origins) {
				t.Errorf("original request origins = %v, want %v", got, tc.origins)
			}
		})
	}
}

func TestIsLocalHTTPOrigin(t *testing.T) {
	for _, tc := range []struct {
		origin string
		want   bool
	}{
		{"http://127.0.0.1:3000", true},
		{"http://localhost:3300", true},
		{"https://127.0.0.1:3000", false},
		{"http://127.0.0.1:0", false},
		{"http://localhost.example:3000", false},
		{"https://leetkob.example", false},
	} {
		if got := isLocalHTTPOrigin(tc.origin); got != tc.want {
			t.Errorf("isLocalHTTPOrigin(%q) = %v, want %v", tc.origin, got, tc.want)
		}
	}
}
