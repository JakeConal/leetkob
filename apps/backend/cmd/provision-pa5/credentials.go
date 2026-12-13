package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/JakeConal/leetkob/backend/internal/access"
)

const (
	privateFileName = ".env.pa5-access.json"
	privateFileSize = 32 * 1024
)

// Keep the same private file across retries. Publish a fully written file
// before applying any database changes so it is recoverable after interruption.
func loadOrCreateAccessFile(path string) (access.PA5AccessFile, error) {
	if filepath.Base(path) != privateFileName {
		return access.PA5AccessFile{}, fmt.Errorf("credentials file must be named %s", privateFileName)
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
	directory, err := os.Open(filepath.Dir(path))
	if err != nil {
		return access.PA5AccessFile{}, err
	}
	defer directory.Close()
	if err := directory.Sync(); err != nil {
		return access.PA5AccessFile{}, fmt.Errorf("sync private access directory: %w", err)
	}
	return file, nil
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
	file, err := os.CreateTemp(filepath.Dir(path), ".env.pa5-access-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	defer file.Close()
	if err := file.Chmod(0o600); err != nil {
		return err
	}
	encoder := json.NewEncoder(file)
	encoder.SetIndent("", "  ")
	if err := encoder.Encode(data); err != nil {
		return errors.New("could not write private access file")
	}
	if err := file.Sync(); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Link(file.Name(), path)
}
