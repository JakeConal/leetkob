#!/usr/bin/env python3
"""Provision onboarding mail secrets to the Azure VM without sending plaintext."""

import argparse
import base64
import getpass
import json
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import quote


SUBSCRIPTION = "21ae08a0-914e-4a23-9985-439f8ac51417"
RESOURCE_GROUP = "jenkins_group"
VM = "vm-leetkob-pa3"
MAX_RSA_OAEP_BYTES = 318  # RSA-3072 with SHA-256 OAEP.
SAFE_DATABASE = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,62}\Z")
SAFE_ROLE = re.compile(r"[A-Za-z_][A-Za-z0-9_]{0,62}\Z")
SAFE_HOST = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?\Z")
SAFE_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\Z")


def az_command():
    bundled = Path.home() / ".local/share/leetkob-tools/azure-cli/opt/az/bin/python3"
    if bundled.is_file():
        return [str(bundled), "-m", "azure.cli"]
    executable = shutil.which("az")
    if executable:
        return [executable]
    raise RuntimeError("Azure CLI is required; sign in to the hosting subscription first.")


def verify_az(command):
    message = "Azure CLI could not start. Check its Python interpreter and CLI installation."
    try:
        result = subprocess.run(
            command + ["version", "--output", "json", "--only-show-errors"],
            capture_output=True,
            text=True,
            check=False,
            timeout=30,
        )
    except (OSError, subprocess.TimeoutExpired):
        raise RuntimeError(message) from None
    if result.returncode:
        raise RuntimeError(message)


def run_remote(command, script, directory):
    script_path = directory / "command.sh"
    script_path.write_text(script)
    script_path.chmod(0o600)
    try:
        result = subprocess.run(
            command
            + [
                "vm",
                "run-command",
                "invoke",
                "--subscription",
                SUBSCRIPTION,
                "--resource-group",
                RESOURCE_GROUP,
                "--name",
                VM,
                "--command-id",
                "RunShellScript",
                "--scripts",
                "@" + str(script_path),
                "--query",
                "value[].message",
                "--output",
                "json",
                "--only-show-errors",
            ],
            capture_output=True,
            text=True,
            check=False,
            timeout=300,
        )
    except (OSError, subprocess.TimeoutExpired):
        raise RuntimeError("Azure Run Command could not complete.") from None
    if result.returncode:
        raise RuntimeError("Azure Run Command failed. Check account access and VM status in Azure.")
    try:
        return "\n".join(json.loads(result.stdout))
    except (ValueError, TypeError):
        raise RuntimeError("Azure returned an unexpected response.") from None


def require_tty():
    if not sys.stdin.isatty():
        raise RuntimeError("Use an interactive trusted terminal to configure SMTP.")


def ask_text(label, supplied):
    value = supplied if supplied is not None else input(label).strip()
    if not value or "\r" in value or "\n" in value:
        raise RuntimeError("A required SMTP setting is empty or invalid.")
    return value


def configuration(arguments):
    require_tty()
    host = ask_text("SMTP host: ", arguments.smtp_host)
    if not SAFE_HOST.fullmatch(host):
        raise RuntimeError("SMTP host must be a DNS hostname.")
    port = ask_text("SMTP port [587]: ", str(arguments.smtp_port) if arguments.smtp_port else None)
    if not port.isdecimal() or not 1 <= int(port) <= 65535:
        raise RuntimeError("SMTP port must be an integer from 1 to 65535.")
    sender = ask_text("Verified sender email address: ", arguments.smtp_from)
    if not SAFE_EMAIL.fullmatch(sender):
        raise RuntimeError("SMTP sender must be an email address.")
    server_name = ask_text("SMTP TLS server name (Enter to use SMTP host): ", arguments.smtp_server_name or host)
    if not SAFE_HOST.fullmatch(server_name):
        raise RuntimeError("SMTP TLS server name must be a DNS hostname.")
    tls_mode = ask_text("TLS mode [starttls/implicit]: ", arguments.smtp_tls_mode or "starttls").lower()
    if tls_mode not in {"starttls", "implicit"}:
        raise RuntimeError("SMTP TLS mode must be starttls or implicit.")
    database = ask_text("Application database name [leetkob]: ", arguments.database or "leetkob")
    if not SAFE_DATABASE.fullmatch(database):
        raise RuntimeError("Database name has an unsupported format.")
    admin_user = ask_text("Existing database-owner role [leetkob]: ", arguments.postgres_admin_user or "leetkob")
    if not SAFE_ROLE.fullmatch(admin_user):
        raise RuntimeError("Database-owner role has an unsupported format.")

    username = getpass.getpass("SMTP username (hidden; leave blank for unauthenticated relay): ")
    if "\r" in username or "\n" in username or len(username.encode()) > 250:
        raise RuntimeError("SMTP username is invalid.")
    password = ""
    if username:
        password = getpass.getpass("SMTP password (hidden): ")
        if not password or "\r" in password or "\n" in password:
            raise RuntimeError("Authenticated SMTP requires a single-line password.")
    return {
        "host": host,
        "port": port,
        "from": sender,
        "server_name": server_name,
        "tls_mode": tls_mode,
        "database": database,
        "postgres_admin_user": admin_user,
        "username": username,
        "password": password.encode(),
    }


def encrypt(public_path, value):
    if len(value) > MAX_RSA_OAEP_BYTES:
        raise RuntimeError("A configured mail value exceeds the encrypted transport limit.")
    result = subprocess.run(
        [
            "openssl",
            "pkeyutl",
            "-encrypt",
            "-pubin",
            "-inkey",
            str(public_path),
            "-pkeyopt",
            "rsa_padding_mode:oaep",
            "-pkeyopt",
            "rsa_oaep_md:sha256",
            "-pkeyopt",
            "rsa_mgf1_md:sha256",
        ],
        input=value,
        capture_output=True,
        check=False,
    )
    if result.returncode:
        raise RuntimeError("Mail secret encryption failed; no secret was sent to Azure.")
    return base64.b64encode(result.stdout).decode("ascii")


def transfer_script(remote_directory, encrypted, settings):
    # These settings are SMTP routing metadata only. Passwords, the data key,
    # and both database credentials are represented only by RSA ciphertext.
    env_values = {
        "SMTP_HOST": settings["host"],
        "SMTP_PORT": settings["port"],
        "SMTP_FROM": settings["from"],
        "SMTP_SERVER_NAME": settings["server_name"],
        "SMTP_TLS_MODE": settings["tls_mode"],
    }
    env_lines = "\n".join(f"{key}={value}" for key, value in env_values.items())
    return f"""set -eu
umask 077
transfer_dir='{remote_directory}'
setup_dir=$(mktemp -d /etc/leetkob/.onboarding-setup-XXXXXXXX)
trap 'rm -rf -- "$transfer_dir" "$setup_dir"' EXIT
install -d -m 0700 /etc/leetkob
decrypt() {{
  name="$1"
  ciphertext="$2"
  printf '%s' "$ciphertext" | base64 -d > "$transfer_dir/$name.enc"
  openssl pkeyutl -decrypt -inkey "$transfer_dir/key.pem" \\
    -in "$transfer_dir/$name.enc" -out "$setup_dir/$name" \\
    -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 \\
    -pkeyopt rsa_mgf1_md:sha256
}}
decrypt onboarding-key '{encrypted["onboarding_key"]}'
decrypt database-url '{encrypted["database_url"]}'
decrypt database-password '{encrypted["database_password"]}'
decrypt smtp-username '{encrypted["smtp_username"]}'
decrypt smtp-password '{encrypted["smtp_password"]}'
test "$(wc -c < "$setup_dir/onboarding-key")" -eq 32
db_password=$(cat "$setup_dir/database-password")
case "$db_password" in
  ''|*[!A-Za-z0-9_-]*) exit 1 ;;
esac
{{
  printf '%s\\n' "DO \\$\\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'leetkob_mail') THEN EXECUTE 'CREATE ROLE leetkob_mail NOLOGIN'; END IF; END \\$\\$;"
  printf '%s\\n' 'ALTER ROLE leetkob_mail LOGIN;'
  printf '%s\\n' '\\password leetkob_mail' "$db_password" "$db_password"
}} | docker compose --env-file /etc/leetkob/deploy.env \\
  -f deploy/docker-compose.yml exec -T --user postgres postgres \\
  psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --username '{settings["postgres_admin_user"]}' --dbname '{settings["database"]}'
unset db_password
docker compose --env-file /etc/leetkob/deploy.env \\
  -f deploy/docker-compose.yml exec -T --user postgres postgres \\
  psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --username '{settings["postgres_admin_user"]}' --dbname '{settings["database"]}' \\
  < /opt/leetkob/apps/backend/db/003_mail_permissions.sql
cat > "$setup_dir/onboarding-mail.env" <<'ENV'
{env_lines}
ENV
install -o 65534 -g 65534 -m 0400 "$setup_dir/onboarding-key" /etc/leetkob/onboarding-mail.key
install -o 65534 -g 65534 -m 0400 "$setup_dir/database-url" /etc/leetkob/mail-database-url
install -o 65534 -g 65534 -m 0400 "$setup_dir/smtp-username" /etc/leetkob/smtp-username
install -o 65534 -g 65534 -m 0400 "$setup_dir/smtp-password" /etc/leetkob/smtp-password
install -o root -g root -m 0600 "$setup_dir/onboarding-mail.env" /etc/leetkob/onboarding-mail.env
printf 'LEETKOB_ONBOARDING_MAIL_READY\\n'
stat -c 'mode=%a owner=%u group=%g' /etc/leetkob/onboarding-mail.key \\
  /etc/leetkob/mail-database-url /etc/leetkob/smtp-username /etc/leetkob/smtp-password
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--smtp-host")
    parser.add_argument("--smtp-port", type=int)
    parser.add_argument("--smtp-from")
    parser.add_argument("--smtp-server-name")
    parser.add_argument("--smtp-tls-mode", choices=("starttls", "implicit"))
    parser.add_argument("--database", default="leetkob", help="Application database name (default: leetkob)")
    parser.add_argument(
        "--postgres-admin-user",
        default="leetkob",
        help="Existing database-owner role used by the deployment (default: leetkob)",
    )
    arguments = parser.parse_args()

    command = az_command()
    verify_az(command)
    if shutil.which("openssl") is None:
        raise RuntimeError("OpenSSL is required on this trusted computer.")
    settings = configuration(arguments)
    db_password = secrets.token_urlsafe(36)
    database_url = (
        "postgres://leetkob_mail:"
        + quote(db_password, safe="")
        + "@postgres:5432/"
        + quote(settings["database"], safe="")
        + "?sslmode=disable"
    )
    values = {
        "onboarding_key": secrets.token_bytes(32),
        "database_url": database_url.encode(),
        "database_password": db_password.encode(),
        "smtp_username": settings["username"].encode(),
        "smtp_password": settings["password"],
    }
    del db_password
    with tempfile.TemporaryDirectory(prefix="leetkob-onboarding-mail-") as temporary:
        directory = Path(temporary)
        response = run_remote(
            command,
            """set -eu
umask 077
transfer_dir=$(mktemp -d /run/leetkob-onboarding-XXXXXXXX)
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$transfer_dir/key.pem" 2>/dev/null
printf 'TRANSFER_DIR=%s\\n' "$transfer_dir"
openssl pkey -in "$transfer_dir/key.pem" -pubout
""",
            directory,
        )
        remote_directory = re.search(r"TRANSFER_DIR=(/run/leetkob-onboarding-[A-Za-z0-9]+)", response)
        public_key = re.search(r"-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----", response)
        if not remote_directory or not public_key:
            raise RuntimeError("Could not obtain the VM's temporary transport public key.")
        public_path = directory / "public.pem"
        public_path.write_text(public_key[0] + "\n")
        encrypted = {name: encrypt(public_path, value) for name, value in values.items()}
        del values
        remote = remote_directory[1]
        try:
            installed = run_remote(command, transfer_script(remote, encrypted, settings), directory)
            if "LEETKOB_ONBOARDING_MAIL_READY" not in installed:
                raise RuntimeError("Mail setup did not report success; check Azure Run Command status.")
        finally:
            # Safe and idempotent if the second command already removed it.
            run_remote(command, f"rm -rf -- '{remote}'", directory)
    print("Installed onboarding mail key, SMTP files and restricted mail database URL on vm-leetkob-pa3.")
    print("No mail was sent and no application service was started. Use the reviewed onboarding Compose overlay separately.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, ValueError) as error:
        print(
            "Onboarding mail setup failed: "
            + (str(error) if isinstance(error, RuntimeError) else "check local prerequisites and file access."),
            file=sys.stderr,
        )
        sys.exit(1)
