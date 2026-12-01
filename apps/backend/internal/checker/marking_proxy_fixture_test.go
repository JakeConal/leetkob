package checker_test

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"
)

const (
	markingHost      = "marking-model.invalid"
	markingFakeToken = "synthetic-marking-fixture"
)

// TestMarkingProxyFixtureProcess runs only in the fixture container. It
// permits exactly one authority and always connects to the local fake TLS
// server. It cannot forward requests to real hosts.
func TestMarkingProxyFixtureProcess(t *testing.T) {
	if os.Getenv("LEETKOB_MARKING_PROXY_FIXTURE") != "1" {
		return
	}
	model := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var request struct {
			Model string `json:"model"`
		}
		if r.Method != http.MethodPost || r.URL.Path != "/v1/chat/completions" ||
			r.Header.Get("Authorization") != "Bearer "+markingFakeToken ||
			json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&request) != nil ||
			request.Model != "synthetic-fixture" {
			http.Error(w, "unexpected local fixture request", http.StatusBadRequest)
			return
		}
		fmt.Println("synthetic-model-request")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"choices": []any{map[string]any{"message": map[string]string{
				"content": `{"results":[{"constraintId":"C2","verdict":"pass","evidence":[]}]}`,
			}}},
			"usage": map[string]int{"prompt_tokens": 20, "completion_tokens": 10},
		})
	}))
	cert := markingCertificate(t)
	model.TLS = &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS12}
	model.StartTLS()
	defer model.Close()
	if err := os.WriteFile("/fixture-out/model-ca.pem",
		pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: cert.Certificate[0]}), 0o600); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("tcp", ":8080")
	if err != nil {
		t.Fatal(err)
	}
	fmt.Println("fixture-ready")
	proxy := &http.Server{
		ReadHeaderTimeout: 5 * time.Second,
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodConnect || r.Host != markingHost+":443" {
				fmt.Println("blocked-proxy-request")
				http.Error(w, "authority outside the local fixture", http.StatusForbidden)
				return
			}
			fixtureTunnel(w, model.Listener.Addr().String())
		}),
	}
	t.Fatal(proxy.Serve(listener))
}

func fixtureTunnel(w http.ResponseWriter, fixtureAddress string) {
	upstream, err := net.DialTimeout("tcp", fixtureAddress, 3*time.Second)
	if err != nil {
		http.Error(w, "local fixture unavailable", http.StatusBadGateway)
		return
	}
	defer upstream.Close()
	downstream, stream, err := http.NewResponseController(w).Hijack()
	if err != nil {
		return
	}
	defer downstream.Close()
	if _, err := stream.WriteString("HTTP/1.1 200 Connection Established\r\n\r\n"); err != nil {
		return
	}
	if err := stream.Flush(); err != nil {
		return
	}
	fmt.Println("CONNECT " + markingHost + ":443")
	done := make(chan struct{})
	go func() {
		_, _ = io.Copy(upstream, stream)
		_ = upstream.Close()
		close(done)
	}()
	_, _ = io.Copy(downstream, upstream)
	_ = downstream.Close()
	<-done
}

func markingCertificate(t *testing.T) tls.Certificate {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1), DNSNames: []string{markingHost},
		NotBefore: now.Add(-time.Minute), NotAfter: now.Add(time.Hour),
		BasicConstraintsValid: true, IsCA: true,
		KeyUsage:    x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	return tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}
}
