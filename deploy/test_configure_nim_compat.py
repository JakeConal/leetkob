"""Exercise CLI selection with a temporary home and no network or real token."""

from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from .test_configure_nim_paths import setup
else:
    from test_configure_nim_paths import setup


class EnvFileCompatibilityTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        home = Path(temporary.name)
        self.path = home / ".config" / "leetkob" / ".env"
        self.path.parent.mkdir(parents=True)
        self.path.touch(mode=0o600)
        mock_home = patch.object(Path, "home", return_value=home)
        mock_home.start()
        self.addCleanup(mock_home.stop)

    def test_flag_and_explicit_path_select_the_same_private_file(self):
        for args in (["--env-file"], ["--env-file", str(self.path)], [f"--env-file={self.path}"]):
            with self.subTest(args=args), patch("sys.argv", ["configure-nim.py", *args, "--provider", "deepseek"]), \
                    patch.object(setup, "az_command", return_value=["mock"]), patch.object(setup, "verify_az"), \
                    patch.object(setup.shutil, "which", return_value="mock"), \
                    patch.object(setup, "read_token", side_effect=RuntimeError("stop before reading")) as read:
                with self.assertRaisesRegex(RuntimeError, "stop before reading"):
                    setup.main()
                read.assert_called_once_with(self.path, "deepseek")

    def test_other_paths_including_aliases_fail_before_azure(self):
        alias = self.path.with_name("alias")
        alias.symlink_to(self.path)
        for value in (str(alias), str(self.path) + ".bak", ".env", str(self.path.parent / ".." / "leetkob" / ".env"), ""):
            with self.subTest(value=value), patch("sys.argv", ["configure-nim.py", "--env-file", value]), \
                    patch.object(setup, "az_command", side_effect=AssertionError("Azure reached")), \
                    redirect_stderr(StringIO()):
                with self.assertRaises(SystemExit) as caught:
                    setup.main()
                self.assertEqual(caught.exception.code, 2)
