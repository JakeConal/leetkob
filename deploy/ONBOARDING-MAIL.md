# Verified-onboarding mail on Azure

This is an **opt-in** layer for `/onboarding/register` and class invitations.
The base Compose stack remains model- and mail-off unless the operator first
configures the key/SMTP files and starts the onboarding overlay. Without the
key, the API fails closed with `503`; it does not send plaintext or silently
drop an accepted message.

## Provision private mail material

Use the prepared WSL workstation and a trusted interactive terminal after PR #84
is reviewed and merged. The helper:

- prompts for the SMTP password without echo (and the SMTP username without
  echo); it never accepts either as a command-line argument;
- generates a 32-byte outbox-encryption key and a random database-role password;
- obtains a temporary RSA-3072 public key from the VM and sends only
  RSA-OAEP/SHA-256 ciphertext through Azure Run Command;
- installs the API/outbox key, mail-only database URL, SMTP username and SMTP
  password as files owned by uid/gid `65534`, mode `0400`;
- creates/reuses `leetkob_mail`, applies the additive least-privilege
  `db/003_mail_permissions.sql` grants, and writes non-secret SMTP routing
  settings to `/etc/leetkob/onboarding-mail.env` mode `0600`.

The helper does **not** print or install an SMTP credential into shell history,
the deployment `.env`, a container environment variable, Git, or Azure script
text. Its success output contains only a completion marker and file metadata.
The temporary transport key and temporary installation directory are removed.
The only content returned from Azure is the encrypted transport public key and
sanitized success metadata.

```bash
python3 deploy/configure-onboarding-mail.py
```

The SMTP host, port, sender address, TLS mode and SMTP username are entered
interactively as settings. Choose a provider that permits application SMTP with
verified sender identity. STARTTLS is the default and certificate validation
is mandatory; implicit TLS is available when the provider requires it.
The application database defaults to `leetkob`; use `--database` if the deployed
database has a different name. The existing database-owner role defaults to
`leetkob`; use `--postgres-admin-user` only if that non-secret role name differs.
Do not paste any credentials into chat.

The setup uses `leetkob_mail`, a restricted login with grants only on the
encrypted outbox and delivery-attempt records. It cannot read users,
invitations, submissions, findings, decisions, publications or grades. The API
continues to use its existing `DATABASE_URL`; only the mail dispatcher receives
the secret-mounted URL for this restricted account.

## Activate and update

After the reviewed application image has been built from the merged `main`
revision, start/update the live services with all three Compose files:

```bash
cd /opt/leetkob
docker compose --env-file /etc/leetkob/deploy.env \
  -f deploy/docker-compose.yml \
  -f deploy/docker-compose.model.yml \
  -f deploy/docker-compose.onboarding.yml \
  up -d --build --wait
```

The overlay mounts the same outbox key to the trusted API and mail dispatcher,
and mounts SMTP credentials/database URL only into the dispatcher. It does not
give these secrets to the worker, compiler, analyzer, web container, or
student code. Keep the onboarding overlay on subsequent recreations; omitting it
stops mail delivery and the API returns `503` for new registration/invitation
requests. Preserve PostgreSQL and Caddy volumes.

Verify readiness with container health and non-secret dispatcher logs, then use
an authorized synthetic account and an operator-approved test recipient to
confirm SMTP acceptance. `accepted` means the SMTP server accepted the message,
not that the recipient's inbox received it. Never send live student mail as a
deployment smoke test.

Offline transfer tests use synthetic credentials and a disposable local RSA key:

```bash
python3 -m unittest discover -s deploy -p 'test_configure_onboarding_mail.py' -v
```
