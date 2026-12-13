package main

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/JakeConal/leetkob/backend/internal/access"
)

func TestConcurrentAccessFileCreationRetainsSamePrivateCredentials(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, privateFileName)
	var files [2]access.PA5AccessFile
	for i := range files {
		t.Run("create or reuse", func(t *testing.T) {
			t.Parallel()
			var err error
			files[i], err = loadOrCreateAccessFile(path)
			if err != nil {
				t.Fatal(err)
			}
		})
	}
	t.Cleanup(func() {
		if !reflect.DeepEqual(files[0], files[1]) {
			t.Fatal("concurrent provisioners must use the same credentials")
		}
		plan, err := access.BuildPA5Plan(files[0])
		if err != nil {
			t.Fatal(err)
		}
		if len(plan.Accounts) != 85 || len(plan.Memberships) != 84 || len(plan.Classes) != 2 {
			t.Fatal("unexpected directory size")
		}
		entries, err := os.ReadDir(dir)
		if err != nil || len(entries) != 1 || entries[0].Name() != privateFileName {
			t.Fatal("expected only the private access file")
		}
		info, err := entries[0].Info()
		if err != nil || info.Mode().Perm() != 0o600 {
			t.Fatal("expected mode 0600")
		}
	})
}

func TestAccessFileRefusesSharedOrSymlinkedFiles(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, privateFileName)
	if err := os.WriteFile(path, []byte(`{}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(path, 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := loadOrCreateAccessFile(path); err == nil {
		t.Fatal("shared access file was accepted")
	}
	symlinkPath := filepath.Join(t.TempDir(), privateFileName)
	if err := os.Symlink(filepath.Join(dir, "missing"), symlinkPath); err != nil {
		t.Fatal(err)
	}
	if _, err := loadOrCreateAccessFile(symlinkPath); err == nil {
		t.Fatal("symlinked access file was accepted")
	}
	if info, err := os.Lstat(symlinkPath); err != nil || info.Mode()&os.ModeSymlink == 0 {
		t.Fatal("symlink was replaced")
	}
}
