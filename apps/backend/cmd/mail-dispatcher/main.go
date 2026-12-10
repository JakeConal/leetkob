// Command mail-dispatcher delivers encrypted onboarding messages from the
// durable outbox. It reads the SMTP credential for delivery; the API only
// encrypts and enqueues.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/textproto"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/JakeConal/leetkob/backend/internal/adapters/postgres"
	"github.com/JakeConal/leetkob/backend/internal/mail"
)

const leaseDuration = 2 * time.Minute

func main() {
	localInbox := flag.String("local-inbox", "", "capture development email in a private directory instead of sending SMTP")
	flag.Parse()
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("command", "mail-dispatcher")
	if err := run(logger, *localInbox); err != nil {
		logger.Error("mail dispatcher exited with error", "error", err)
		os.Exit(1)
	}
	logger.Info("mail dispatcher stopped")
}

func run(logger *slog.Logger, localInbox string) error {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	databaseURL, err := databaseURLFromEnv()
	if err != nil {
		return err
	}
	keyPath := os.Getenv("ONBOARDING_MAIL_KEY_FILE")
	if databaseURL == "" || keyPath == "" {
		return errors.New("database URL and ONBOARDING_MAIL_KEY_FILE are required")
	}
	cipher, err := mail.LoadKeyFile(keyPath)
	if err != nil {
		return err
	}
	send, err := configureSender(localInbox)
	if err != nil {
		return err
	}
	store, err := postgres.New(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer store.Close()
	owner, err := randomOwner()
	if err != nil {
		return err
	}
	logger.Info("mail dispatcher ready", "owner", owner)

	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
		for {
			claimed, ok, err := store.ClaimOutbox(ctx, owner, time.Now().UTC(), time.Now().UTC().Add(leaseDuration))
			if err != nil {
				logger.Error("claim failed", "error", err)
				break
			}
			if !ok {
				break
			}
			deliver(ctx, logger, cipher, send, store, claimed)
		}
	}
}

type sendMail func(mail.OutboxItem, mail.Message) error

func configureSender(localInbox string) (sendMail, error) {
	if localInbox != "" {
		info, err := os.Stat(localInbox)
		if err != nil || !info.IsDir() || info.Mode().Perm()&0o077 != 0 {
			return nil, errors.New("local inbox must be an existing private directory")
		}
		return func(item mail.OutboxItem, message mail.Message) error {
			return writeLocalMessage(localInbox, item, message)
		}, nil
	}
	smtp, err := smtpFromEnv()
	if err != nil {
		return nil, err
	}
	return func(item mail.OutboxItem, message mail.Message) error {
		return smtp.Send(item.Recipient, message)
	}, nil
}

// Capture the text part for local developers. The outbox ID makes writes
// idempotent if the worker stops after delivery but before settling the job.
func writeLocalMessage(inbox string, item mail.OutboxItem, message mail.Message) error {
	filename := item.ID + ".txt"
	if !filepath.IsLocal(item.ID) || filepath.Base(item.ID) != item.ID {
		return errors.New("local inbox: invalid outbox ID")
	}
	file, err := os.CreateTemp(inbox, ".pending-*")
	if err != nil {
		return fmt.Errorf("local inbox: %w", err)
	}
	defer os.Remove(file.Name())
	_, writeErr := fmt.Fprintf(file, "To: %s\nSubject: %s\n\n%s", item.Recipient, message.Subject, message.Text)
	closeErr := file.Close()
	if err := errors.Join(writeErr, closeErr); err != nil {
		return fmt.Errorf("local inbox: %w", err)
	}
	if err := os.Rename(file.Name(), filepath.Join(inbox, filename)); err != nil {
		return fmt.Errorf("local inbox: %w", err)
	}
	return nil
}

func deliver(ctx context.Context, logger *slog.Logger, cipher *mail.Cipher, send sendMail, store *postgres.Store, item mail.OutboxItem) {
	plain, err := cipher.Open(item.KeyID, item.Nonce, item.Ciphertext)
	if err != nil {
		settle(ctx, logger, store, item, "failed", nil, "open-failed")
		return
	}
	message, err := mail.UnmarshalMessage(plain)
	if err != nil {
		settle(ctx, logger, store, item, "failed", nil, "message-invalid")
		return
	}
	if err := send(item, message); err != nil {
		outcome, smtpStatus := classifySendFailure(err)
		code := errorCode(err)
		logger.Warn("delivery failed", "outbox", item.ID, "attempt", item.Attempts, "outcome", outcome, "code", code)
		settle(ctx, logger, store, item, outcome, smtpStatus, code)
		return
	}
	settle(ctx, logger, store, item, "accepted", nil, "")
}

func classifySendFailure(err error) (string, *int) {
	var protoErr *textproto.Error
	if errors.As(err, &protoErr) {
		code := protoErr.Code
		if code >= 500 && code < 600 {
			return "failed", &code
		}
		return "retryable", &code
	}
	return "retryable", nil
}

func settle(ctx context.Context, logger *slog.Logger, store *postgres.Store, item mail.OutboxItem, outcome string, smtpStatus *int, code string) {
	settled, err := store.SettleOutbox(ctx, item, outcome, smtpStatus, code, time.Now().UTC())
	if err != nil {
		logger.Error("settle failed", "outbox", item.ID, "error", err)
		return
	}
	if !settled {
		logger.Warn("stale fence refused", "outbox", item.ID, "fence", item.Fence)
		return
	}
	logger.Info("delivery settled", "outbox", item.ID, "outcome", outcome, "attempt", item.Attempts)
}

func errorCode(err error) string {
	lower := strings.ToLower(err.Error())
	switch {
	case strings.HasPrefix(lower, "local inbox:"):
		return "local-inbox"
	case strings.Contains(lower, "connect"), strings.Contains(lower, "client"):
		return "smtp-connect"
	case strings.Contains(lower, "starttls"):
		return "smtp-tls"
	case strings.Contains(lower, "auth"):
		return "smtp-auth"
	case strings.Contains(lower, "from"), strings.Contains(lower, "recipient"):
		return "smtp-envelope"
	case strings.Contains(lower, "data"), strings.Contains(lower, "write"), strings.Contains(lower, "close"):
		return "smtp-data"
	default:
		return "smtp-send"
	}
}

func smtpFromEnv() (*mail.SMTP, error) {
	host := os.Getenv("SMTP_HOST")
	portRaw := os.Getenv("SMTP_PORT")
	from := os.Getenv("SMTP_FROM")
	if host == "" || portRaw == "" || from == "" {
		return nil, errors.New("SMTP_HOST, SMTP_PORT and SMTP_FROM are required")
	}
	port, err := strconv.Atoi(portRaw)
	if err != nil {
		return nil, errors.New("SMTP_PORT must be an integer")
	}
	username := os.Getenv("SMTP_USERNAME")
	if path := os.Getenv("SMTP_USERNAME_FILE"); path != "" {
		raw, err := os.ReadFile(path)
		if err != nil {
			return nil, errors.New("read SMTP username file")
		}
		username = strings.TrimSpace(string(raw))
	}
	password := ""
	if path := os.Getenv("SMTP_PASSWORD_FILE"); path != "" {
		raw, err := os.ReadFile(path)
		if err != nil {
			return nil, errors.New("read SMTP password file")
		}
		password = strings.TrimSpace(string(raw))
	}
	mode := os.Getenv("SMTP_TLS_MODE")
	return mail.NewSMTP(mail.SMTPConfig{
		Host: host, Port: port, Username: username, Password: password,
		From: from, Implicit: mode == "implicit", ServerName: os.Getenv("SMTP_SERVER_NAME"),
	})
}

func databaseURLFromEnv() (string, error) {
	value := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	path := strings.TrimSpace(os.Getenv("DATABASE_URL_FILE"))
	if value != "" && path != "" {
		return "", errors.New("configure only one of DATABASE_URL or DATABASE_URL_FILE")
	}
	if path != "" {
		raw, err := os.ReadFile(path)
		if err != nil {
			return "", errors.New("read database URL file")
		}
		value = strings.TrimSpace(string(raw))
	}
	if value == "" {
		return "", errors.New("DATABASE_URL or DATABASE_URL_FILE is required")
	}
	return value, nil
}

func randomOwner() (string, error) {
	raw := make([]byte, 8)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return hex.EncodeToString(raw), nil
}
