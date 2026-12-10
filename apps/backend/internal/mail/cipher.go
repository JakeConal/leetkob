package mail

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"strings"
)

// KeyBytes is the required AES-256 key size.
const KeyBytes = 32

var (
	ErrKeyInvalid = errors.New("mail: encryption key must be 32 bytes")
	ErrSealed     = errors.New("mail: message is not valid for this key")
)

// Cipher seals outbox payloads with AES-256-GCM. The key is held only by the
// trusted API/dispatcher processes and is never stored in the database.
type Cipher struct {
	key   []byte
	keyID string
}

// NewCipher validates and copies a 32-byte key and derives a short key ID.
func NewCipher(key []byte) (*Cipher, error) {
	if len(key) != KeyBytes {
		return nil, ErrKeyInvalid
	}
	sum := sha256.Sum256(key)
	copied := make([]byte, KeyBytes)
	copy(copied, key)
	return &Cipher{key: copied, keyID: fmt.Sprintf("%x", sum[:4])}, nil
}

// LoadKeyFile reads a key file containing exactly 32 raw bytes or a standard
// or raw URL-safe base64 encoding of 32 bytes. It does not print the path
// contents or key.
func LoadKeyFile(path string) (*Cipher, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("mail: read key file: %w", err)
	}
	if len(raw) == KeyBytes {
		return NewCipher(raw)
	}
	trimmed := strings.TrimSpace(string(raw))
	for _, enc := range []*base64.Encoding{base64.StdEncoding, base64.RawURLEncoding} {
		if decoded, decodeErr := enc.DecodeString(trimmed); decodeErr == nil && len(decoded) == KeyBytes {
			return NewCipher(decoded)
		}
	}
	return NewCipher([]byte(trimmed))
}

// KeyID identifies the key that sealed a payload so a future rotation can
// retain old keys while new messages use the current one.
func (c *Cipher) KeyID() string { return c.keyID }

// Seal encrypts one payload with a fresh nonce.
func (c *Cipher) Seal(plaintext []byte) (keyID string, nonce, ciphertext []byte, err error) {
	block, err := aes.NewCipher(c.key)
	if err != nil {
		return "", nil, nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return "", nil, nil, err
	}
	nonce = make([]byte, aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", nil, nil, err
	}
	return c.keyID, nonce, aead.Seal(nil, nonce, plaintext, []byte(c.keyID)), nil
}

// Open decrypts a payload and fails closed if the key or ciphertext differs.
func (c *Cipher) Open(keyID string, nonce, ciphertext []byte) ([]byte, error) {
	if keyID != c.keyID {
		return nil, ErrSealed
	}
	block, err := aes.NewCipher(c.key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	plain, err := aead.Open(nil, nonce, ciphertext, []byte(c.keyID))
	if err != nil {
		return nil, ErrSealed
	}
	return plain, nil
}
