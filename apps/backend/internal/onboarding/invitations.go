package onboarding

import (
	"context"
	"errors"
	"fmt"
	"time"
)

// Invitation errors. Handlers map them to the documented safe problems.
var (
	ErrInvitationUnavailable = errors.New("onboarding: invitation is unavailable")
	ErrClassCapacityReached  = errors.New("onboarding: class is at capacity")
	ErrNotAuthorized         = errors.New("onboarding: caller is not authorized for this class")
	ErrClassNotFound         = errors.New("onboarding: class does not exist")
)

// AssignmentRejection is a safe, admin-only reason for refusing promotion.
type AssignmentRejection struct{ Reason string }

func (e AssignmentRejection) Error() string { return "onboarding: assignment rejected: " + e.Reason }

// Delivery is the honest outbox state shown to a TA.
type Delivery struct {
	State         string
	Attempts      int
	LastAttemptAt *time.Time
}

// Invitation is the metadata projection; it never contains a raw token or body.
type Invitation struct {
	ID         string
	ClassID    string
	Email      string
	Status     string
	CreatedAt  time.Time
	ExpiresAt  time.Time
	AcceptedAt *time.Time
	RevokedAt  *time.Time
	Delivery   Delivery
}

// CreateInvitationInput is one TA issue request.
type CreateInvitationInput struct {
	ClassID   string
	ActorID   string
	Email     string
	TokenHash []byte
	ExpiresAt time.Time
	Now       time.Time
	Message   OutboxMessage
}

// ListInvitationsInput is the class-scoped metadata page.
type ListInvitationsInput struct {
	ClassID   string
	ActorID   string
	ActorRole string
	Limit     int
	Offset    int
	Now       time.Time
}

// InvitationPage is one page of invitation metadata.
type InvitationPage struct {
	Items   []Invitation
	HasMore bool
}

// RevokeInvitationInput identifies one invitation in an assigned class.
type RevokeInvitationInput struct {
	ClassID      string
	InvitationID string
	ActorID      string
	Now          time.Time
}

// AcceptInvitationInput is one explicit student acceptance.
type AcceptInvitationInput struct {
	UserID    string
	TokenHash []byte
	Now       time.Time
}

// AcceptedInvitation is the safe enrollment result.
type AcceptedInvitation struct {
	ClassID         string
	ClassName       string
	EnrolledAt      time.Time
	AlreadyEnrolled bool
}

// AdminClass is a class administration projection.
type AdminClass struct {
	ID                 string
	Name               string
	ActiveStudentCount int
	TACount            int
}

// AdminClassPage is one page of class administration data.
type AdminClassPage struct {
	Items   []AdminClass
	HasMore bool
}

// TAEntry is one current TA assignment. Verification is "verified" only for a
// real email proof; operator-provisioned TAs are reported as "operator".
type TAEntry struct {
	UserID       string
	Email        string
	DisplayName  string
	AssignedAt   time.Time
	Verification string
}

// TAPage is one page of TA assignments.
type TAPage struct {
	Items   []TAEntry
	HasMore bool
}

// AssignTAInput is one administrator promotion/assignment request.
type AssignTAInput struct {
	ClassID string
	Email   string
	ActorID string
	Now     time.Time
}

// TAAssignment is the stable success projection.
type TAAssignment struct {
	UserID     string
	ClassID    string
	AssignedAt time.Time
	Created    bool
}

// RemoveTAInput ends one class assignment.
type RemoveTAInput struct {
	ClassID string
	UserID  string
	ActorID string
	Now     time.Time
}

// TARemoval is the stable removal projection.
type TARemoval struct {
	UserID    string
	ClassID   string
	RemovedAt time.Time
}

// InvitationStore extends the registration boundary with class invitations
// and administrator TA assignment. Authorization is rechecked inside each
// transaction before any replay or write.
type InvitationStore interface {
	Store
	ClassForTA(ctx context.Context, classID, actorID string) (string, error)
	CreateInvitation(ctx context.Context, in CreateInvitationInput) (Invitation, bool, error)
	ListInvitations(ctx context.Context, in ListInvitationsInput) (InvitationPage, error)
	RevokeInvitation(ctx context.Context, in RevokeInvitationInput) (Invitation, error)
	AcceptInvitation(ctx context.Context, in AcceptInvitationInput) (AcceptedInvitation, error)
	ListAdminClasses(ctx context.Context, limit, offset int) (AdminClassPage, error)
	ListTAs(ctx context.Context, classID string, limit, offset int) (TAPage, error)
	AssignTA(ctx context.Context, in AssignTAInput) (TAAssignment, error)
	RemoveTA(ctx context.Context, in RemoveTAInput) (TARemoval, error)
	FindOnboardingReplay(ctx context.Context, actorID, operation, resource, key string) (ReplayRecord, bool, error)
	SaveOnboardingReplay(ctx context.Context, record ReplayRecord) error
}

// AtomicReplayStore executes a keyed onboarding mutation and its replay
// lookup/insert inside a single serialized database transaction.
type AtomicReplayStore interface {
	WithOnboardingReplay(
		ctx context.Context,
		actorID, operation, resource, key, fingerprint string,
		mutate func(ctx context.Context) (int, []byte, error),
	) (ReplayRecord, error)
}

// ReplayRecord is one durable keyed onboarding response.
type ReplayRecord struct {
	ActorID     string
	Operation   string
	Resource    string
	Key         string
	Fingerprint string
	Status      int
	Body        []byte
}

// ErrReplayMismatch means the same key was reused with different content.
var ErrReplayMismatch = errors.New("onboarding: idempotency key content mismatch")

// RejectionReason maps a rejection to its documented extension value.
func (e AssignmentRejection) SafeReason() string {
	switch e.Reason {
	case "not-found", "unverified", "student-history", "not-a-student", "admin-target":
		return e.Reason
	default:
		return "not-found"
	}
}

func (e AssignmentRejection) String() string {
	return fmt.Sprintf("ta assignment rejected: %s", e.SafeReason())
}
