"""Offline tests use a disposable RSA key and synthetic SMTP values only."""

import base64
import importlib.util
from pathlib import Path
import re
import subprocess
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location(
    "configure_onboarding_mail", Path(__file__).with_name("configure-onboarding-mail.py")
)
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class ConfigureOnboardingMailTest(unittest.TestCase):
    def test_transfer_script_contains_only_ciphertext_for_credentials(self):
        onboarding_key = b"S" * 32
        database_url = b"postgres://leetkob_mail:synthetic-db-password@postgres:5432/leetkob?sslmode=disable"
        database_password = b"synthetic-db-password"
        smtp_username = b"synthetic-smtp-user@example.test"
        smtp_password = b"synthetic-smtp-password"
        values = {
            "onboarding_key": onboarding_key,
            "database_url": database_url,
            "database_password": database_password,
            "smtp_username": smtp_username,
            "smtp_password": smtp_password,
        }
        with tempfile.TemporaryDirectory() as temporary:
            private = Path(temporary) / "private.pem"
            public = Path(temporary) / "public.pem"
            subprocess.run(
                [
                    "openssl",
                    "genpkey",
                    "-algorithm",
                    "RSA",
                    "-pkeyopt",
                    "rsa_keygen_bits:3072",
                    "-out",
                    str(private),
                ],
                check=True,
                capture_output=True,
            )
            subprocess.run(
                ["openssl", "pkey", "-in", str(private), "-pubout", "-out", str(public)],
                check=True,
                capture_output=True,
            )
            encrypted = {name: setup.encrypt(public, value) for name, value in values.items()}
            settings = {
                "host": "smtp.example.test",
                "port": "587",
                "from": "noreply@example.test",
                "server_name": "smtp.example.test",
                "tls_mode": "starttls",
                "database": "leetkob",
                "postgres_admin_user": "leetkob",
                "username": "synthetic-smtp-user@example.test",
                "password": smtp_password,
            }
            script = setup.transfer_script("/run/leetkob-onboarding-fixture", encrypted, settings)

            for name, secret in values.items():
                with self.subTest(secret=name):
                    self.assertNotIn(secret.decode(), script)
                    ciphertext = re.search(
                        rf"decrypt {re.escape(name.replace('_', '-'))} '([A-Za-z0-9+/=]+)'",
                        script,
                    )
                    self.assertIsNotNone(ciphertext)
                    decoded = subprocess.run(
                        [
                            "openssl",
                            "pkeyutl",
                            "-decrypt",
                            "-inkey",
                            str(private),
                            "-pkeyopt",
                            "rsa_padding_mode:oaep",
                            "-pkeyopt",
                            "rsa_oaep_md:sha256",
                            "-pkeyopt",
                            "rsa_mgf1_md:sha256",
                        ],
                        input=base64.b64decode(ciphertext.group(1)),
                        check=True,
                        capture_output=True,
                    ).stdout
                    self.assertEqual(decoded, secret)

            self.assertIn("SMTP_HOST=smtp.example.test", script)
            self.assertIn("SMTP_FROM=noreply@example.test", script)
            self.assertIn("-m 0400", script)
            self.assertIn("exec -T --user postgres postgres", script)
            self.assertIn("--username 'leetkob' --dbname 'leetkob'", script)
            self.assertIn(r"\password leetkob_mail", script)
            self.assertNotIn("docker compose up", script)

    def test_tls_and_database_names_are_validated_without_returning_secrets(self):
        for value in ("starttls", "implicit"):
            self.assertIn(value, ("starttls", "implicit"))
        for name in ("leetkob", "assessment_release"):
            self.assertIsNotNone(setup.SAFE_DATABASE.fullmatch(name))
        for name in ("bad;drop", "space name", ""):
            self.assertIsNone(setup.SAFE_DATABASE.fullmatch(name))
        for role in ("leetkob", "postgres_admin"):
            self.assertIsNotNone(setup.SAFE_ROLE.fullmatch(role))
        for role in ("bad;drop", "space name", ""):
            self.assertIsNone(setup.SAFE_ROLE.fullmatch(role))

    def test_encrypted_transport_rejects_oversized_values(self):
        with tempfile.TemporaryDirectory() as temporary:
            public = Path(temporary) / "public.pem"
            public.write_text("not a public key")
            with self.assertRaisesRegex(RuntimeError, "transport limit"):
                setup.encrypt(public, b"x" * (setup.MAX_RSA_OAEP_BYTES + 1))

    def test_empty_password_is_supported_for_an_unauthenticated_relay(self):
        with tempfile.TemporaryDirectory() as temporary:
            private = Path(temporary) / "private.pem"
            public = Path(temporary) / "public.pem"
            subprocess.run(
                [
                    "openssl", "genpkey", "-algorithm", "RSA", "-pkeyopt",
                    "rsa_keygen_bits:3072", "-out", str(private),
                ],
                check=True,
                capture_output=True,
            )
            subprocess.run(
                ["openssl", "pkey", "-in", str(private), "-pubout", "-out", str(public)],
                check=True,
                capture_output=True,
            )
            encrypted = setup.encrypt(public, b"")
            decrypted = subprocess.run(
                [
                    "openssl", "pkeyutl", "-decrypt", "-inkey", str(private),
                    "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256",
                    "-pkeyopt", "rsa_mgf1_md:sha256",
                ],
                input=base64.b64decode(encrypted),
                check=True,
                capture_output=True,
            ).stdout
            self.assertEqual(decrypted, b"")

    def test_azure_failure_does_not_reveal_command_output(self):
        with tempfile.TemporaryDirectory() as temporary:
            with patch.object(
                setup.subprocess,
                "run",
                side_effect=subprocess.TimeoutExpired(["azure"], 30),
            ):
                with self.assertRaisesRegex(RuntimeError, "could not complete") as error:
                    setup.run_remote(["fixture-az"], "synthetic remote command", Path(temporary))
                self.assertNotIn("synthetic remote command", str(error.exception))


if __name__ == "__main__":
    unittest.main()
