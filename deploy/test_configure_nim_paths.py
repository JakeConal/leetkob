"""Check the private input boundary with temporary files only."""

import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("configure_nim_paths", Path(__file__).with_name("configure-nim.py"))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class PrivateFileTest(unittest.TestCase):
    def test_arbitrary_cli_path_rejected_before_azure(self):
        with patch.object(setup, "az_command", side_effect=AssertionError("Azure reached")), \
                patch("sys.argv", ["configure-nim.py", "--env-file", "../unexpected"]):
            with self.assertRaises(SystemExit) as caught:
                setup.main()
            self.assertEqual(caught.exception.code, 2)

    def test_only_private_regular_file_is_accepted(self):
        with tempfile.TemporaryDirectory() as temporary, patch.object(Path, "home", return_value=Path(temporary)):
            folder = Path(temporary) / ".config" / "leetkob"
            folder.mkdir(parents=True)
            path = folder / ".env"
            path.write_text("synthetic")
            path.chmod(0o644)
            with self.assertRaises(RuntimeError):
                setup.private_env_path()
            path.chmod(0o600)
            self.assertEqual(setup.private_env_path(), path)
            path.unlink()
            path.symlink_to(folder / "elsewhere")
            with self.assertRaises(RuntimeError):
                setup.private_env_path()
