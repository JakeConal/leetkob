// Package db holds the additive PostgreSQL initialization script for the
// PA#3 store. The postgres adapter applies InitSQL; callers do not need
// the process working directory to locate it.
package db

import _ "embed"

// InitSQL is the idempotent schema. Running it again creates nothing new
// and leaves existing rows in place.
//
//go:embed 001_init.sql
var InitSQL string

// WorkerPermissionsSQL is the operator-applied grant script for a dedicated
// worker login, kept separate from application schema initialization.
//
//go:embed 002_worker_permissions.sql
var WorkerPermissionsSQL string

// MailDispatcherSQL is the operator-applied least-privilege grant script for
// the mail dispatcher login.
//
//go:embed 003_mail_permissions.sql
var MailDispatcherSQL string
