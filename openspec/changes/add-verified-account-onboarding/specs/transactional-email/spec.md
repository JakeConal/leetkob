# Spec Delta

## Purpose

Deliver the small set of onboarding messages reliably and privately without
exposing live SMTP credentials to request handlers, tests or untrusted code.

## ADDED Requirements

### Requirement: Purpose-scoped onboarding messages

The system SHALL send only two onboarding classes in this release: account
verification and class invitation. Each link and queued message SHALL be bound
to its purpose; a token or queued payload for one purpose SHALL never be
accepted for another. TA assignment is an in-app admin action and sends no
invitation in this release.

#### Scenario: EMAIL-01 Cross-purpose link

- **WHEN** a class-invitation token is presented to verification, or a verification token to invitation acceptance
- **THEN** the request fails with the safe token-unavailable result and grants no account, session or membership

#### Scenario: EMAIL-02 Unsupported purpose

- **WHEN** a caller or job attempts to queue an undeclared message kind
- **THEN** the operation is rejected and no row or delivery attempt is written

### Requirement: Durable transactional outbox

The account or invitation mutation and its outbox row SHALL commit atomically
under one database transaction. A failed enqueue SHALL abort the mutation, and
a delivery failure SHALL never roll back an already valid account, invitation,
enrollment, grade or assignment.

#### Scenario: EMAIL-03 Enqueue failure

- **WHEN** the outbox insert fails during registration or invitation creation
- **THEN** the account/invitation transaction rolls back completely and the API returns a generic safe failure without claiming an email was sent

#### Scenario: EMAIL-04 SMTP outage

- **WHEN** SMTP is unavailable after an invitation committed
- **THEN** the invitation remains valid with a retryable delivery state, and no second invitation is required or fabricated

### Requirement: Bounded retry and honest delivery state

Dispatcher claims SHALL be leased and fenced so concurrent or restarted
dispatchers cannot produce an unintended duplicate send. Retry SHALL be
exponential and bounded by attempts and age, with terminal failure recorded.
API and UI SHALL report only queued/delivery-in-progress, delivered, or failed
per the contract, never a provider acceptance that was not observed.

#### Scenario: EMAIL-05 Expired lease and restart

- **WHEN** a dispatcher crashes after claiming a message and its lease expires
- **THEN** another dispatcher may retry under a new fence, while the stale worker cannot settle the message or mark a newer attempt delivered

#### Scenario: EMAIL-06 Repeated permanent rejection

- **WHEN** the provider permanently rejects an address or the retry/age budget is exhausted
- **THEN** the message becomes terminally failed with a bounded non-sensitive reason, and neither the account nor invitation is silently removed

#### Scenario: EMAIL-07 Duplicate delivery race

- **WHEN** two dispatchers attempt the same eligible outbox message concurrently
- **THEN** at most one current lease holder may send, and settlement from a superseded fence is refused

### Requirement: Authenticated SMTP over mandatory TLS

Production delivery SHALL use authenticated SMTP selected only by trusted
operator configuration, with mandatory TLS and server identity verification.
Credentials SHALL come from a non-committed source unavailable to browser code,
tests and untrusted sandboxes, and SHALL NEVER appear in logs, queued payloads,
responses, source, Git or archives.

#### Scenario: EMAIL-08 STARTTLS downgrade attempt

- **WHEN** the server does not offer acceptable TLS or its certificate does not validate for the configured host
- **THEN** delivery fails closed without sending credentials or message content

#### Scenario: EMAIL-09 Secret exposure attempt

- **WHEN** a synthetic credential canary is placed in the trusted environment and logs, responses, outbox rows and test fixtures are inspected
- **THEN** the canary appears in none of them, and disabling the redaction/allowlist control makes its regression test fail

### Requirement: Private message content at rest and in logs

Raw onboarding tokens SHALL exist only in the generated link delivered to the
recipient; the database SHALL store digests. Message bodies and links SHALL be
protected at rest using a key held outside the database. Application and
dispatcher logs SHALL not contain recipients, bodies, tokens, credentials or
provider diagnostics beyond bounded status codes and attempt metadata.

#### Scenario: EMAIL-10 Database readback

- **WHEN** an operator inspects queued/verification rows directly
- **THEN** token digests and non-sensitive routing metadata are visible, while plaintext tokens, candidate passwords and message bodies are not

#### Scenario: EMAIL-11 Log inspection after a send

- **WHEN** a synthetic message is delivered or rejected in a test
- **THEN** logs contain bounded IDs/status/attempt counts but no address, token, body, password or SMTP session transcript

### Requirement: Secret-free development and test transport

Development and automated tests SHALL use an injected synthetic transport and
synthetic credentials only. They SHALL make no external network delivery, and
the verified production SMTP adapter SHALL be selected explicitly and fail
closed when required configuration is absent.

#### Scenario: EMAIL-12 Tests and local run

- **WHEN** unit, contract, integration or local browser flows need a message
- **THEN** they inspect an in-memory/synthetic mailbox and perform no real send

#### Scenario: EMAIL-13 Production configuration missing

- **WHEN** the trusted dispatcher starts without required SMTP or encryption configuration
- **THEN** it refuses delivery with a safe operator-facing diagnostic, while the API continues to enqueue valid messages

### Requirement: Minimal, accessible message content

Each message SHALL contain a stable plain-text and HTML body, one absolute
configured-origin link, its purpose, expiry and a safe recovery instruction.
It SHALL contain no source code, hidden tests, grades, review evidence,
other students' data, credentials or caller-supplied markup.

#### Scenario: EMAIL-14 Interpolated names and addresses

- **WHEN** a display name, class title or address contains HTML, an overlong value or line breaks
- **THEN** output is safely escaped/bounded, header injection is rejected and message size stays within the configured bound

#### Scenario: EMAIL-15 Accessible link and expiry

- **WHEN** a recipient reads either the text or HTML variant with a screen reader
- **THEN** the actionable purpose, absolute link and expiry are understandable without color or images
