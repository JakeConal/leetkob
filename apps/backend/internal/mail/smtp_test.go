package mail

import (
	"bufio"
	"net"
	"strings"
	"testing"
	"time"
)

func fakeSMTP(t *testing.T, startTLS bool, delay time.Duration) (host string, port int) {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		if delay > 0 {
			time.Sleep(delay)
			return
		}
		reader := bufio.NewReader(conn)
		_, _ = conn.Write([]byte("220 synthetic.local ESMTP\r\n"))
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				return
			}
			command := strings.ToUpper(strings.TrimSpace(line))
			switch {
			case strings.HasPrefix(command, "EHLO"), strings.HasPrefix(command, "HELO"):
				if startTLS {
					_, _ = conn.Write([]byte("250-synthetic.local\r\n250 STARTTLS\r\n"))
				} else {
					_, _ = conn.Write([]byte("250-synthetic.local\r\n250 AUTH PLAIN\r\n"))
				}
			case command == "STARTTLS":
				_, _ = conn.Write([]byte("454 TLS not available\r\n"))
			case command == "QUIT":
				_, _ = conn.Write([]byte("221 bye\r\n"))
				return
			default:
				_, _ = conn.Write([]byte("250 ok\r\n"))
			}
		}
	}()
	address := listener.Addr().(*net.TCPAddr)
	return "127.0.0.1", address.Port
}

func TestSMTPFailsClosedWithoutSTARTTLS(t *testing.T) {
	host, port := fakeSMTP(t, false, 0)
	client, err := NewSMTP(SMTPConfig{
		Host: host, Port: port, From: "from@example.test", Timeout: 2 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	err = client.Send("to@example.test", Message{Subject: "Synthetic", Text: "body", HTML: "<p>body</p>"})
	if err == nil || !strings.Contains(err.Error(), "STARTTLS") {
		t.Fatalf("downgrade = %v, want a STARTTLS refusal", err)
	}
}

func TestSMTPFailsClosedOnTLSHandshake(t *testing.T) {
	host, port := fakeSMTP(t, true, 0)
	client, err := NewSMTP(SMTPConfig{
		Host: host, Port: port, From: "from@example.test", Implicit: true, Timeout: 2 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := client.Send("to@example.test", Message{Subject: "Synthetic", Text: "body", HTML: "<p>body</p>"}); err == nil {
		t.Fatal("plaintext server with implicit TLS must fail the handshake")
	}
}

func TestSMTPDeadlineAndNoCredentialInErrors(t *testing.T) {
	host, port := fakeSMTP(t, false, time.Second)
	client, err := NewSMTP(SMTPConfig{
		Host: host, Port: port, From: "from@example.test",
		Username: "synthetic-user", Password: "synthetic-canary-password", Timeout: 100 * time.Millisecond,
	})
	if err != nil {
		t.Fatal(err)
	}
	err = client.Send("to@example.test", Message{Subject: "Synthetic", Text: "body", HTML: "<p>body</p>"})
	if err == nil {
		t.Fatal("a stalled greeting must time out")
	}
	if strings.Contains(err.Error(), "synthetic-canary-password") {
		t.Fatal("transport errors must not contain the credential")
	}
	if strings.Contains(err.Error(), "to@example.test") {
		t.Fatal("transport errors must not contain the recipient")
	}
}
