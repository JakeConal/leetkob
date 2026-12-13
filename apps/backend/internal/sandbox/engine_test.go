package sandbox

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
)

type engineTransport func(*http.Request) (*http.Response, error)

func (f engineTransport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func TestEngineLifecycleUsesOnlySandboxMetadata(t *testing.T) {
	const name = "leetkob-sbx-0123456789abcdef"
	calls := 0
	stub := engineTransport(func(req *http.Request) (*http.Response, error) {
		calls++
		if req.Body != nil || req.Host != "docker" {
			t.Fatal("unexpected request")
		}
		path := "/containers/" + name
		status, body := http.StatusOK, `{"State":{"Status":"exited","ExitCode":137,"OOMKilled":true}}`
		switch calls {
		case 1, 3:
			if req.Method != "GET" || req.URL.RequestURI() != path+"/json" {
				t.Fatalf("unexpected inspect %s", req.URL)
			}
			if calls == 3 {
				status, body = http.StatusNotFound, ""
			}
		case 2:
			if req.Method != "DELETE" || req.URL.RequestURI() != path+"?force=1" {
				t.Fatalf("unexpected remove %s", req.URL)
			}
			status, body = http.StatusNoContent, ""
		default:
			t.Fatal("unexpected request")
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}, nil
	})
	c := &Controller{Docker: "docker", engine: &localEngine{host: "unix:///local.sock", client: &http.Client{Transport: stub}}}
	ctx := context.Background()
	if _, _, err := c.engine.container(ctx, "unrelated", http.MethodDelete); !errors.Is(err, ErrInsecureInvocation) {
		t.Fatal("accepted non-sandbox name")
	}
	if _, _, err := c.engine.container(ctx, name, http.MethodPost); !errors.Is(err, ErrInsecureInvocation) {
		t.Fatal("accepted unsupported operation")
	}
	doc, err := c.inspect(ctx, name)
	if err != nil || !doc.State.OOMKilled || doc.State.ExitCode != 137 {
		t.Fatalf("inspect: %v %v", doc.State, err)
	}
	if err := c.remove(name); err != nil {
		t.Fatal(err)
	}
	if !c.gone(name) || calls != 3 {
		t.Fatalf("cleanup verification, calls = %d", calls)
	}
	args := c.cliArgs([]string{"start", name})
	if len(args) != 4 || args[0] != "--host" || args[1] != c.engine.host {
		t.Fatalf("CLI and engine endpoints differ")
	}
}

func TestEngineKeepsExplicitDockerConfigurationOnCLI(t *testing.T) {
	t.Setenv("DOCKER_CONTEXT", "custom")
	c := New()
	if c.useEngine() || len(c.cliArgs([]string{"inspect"})) != 1 {
		t.Fatal("overrode explicit context")
	}
}

func TestSandboxArchiveRejectsInvalidName(t *testing.T) {
	c := &Controller{Docker: "/not-a-docker-command"}
	err := c.copyFiles(context.Background(), "leetkob-sbx-0123456789abcdef", map[string][]byte{"../prog": {1}})
	if !errors.Is(err, ErrInsecureInvocation) {
		t.Fatalf("unexpected error %v", err)
	}
}

// The fallback must distinguish a stopped (or never started) sandbox from
// a removed one, without relying on Docker's error message or locale.
func TestCLIConfirmsRemoval(t *testing.T) {
	qualifiedImage(t)
	c := &Controller{Docker: "docker", Image: ImageRef}
	name, err := newName()
	if err != nil {
		t.Fatal(err)
	}
	args, err := createArgs(name, c.Image, compileProfile(), []string{"g++", "--version"})
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err = c.exec(t.Context(), args...); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.remove(name) })
	if c.gone(name) {
		t.Fatal("unstarted container reported as removed")
	}
	if err = c.remove(name); err != nil {
		t.Fatal(err)
	}
	if !c.gone(name) {
		t.Fatal("removed container reported as present")
	}
}
