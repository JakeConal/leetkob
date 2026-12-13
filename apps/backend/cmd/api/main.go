// Command api serves LeeTKOB production routes. The PA#2 compatibility
// process remains separate from this database and mux.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/access"
	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/domain"
	"github.com/JakeConal/leetkob/backend/internal/httpapi"
	"github.com/JakeConal/leetkob/backend/internal/mail"
	"github.com/JakeConal/leetkob/backend/internal/onboarding"
	"github.com/JakeConal/leetkob/backend/internal/operations"
	"github.com/JakeConal/leetkob/backend/internal/submit"
	"github.com/JakeConal/leetkob/backend/internal/telemetry"
)

const defaultPort = 8080

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("command", "api")
	if err := run(logger); err != nil {
		logger.Error("api exited with error", "error", err)
		os.Exit(1)
	}
	logger.Info("api shut down cleanly")
}

func run(logger *slog.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	health := &httpapi.HealthHandler{}
	mux := http.NewServeMux()
	var handler http.Handler = mux
	webOrigin := os.Getenv("WEB_ORIGIN")
	if databaseURL := os.Getenv("DATABASE_URL"); databaseURL != "" {
		store, err := postgres.New(ctx, databaseURL)
		if err != nil {
			return err
		}
		defer store.Close()
		if err := store.Initialize(ctx); err != nil {
			return err
		}
		health.Pinger = store
		var sealer onboarding.Sealer
		if path := os.Getenv("ONBOARDING_MAIL_KEY_FILE"); path != "" {
			cipher, err := mail.LoadKeyFile(path)
			if err != nil {
				return err
			}
			sealer = cipher
		}
		trusted, err := trustedProxies(os.Getenv("TRUSTED_PROXY_CIDRS"))
		if err != nil {
			return err
		}
		observerIDs, err := httpapi.ParseObserverIDs(os.Getenv("PA5_OBSERVER_IDS"))
		if err != nil {
			return err
		}
		mountProductionRoutes(mux, store, webOrigin, sealer, trusted)
		opsRepo := &postgres.OperationsRepo{Store: store}
		(&httpapi.OperationsHandler{Accounts: store, Repo: opsRepo, ObserverIDs: observerIDs}).Register(mux)
		go operations.RunSLO(ctx, opsRepo, logger)
		handler = (&telemetry.Recorder{Service: "api", Sink: store, Log: logger}).HTTP(mux)
		logger.Info("durable store initialized")
	} else {
		logger.Info("no DATABASE_URL configured; health reports process state only")
	}

	// Register without a method restriction so every method reaches the
	// handler and wrong-method requests get the contract's problem body
	// instead of the mux's plain-text 405.
	mux.Handle("/healthz", health)

	port := defaultPort
	if raw := os.Getenv("PORT"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > 65535 {
			return errors.New("invalid PORT: expected an integer between 1 and 65535")
		}
		port = parsed
	}

	host := os.Getenv("API_HOST")
	if host != "" && net.ParseIP(host) == nil {
		return errors.New("invalid API_HOST: expected an IP address")
	}
	if os.Getenv("LOCAL_WEB_ORIGIN_ALIASES") == "1" {
		handler = withLocalWebOriginAlias(handler, webOrigin)
	}
	server := &http.Server{
		Addr:              net.JoinHostPort(host, strconv.Itoa(port)),
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	serverErr := make(chan error, 1)
	go func() {
		logger.Info("api listening", "port", port)
		serverErr <- server.ListenAndServe()
	}()

	select {
	case <-ctx.Done():
		logger.Info("shutdown signal received")
	case err := <-serverErr:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return server.Shutdown(shutdownCtx)
}

// mountProductionRoutes attaches the published /v2 families. Session
// proofs stay hashed; submission and review handlers check the header
// against that hash.
func mountProductionRoutes(mux *http.ServeMux, store *postgres.Store, origin string, onboardingSealer onboarding.Sealer, trusted []netip.Prefix) {
	if origin == "" {
		origin = "http://127.0.0.1:3000"
	}
	httpapi.Register(mux, httpapi.Dependencies{
		Accounts:       store,
		Labs:           store,
		Onboarding:     store,
		Sealer:         onboardingSealer,
		WebOrigin:      origin,
		TrustedProxies: trusted,
	})
	authn := sessionAuth{accounts: store}
	(&submit.Handler{
		Service:   &submit.Service{Repo: store, Clock: domain.SystemClock{}},
		Auth:      authn,
		WebOrigin: origin,
	}).Register(mux)
	reviewRepo := &postgres.ReviewRepo{Store: store}
	reviews := &httpapi.ReviewsHandler{Auth: authn, Reviews: reviewRepo, WebOrigin: origin}
	mux.Handle("GET /v2/labs/{labId}/reviews", reviews)
	mux.Handle("POST /v2/labs/{labId}/reviews/{findingId}/decision", reviews)
	publications := &httpapi.PublicationHandler{
		Auth: authn, Reviews: reviewRepo, Publications: &postgres.PublicationRepo{Store: store}, WebOrigin: origin,
	}
	mux.Handle("POST /v2/labs/{labId}/publish", publications)
	mux.Handle("GET /v2/labs/{labId}/grades/me", publications)
	(&httpapi.AppealsHandler{
		Auth: authn, Appeals: &postgres.PublicationRepo{Store: store}, WebOrigin: origin,
	}).Register(mux)
}

type sessionAuth struct {
	accounts access.Repository
}

func trustedProxies(value string) ([]netip.Prefix, error) {
	var prefixes []netip.Prefix
	for _, raw := range strings.Split(value, ",") {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		prefix, err := netip.ParsePrefix(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid TRUSTED_PROXY_CIDRS entry: %w", err)
		}
		prefixes = append(prefixes, prefix.Masked())
	}
	return prefixes, nil
}

func (s sessionAuth) now() time.Time { return time.Now().UTC() }

func (s sessionAuth) Authenticate(ctx context.Context, token string) (submit.Principal, error) {
	authn, err := access.Load(ctx, s.accounts, token, s.now())
	if err != nil {
		return submit.Principal{}, err
	}
	return submit.Principal{UserID: authn.Principal.User.ID, CSRFHash: authn.CSRFHash}, nil
}

func (s sessionAuth) Identify(r *http.Request) (httpapi.Identity, bool) {
	cookie, err := r.Cookie(access.SessionCookieName)
	if err != nil || cookie.Value == "" {
		return httpapi.Identity{}, false
	}
	authn, err := access.Load(r.Context(), s.accounts, cookie.Value, s.now())
	if err != nil {
		return httpapi.Identity{}, false
	}
	return httpapi.Identity{UserID: authn.Principal.User.ID, CSRFHash: authn.CSRFHash}, true
}
