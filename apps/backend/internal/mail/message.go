package mail

import (
	"bytes"
	"encoding/json"
	"html/template"
	"strings"
	"time"
)

// Message is the encrypted-at-rest email body stored in the outbox.
type Message struct {
	Subject string `json:"subject"`
	Text    string `json:"text"`
	HTML    string `json:"html"`
}

// Marshal is the exact plaintext sealed into the outbox.
func (m Message) Marshal() ([]byte, error) { return json.Marshal(m) }

// UnmarshalMessage decodes a decrypted outbox payload.
func UnmarshalMessage(raw []byte) (Message, error) {
	var message Message
	if err := json.Unmarshal(raw, &message); err != nil {
		return Message{}, err
	}
	return message, nil
}

var bodyTemplate = template.Must(template.New("onboarding").Parse(`<!doctype html>
<html lang="en"><body style="font-family:Arial,sans-serif;color:#000;background:#fff;padding:24px">
<h1 style="font-size:24px;margin:0 0 16px">{{.Heading}}</h1>
<p style="margin:0 0 16px">{{.Body}}</p>
<p style="margin:0 0 24px"><a href="{{.Link}}" style="background:#000;color:#fff;padding:12px 20px;text-decoration:none"> {{.Action}}</a></p>
<p style="margin:0;font-size:12px;color:#666">This link expires {{.Expires}}. If you did not request this, ignore this message.</p>
</body></html>`))

type bodyData struct {
	Heading string
	Body    string
	Action  string
	Link    string
	Expires string
}

func render(heading, body, action, link string, expires time.Time) (Message, error) {
	var html bytes.Buffer
	if err := bodyTemplate.Execute(&html, bodyData{
		Heading: heading,
		Body:    body,
		Action:  action,
		Link:    link,
		Expires: expires.UTC().Format("2 Jan 2006 15:04 UTC"),
	}); err != nil {
		return Message{}, err
	}
	text := heading + "\n\n" + body + "\n\n" + action + ": " + link +
		"\n\nThis link expires " + expires.UTC().Format("2 Jan 2006 15:04 UTC") +
		". If you did not request this, ignore this message.\n"
	return Message{
		Subject: heading,
		Text:    text,
		HTML:    html.String(),
	}, nil
}

// VerificationMessage builds the account-verification body. The raw token
// appears only in the link fragment and is never persisted.
func VerificationMessage(origin, token string, expires time.Time) (Message, error) {
	return render(
		"Verify your LeeTKOB account",
		"Use this single-use link to choose your password and finish creating your student account.",
		"Verify your email",
		origin+"/onboarding/verify#token="+token,
		expires,
	)
}

// InvitationMessage builds the class-invitation body.
func InvitationMessage(origin, token, className string, expires time.Time) (Message, error) {
	safeName := sanitizeClassName(className)
	return render(
		"You are invited to "+safeName,
		"Sign in or register with this email address, then accept the invitation. The link is bound to this address and can be used once.",
		"Open the invitation",
		origin+"/invitations/accept#token="+token,
		expires,
	)
}

func sanitizeClassName(name string) string {
	cleaned := strings.NewReplacer("\r", " ", "\n", " ").Replace(name)
	cleaned = strings.Join(strings.Fields(cleaned), " ")
	runes := []rune(cleaned)
	if len(runes) > 120 {
		cleaned = string(runes[:120])
	}
	if cleaned == "" {
		return "your class"
	}
	return cleaned
}
