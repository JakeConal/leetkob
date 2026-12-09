package mail

import (
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/smtp"
	"strconv"
	"strings"
	"time"
)

// SMTPConfig is trusted operator configuration. It is never committed.
type SMTPConfig struct {
	Host       string
	Port       int
	Username   string
	Password   string
	From       string
	Implicit   bool
	ServerName string
	Timeout    time.Duration
}

// SMTP sends one sealed outbox message. It is constructed only by the trusted
// dispatcher and holds no credential in a public field.
type SMTP struct {
	config SMTPConfig
}

// NewSMTP validates configuration and requires TLS.
func NewSMTP(config SMTPConfig) (*SMTP, error) {
	if config.Host == "" || config.Port < 1 || config.Port > 65535 || config.From == "" {
		return nil, errors.New("mail: SMTP host, port and from address are required")
	}
	if strings.ContainsAny(config.From, "\r\n") || strings.ContainsAny(config.Host, "\r\n") {
		return nil, errors.New("mail: header injection in SMTP configuration")
	}
	if config.ServerName == "" {
		config.ServerName = config.Host
	}
	if config.Timeout <= 0 {
		config.Timeout = 20 * time.Second
	}
	return &SMTP{config: config}, nil
}

// Send delivers one message over implicit TLS or mandatory STARTTLS. It never
// falls back to plaintext and never logs the message or credential.
func (s *SMTP) Send(recipient string, message Message) error {
	if strings.ContainsAny(recipient, "\r\n") || !strings.Contains(recipient, "@") {
		return errors.New("mail: recipient is not valid")
	}
	payload, err := buildRFC822(s.config.From, recipient, message)
	if err != nil {
		return err
	}
	address := net.JoinHostPort(s.config.Host, strconv.Itoa(s.config.Port))
	tlsConfig := &tls.Config{ServerName: s.config.ServerName, MinVersion: tls.VersionTLS12}
	dialer := &net.Dialer{Timeout: s.config.Timeout}
	var conn net.Conn
	if s.config.Implicit {
		conn, err = tls.DialWithDialer(dialer, "tcp", address, tlsConfig)
	} else {
		conn, err = dialer.Dial("tcp", address)
	}
	if err != nil {
		return fmt.Errorf("mail: connect: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(s.config.Timeout))
	client, err := smtp.NewClient(conn, s.config.ServerName)
	if err != nil {
		return fmt.Errorf("mail: client: %w", err)
	}
	defer client.Close()
	if !s.config.Implicit {
		ok, _ := client.Extension("STARTTLS")
		if !ok {
			return errors.New("mail: server does not offer STARTTLS")
		}
		if err := client.StartTLS(tlsConfig); err != nil {
			return fmt.Errorf("mail: starttls: %w", err)
		}
	}
	if s.config.Username != "" {
		if err := client.Auth(smtp.PlainAuth("", s.config.Username, s.config.Password, s.config.ServerName)); err != nil {
			return fmt.Errorf("mail: auth: %w", err)
		}
	}
	if err := client.Mail(s.config.From); err != nil {
		return fmt.Errorf("mail: from: %w", err)
	}
	if err := client.Rcpt(recipient); err != nil {
		return fmt.Errorf("mail: recipient: %w", err)
	}
	writer, err := client.Data()
	if err != nil {
		return fmt.Errorf("mail: data: %w", err)
	}
	if _, err := writer.Write(payload); err != nil {
		return fmt.Errorf("mail: write: %w", err)
	}
	if err := writer.Close(); err != nil {
		return fmt.Errorf("mail: close data: %w", err)
	}
	return client.Quit()
}

func buildRFC822(from, recipient string, message Message) ([]byte, error) {
	if strings.ContainsAny(message.Subject, "\r\n") {
		return nil, errors.New("mail: subject header injection")
	}
	var nonce [12]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return nil, fmt.Errorf("mail: generate boundary: %w", err)
	}
	boundary := "leetkob-onboarding-" + hex.EncodeToString(nonce[:])
	var body strings.Builder
	body.WriteString("From: " + from + "\r\n")
	body.WriteString("To: " + recipient + "\r\n")
	body.WriteString("Subject: " + message.Subject + "\r\n")
	body.WriteString("MIME-Version: 1.0\r\n")
	body.WriteString("Content-Type: multipart/alternative; boundary=\"" + boundary + "\"\r\n")
	body.WriteString("\r\n--" + boundary + "\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n")
	body.WriteString(message.Text)
	body.WriteString("\r\n--" + boundary + "\r\nContent-Type: text/html; charset=utf-8\r\n\r\n")
	body.WriteString(message.HTML)
	body.WriteString("\r\n--" + boundary + "--\r\n")
	return []byte(body.String()), nil
}
