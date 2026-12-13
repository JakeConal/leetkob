package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"

	"github.com/JakeConal/leetkob/backend/internal/access"
)

const (
	privateFileName   = ".env.pa5-access.json"
	privateTempPrefix = ".env.pa5-access.json.tmp-"
	privateTempSuffix = ".tmp"
	privateFileSize   = 32 * 1024
)

// Keep the same private file across retries. Publish a fully written file
// before applying any database changes so it is recoverable after interruption.
func loadOrCreateAccessFile(path string) (access.PA5AccessFile, error) {
	if filepath.Base(path) != privateFileName {
		return access.PA5AccessFile{}, fmt.Errorf("credentials file must be named %s", privateFileName)
	}
	directory, err := os.Open(filepath.Dir(path))
	if err != nil {
		return access.PA5AccessFile{}, err
	}
	defer directory.Close()
	// Serialize cleanup and publication. Closing the directory (including on
	// process exit) releases the lock, so a retry cannot unlink an active writer.
	if err := syscall.Flock(int(directory.Fd()), syscall.LOCK_EX); err != nil {
		return access.PA5AccessFile{}, fmt.Errorf("lock private access directory: %w", err)
	}
	if err := removeAbandonedAccessTemps(directory); err != nil {
		return access.PA5AccessFile{}, fmt.Errorf("clean private access directory: %w", err)
	}
	file, err := readAccessFile(path)
	if errors.Is(err, os.ErrNotExist) {
		if err := createAccessFile(path, access.GeneratePA5Access()); err != nil && !errors.Is(err, os.ErrExist) {
			return access.PA5AccessFile{}, err
		}
		file, err = readAccessFile(path)
	}
	if err != nil {
		return access.PA5AccessFile{}, err
	}
	if err := directory.Sync(); err != nil {
		return access.PA5AccessFile{}, fmt.Errorf("sync private access directory: %w", err)
	}
	return file, nil
}

func removeAbandonedAccessTemps(directory *os.File) error {
	entries, err := directory.ReadDir(-1)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		rest, ok := strings.CutPrefix(entry.Name(), privateTempPrefix)
		if !ok || !entry.Type().IsRegular() {
			continue
		}
		suffix, ok := strings.CutSuffix(rest, privateTempSuffix)
		if !ok {
			continue
		}
		// os.CreateTemp replaces "*" with a decimal uint32. Leave backups alone.
		if _, err := strconv.ParseUint(suffix, 10, 32); err != nil {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if info.Mode().Perm() == 0o600 {
			if err := os.Remove(filepath.Join(directory.Name(), entry.Name())); err != nil {
				return err
			}
		}
	}
	return nil
}

func readAccessFile(path string) (access.PA5AccessFile, error) {
	var data access.PA5AccessFile
	stat, err := os.Lstat(path)
	if err != nil {
		return data, err
	}
	if !stat.Mode().IsRegular() || stat.Mode().Perm() != 0o600 {
		return data, errors.New("private access file must be a regular file with mode 0600")
	}
	file, err := os.Open(path)
	if err != nil {
		return data, err
	}
	defer file.Close()
	opened, err := file.Stat()
	if err != nil {
		return data, err
	}
	if !os.SameFile(stat, opened) || opened.Mode().Perm() != 0o600 || opened.Size() > privateFileSize {
		return data, errors.New("private access file changed or is too large")
	}
	decoder := json.NewDecoder(io.LimitReader(file, privateFileSize+1))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&data); err != nil {
		return access.PA5AccessFile{}, errors.New("private access file is malformed")
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return access.PA5AccessFile{}, errors.New("private access file is malformed")
	}
	return data, nil
}

func createAccessFile(path string, data access.PA5AccessFile) error {
	file, err := os.CreateTemp(filepath.Dir(path), privateTempPrefix+"*"+privateTempSuffix)
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	defer file.Close()
	if err := file.Chmod(0o600); err != nil {
		return err
	}
	if err := writeAccessFile(file, data); err != nil {
		return err
	}
	if err := file.Sync(); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Link(file.Name(), path)
}

func writeAccessFile(w io.Writer, data access.PA5AccessFile) error {
	encoder := json.NewEncoder(w)
	encoder.SetIndent("", "  ")
	if err := encoder.Encode(data); err != nil {
		return fmt.Errorf("could not write private access file: %w", err)
	}
	return nil
}
