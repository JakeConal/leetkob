// Package db holds the additive PostgreSQL initialization script for the
// PA#3 store. The postgres adapter applies InitSQL; callers do not need
// the process working directory to locate it.
package db

import _ "embed"

//go:embed 001_init.sql
var baseSQL string

//go:embed 004_appeals.sql
var appealsSQL string

//go:embed 005_telemetry.sql
var telemetrySQL string

//go:embed 006_operations.sql
var operationsSQL string

// InitSQL runs additive migrations under the same advisory lock.
// Role grants remain operator-controlled, separate from the application.
var InitSQL = baseSQL + "\n" + appealsSQL + "\n" + telemetrySQL + "\n" + operationsSQL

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
