# PA#3 deployment

**PA#6 operators** · Use the [PA#5 to PA#6 runbook](PA6.md) for backup, restore verification,
cutover and rollback. The current worker requires the external DeepSeek overlay last.

The public service is deployed on Azure in `jenkins_group`:
<https://leetkob-pa3-21ae08a0.southeastasia.cloudapp.azure.com/live>.
It first became reachable on November 28, before the updated November 29,
22:00 Asia/Saigon deadline. It must remain available until PA#4 marks.

- [Azure runbook](AZURE.md): host configuration, confirmed student-credit funding,
  estimated USD 42.91/month baseline, USD 50 notification budget, recovery and rollback.
- [Private NVIDIA NIM setup](NIM.md): operator-only credential installation and
  bounded live worker overlay. Never render Compose configuration with secrets.
- [Verified-onboarding mail setup](ONBOARDING-MAIL.md): operator-only SMTP
  provisioning and the opt-in mail-dispatcher Compose overlay.
- [Evidence index](../PA3.md): accounts, actual deployment checks and recording.

The base composition runs PostgreSQL, API, web and the trusted worker. Caddy
terminates public HTTPS. Images and toolchains are pinned; persistent volumes
retain database and TLS state. Only ports 80/443 are internet-facing.

The trusted worker alone receives the Docker socket. Compiler and analyzer
containers are created through the qualified controller with no network,
application environment, provider key, Docker socket or host binds. Task files
are copied into those containers; a same-path host work mount is unnecessary.
The real-model overlay adds a private token file only to the trusted worker.
It is active on the public VM and verified by the
[official live walkthrough](../docs/evidence/pa3-review/live-model/README.md).
When recreating the live worker, keep the release overlays and DeepSeek settings in the [documented order](PA6.md). The base file alone disables the model.

The onboarding UI/API can be deployed without mail, but registration and class
invitations return `503` until the operator configures the encrypted outbox key,
SMTP relay, and dedicated restricted mail database login. Do not expose those
credentials in chat, Git, screenshots or Azure command arguments.

Use the private runtime configuration at `/etc/leetkob/deploy.env` on the VM.
For a separate synthetic local deployment, copy `.env.example` into an ignored
private file and replace the example values. Provision the five synthetic
accounts once with `cmd/provision`; rerunning it never resets passwords or
creates a marking lab. Follow the Azure runbook for the actual commands.

Health checks report readiness; Docker restart policies recover stopped
processes. Persistent leases recover interrupted work after expiry. Keep database
volumes during updates; do not run `down -v` or automatically reverse migrations.
Budget notifications do not impose an automatic USD 50 cutoff. The student
subscription spending limit remains enabled; no pay-as-you-go upgrade is used.

## Worker database login

For a rollout approved by the deployment owner, start PostgreSQL and the API
and wait for the API to initialize its schema. In the application database,
apply [the worker grants](../apps/backend/db/002_worker_permissions.sql) with
the database administrator using `psql -v ON_ERROR_STOP=1`. The script is
safe to reapply and leaves application records intact.

From an interactive administrator `psql` session, use
`\password leetkob_worker` to set a separate password and then run
`ALTER ROLE leetkob_worker LOGIN;`. Set `WORKER_DATABASE_URL` in the private
Compose environment to the application database URL for this account on
`postgres:5432`, with the password URL-encoded. Keep the existing API URL.
The worker requires a dedicated login with no memberships or schema creation
rights. Older PostgreSQL databases where `PUBLIC` can create objects in the
`public` schema need an administrator to remove that shared privilege
before the worker can start.

Recreate the worker with the usual Compose files after setting the new
connection. Verify that it starts and processes ordinary judge and checker
jobs. The worker can only read the publication marker needed to stop late
finding writes. It has no write grant on decisions, replays, the publication
roster, grades, deductions or publication audit rows. The local launcher
sets up its own synthetic worker login automatically.
