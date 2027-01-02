package sandbox

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Reuse one local Unix connection per controller for metadata and removal.
// Keep Docker's CLI for creation, attachments, kill and artifact transfer.
// Explicit CLI overrides and remote contexts stay entirely on the CLI path.
type localEngine struct {
	host   string
	client *http.Client
}

func (c *Controller) connectLocal(ctx context.Context) {
	for _, key := range []string{"DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS", "DOCKER_TLS_VERIFY", "DOCKER_API_VERSION"} {
		if os.Getenv(key) != "" {
			return
		}
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	raw, _, err := c.exec(ctx, "context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
	host := strings.TrimSpace(string(raw))
	socket, ok := strings.CutPrefix(host, "unix://")
	if err != nil || !ok || !filepath.IsAbs(socket) {
		return
	}
	transport := &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "unix", socket)
		},
		IdleConnTimeout:     30 * time.Second,
		MaxIdleConnsPerHost: 2,
		DisableCompression:  true,
	}
	c.engine = &localEngine{host: host, client: &http.Client{
		Transport:     transport,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

func (c *Controller) useEngine() bool {
	return c != nil && c.engine != nil && c.Docker == "docker"
}

func (e *localEngine) container(ctx context.Context, name, method string) ([]byte, int, error) {
	if !containerNamePattern.MatchString(name) || (method != http.MethodGet && method != http.MethodDelete) {
		return nil, 0, ErrInsecureInvocation
	}
	suffix := "/json"
	if method == http.MethodDelete {
		suffix = "?force=1"
	}
	req, err := http.NewRequestWithContext(ctx, method, "http://docker/containers/"+name+suffix, nil)
	if err != nil {
		return nil, 0, err
	}
	resp, err := e.client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	const limit = 1 << 20
	body, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || len(body) > limit {
		return nil, 0, fmt.Errorf("sandbox: invalid Docker response")
	}
	return body, resp.StatusCode, nil
}

func (c *Controller) inspect(ctx context.Context, name string) (inspectDoc, error) {
	if c.useEngine() {
		raw, status, err := c.engine.container(ctx, name, http.MethodGet)
		if err == nil && status == http.StatusOK {
			var doc inspectDoc
			if err := json.Unmarshal(raw, &doc); err != nil {
				return inspectDoc{}, fmt.Errorf("sandbox: inspect: %w", err)
			}
			return doc, nil
		}
	}
	raw, _, err := c.exec(ctx, "inspect", name)
	if err != nil {
		return inspectDoc{}, err
	}
	return parseInspect(raw)
}
