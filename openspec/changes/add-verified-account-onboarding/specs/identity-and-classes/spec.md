# Spec Delta

## Purpose

Provide verified student onboarding and controlled class access while preserving
the current single-role account, session and published-grade boundaries.

## ADDED Requirements

### Requirement: Email-first student registration

Registration SHALL create no active account, password or session before email
proof. A valid unused verification token and the email owner's chosen password
SHALL create exactly one verified student and a normal opaque session atomically.
Caller-selected role, class and verification fields SHALL be rejected.

#### Scenario: ONBOARD-01 New student completes registration

- **WHEN** a visitor requests registration and completes the emailed verification form with an acceptable password
- **THEN** one student account records the actual verification time and receives the existing session/CSRF response, with no class membership or TA authority

#### Scenario: ONBOARD-02 Attacker pre-registers another email

- **WHEN** an attacker initiates registration for another person's address
- **THEN** no active account or attacker-chosen password exists, and only the email bearer can choose the password and finish registration

#### Scenario: ONBOARD-03 Forged authority fields

- **WHEN** either registration step supplies a role, class ID, verified flag or another unknown member
- **THEN** the request fails validation and creates no account, membership, privilege or session

### Requirement: Existing-account and registration privacy

Well-formed registration and resend requests SHALL return the same generic
accepted response for new, pending and existing emails within rate limits.
They SHALL NOT replace an existing password, establish a session for an
existing account, or expose account existence or mail delivery state.

#### Scenario: ONBOARD-04 Registering an existing email

- **WHEN** a request uses an email that already belongs to an account
- **THEN** its public response is indistinguishable from an eligible request, and the existing password, role and sessions remain unchanged

#### Scenario: ONBOARD-05 Resend while an earlier link is in transit

- **WHEN** an anonymous resend is accepted for a pending registration
- **THEN** earlier unexpired verification links are not invalidated by the resend alone, and completing one consumes all sibling challenges without overwriting an account

### Requirement: Verification links are bounded and single-use

Verification tokens SHALL be purpose-bound, expire after 24 hours, and be
usable only before expiry. Concurrent consumption SHALL create at most one
account and session. Consumed, unknown and expired tokens SHALL return the
same safe token-unavailable response without a partial account or session.

#### Scenario: ONBOARD-06 Expiry boundary

- **WHEN** verification is attempted one instant before, at, and after its expiry
- **THEN** only the attempt before expiry can succeed

#### Scenario: ONBOARD-07 Competing verification requests

- **WHEN** two processes consume one token or two tokens for the same normalized email concurrently
- **THEN** at most one account/session transaction commits and no later request replaces its password or creates another session

### Requirement: Assigned TA invitation administration

Only a currently assigned TA SHALL issue, list or revoke student invitations
for a class. Invitations SHALL bind an intended email to that class and expire
after seven days. Responses SHALL contain metadata only, never redemption
secrets. Revocation SHALL not remove an already-established membership.

#### Scenario: ONBOARD-08 TA issues an invitation

- **WHEN** the assigned TA invites a syntactically valid email
- **THEN** one invitation and its queued message commit together, and the response exposes metadata but not the token or a claim that mail was delivered

#### Scenario: ONBOARD-09 Unauthorized invitation management

- **WHEN** a student, unassigned admin or another class's TA attempts invitation administration
- **THEN** the server denies it with the contracted role error or concealed not-found response and sends no mail

#### Scenario: ONBOARD-10 Removed TA and revoked invitation

- **WHEN** an invitation is revoked or its issuer loses the class assignment before acceptance
- **THEN** acceptance fails without enrollment; an already accepted membership is not silently removed

### Requirement: Email-bound student enrollment

Invitation acceptance SHALL require a current authenticated student whose
verified email equals the intended email after the documented normalization.
Forwarded, cross-purpose, expired or revoked links SHALL grant no access.
GET requests and link-preview crawlers SHALL never enroll anyone.

#### Scenario: ONBOARD-11 Intended recipient accepts

- **WHEN** a verified intended student explicitly accepts an active invitation with the required session/CSRF proof
- **THEN** exactly one active membership is established and the invitation is consumed

#### Scenario: ONBOARD-12 Forwarded link or wrong role

- **WHEN** another student, a TA, an admin or an unauthenticated visitor attempts acceptance
- **THEN** no membership is created and private class or recipient details are not disclosed

#### Scenario: ONBOARD-13 Safe repeated acceptance

- **WHEN** the same authorized recipient retries after successful acceptance
- **THEN** the existing active membership is returned without another membership or audit event; a subsequently removed membership is never restored by the old token

### Requirement: Transactional class capacity

Each class SHALL have at most 100 active students, excluding TA assignments.
Pending invitations SHALL reserve no seats. Competing enrollment and TA
assignment changes SHALL preserve the limit, current authorization and the
single-role policy.

#### Scenario: ONBOARD-14 Last seat race

- **WHEN** two different invited students accept while a class has 99 students and multiple TAs
- **THEN** exactly one enrollment succeeds, the other gets class-capacity-reached, and the class contains 100 students

#### Scenario: ONBOARD-15 Already enrolled at capacity

- **WHEN** an authorized student already in a 100-student class retries their accepted invitation
- **THEN** the existing membership is returned without treating the retry as a new seat

### Requirement: Administrator-only TA assignment

Only a current administrator SHALL list the class/TA administration views,
assign eligible accounts to existing classes, or remove TA assignments.
New promotions SHALL require a verified account with no student memberships
or historical student participation. Existing operator-provisioned TAs
SHALL remain assignable without fabricated verification evidence.

#### Scenario: ONBOARD-16 Eligible verified account becomes a TA

- **WHEN** an administrator assigns a verified, unused student account to a class
- **THEN** the role change, class assignment, session revocation and audit commit atomically, with no implicit assignment to any other class

#### Scenario: ONBOARD-17 Student participation prevents promotion

- **WHEN** the target has an active or historical student membership, submission or published student result
- **THEN** assignment returns a safe conflict with no role, membership, session or audit mutation

#### Scenario: ONBOARD-18 No public or administrator self-elevation

- **WHEN** a non-admin calls assignment endpoints, or an administrator targets an admin account for TA conversion
- **THEN** the request is refused and no account becomes a TA

### Requirement: Assignment removal and audited retries

TA assignment mutations SHALL be audited and repeat-safe. Removing one
assignment SHALL revoke access to that class on the next protected request
without demoting the global TA role or changing other assignments, decisions
or grades. Current admin authorization SHALL precede replay.

#### Scenario: ONBOARD-19 Removed assignment with an existing session

- **WHEN** a TA's assignment is removed while their session remains unexpired
- **THEN** subsequent class, lab, invitation, review and Publish requests for that class are denied while their other assignments remain valid

#### Scenario: ONBOARD-20 Concurrent assignment and enrollment

- **WHEN** a pristine student account is simultaneously promoted to TA and accepts a student invitation
- **THEN** at most one incompatible transition commits, and no student membership is reinterpreted as an unintended TA assignment

### Requirement: Onboarding abuse and mutation protection

New public mutations SHALL require the configured Origin; authenticated
mutations SHALL additionally require CSRF. Registration, resend, verification
and invitation operations SHALL have atomic durable limits and bounded input.
Caller-supplied forwarded-address or role headers SHALL not bypass controls.

#### Scenario: ONBOARD-21 Distributed rate-limit race

- **WHEN** two API instances compete for the last permitted attempt or an attacker varies an untrusted forwarded address
- **THEN** only allowed work commits, excess attempts receive bounded Retry-After, and changing the header does not reset the limit

#### Scenario: ONBOARD-22 Invalid Origin or missing CSRF

- **WHEN** a new mutation has an absent/wrong Origin or an authenticated mutation lacks its valid CSRF proof
- **THEN** the server refuses it without consuming tokens, changing memberships or queuing mail

### Requirement: Legacy sessions and frozen grades remain compatible

Existing operator-provisioned accounts, password/session behavior and published
snapshots SHALL remain usable and unchanged. Legacy accounts SHALL not be
labelled email-verified without actual proof. New membership SHALL not create
retroactive grades or change an existing publication roster.

#### Scenario: ONBOARD-23 Upgrade an existing assessment database

- **WHEN** additive onboarding initialization runs twice over existing accounts, sessions and published grades
- **THEN** old credentials still authenticate, old assignments remain intact, actual verification timestamps are not invented and frozen grades are byte-equivalent

#### Scenario: ONBOARD-24 Enrollment after a prior publication

- **WHEN** a newly verified student joins a class after a lab's result snapshot was frozen
- **THEN** membership does not insert a grade into that snapshot or reveal another student's result

### Requirement: Protected and accessible onboarding screens

The app SHALL provide registration, verification, invitation acceptance,
TA invitation management and admin TA assignment screens in the existing
theme. Forms SHALL support keyboard use, narrow screens and clear failure
states. Logout/account changes SHALL clear private data and pending actions.

#### Scenario: ONBOARD-25 New user follows an invitation

- **WHEN** an unregistered recipient opens an invitation
- **THEN** the UI guides registration, email verification, sign-in and explicit acceptance without granting access from the link alone or exposing a token to persistent browser storage

#### Scenario: ONBOARD-26 Role switch and keyboard use

- **WHEN** a user signs out or changes account while an invitation/admin screen is open
- **THEN** the previous user's private data and actionable forms disappear, and supported actions remain keyboard-accessible at narrow width
