package server

// AGO2 is the chunked encrypted .ago format: an archive is encrypted and decrypted without holding it in memory.
//
//	header: "AGO2" + KDF byte + 16-byte salt + 7-byte nonce prefix
//	body:   chunks of at most 1 MiB plaintext, each sealed with AES-256-GCM
//	nonce:  prefix + big-endian uint32 chunk counter + last-chunk flag
//
// The header is the additional data of every chunk. Counter and flag make a cut-off, reordered, repeated or
// extended archive fail authentication. "AGOE" archives stay readable through decryptAGOReader.

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"os"

	"aurago/internal/fileutil"
)

const (
	ago2Magic           = "AGO2"
	ago2NoncePrefixSize = 7
	ago2HeaderSize      = len(ago2Magic) + 1 + agoSaltSize + ago2NoncePrefixSize
	ago2ChunkSize       = 1 << 20
	ago2TagSize         = 16
)

// errAGODecrypt marks a wrong password or a damaged archive, as opposed to a local read or write failure.
var errAGODecrypt = errors.New("decryption failed (wrong password?)")

// agoEncryptedSize is the exact length agoEncryptStream writes for size bytes of plaintext.
func agoEncryptedSize(size int64) int64 {
	chunks := max(1, (size+ago2ChunkSize-1)/ago2ChunkSize)
	return int64(ago2HeaderSize) + size + chunks*ago2TagSize
}

func ago2Cipher(header []byte, password string) (cipher.AEAD, error) {
	salt := header[len(ago2Magic)+1 : len(ago2Magic)+1+agoSaltSize]
	block, err := aes.NewCipher(deriveBackupKey(password, salt))
	if err != nil {
		return nil, fmt.Errorf("create backup cipher: %w", err)
	}
	return cipher.NewGCM(block)
}

func ago2Nonce(header []byte, counter uint32, last bool) []byte {
	nonce := make([]byte, 0, 12)
	nonce = append(nonce, header[ago2HeaderSize-ago2NoncePrefixSize:]...)
	nonce = binary.BigEndian.AppendUint32(nonce, counter)
	if last {
		return append(nonce, 1)
	}
	return append(nonce, 0)
}

// agoEncryptStream writes r to w as an AGO2 archive.
func agoEncryptStream(w io.Writer, r io.Reader, password string) error {
	header := make([]byte, ago2HeaderSize)
	copy(header, ago2Magic)
	header[len(ago2Magic)] = agoKDFArgon2ID
	if _, err := rand.Read(header[len(ago2Magic)+1:]); err != nil {
		return fmt.Errorf("create backup salt: %w", err)
	}
	gcm, err := ago2Cipher(header, password)
	if err != nil {
		return err
	}
	if _, err := w.Write(header); err != nil {
		return fmt.Errorf("write backup header: %w", err)
	}
	// One byte beyond the chunk tells whether this chunk is the last one.
	plain := make([]byte, ago2ChunkSize+1)
	sealed := make([]byte, 0, ago2ChunkSize+ago2TagSize)
	have := 0
	for counter := uint32(0); ; counter++ {
		n, err := io.ReadFull(r, plain[have:])
		have += n
		if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
			return fmt.Errorf("read backup archive: %w", err)
		}
		last := have <= ago2ChunkSize
		size := min(have, ago2ChunkSize)
		sealed = gcm.Seal(sealed[:0], ago2Nonce(header, counter, last), plain[:size], header)
		if _, err := w.Write(sealed); err != nil {
			return fmt.Errorf("write encrypted backup: %w", err)
		}
		if last {
			return nil
		}
		plain[0], have = plain[ago2ChunkSize], 1
	}
}

// agoDecryptToFile decrypts an AGO2 archive of size bytes into a private temporary file in dir. The caller closes
// and removes the file; on error nothing stays behind.
func agoDecryptToFile(r io.ReaderAt, size int64, password, dir string) (_ *os.File, err error) {
	const record = ago2ChunkSize + ago2TagSize
	body := size - int64(ago2HeaderSize)
	if body < ago2TagSize || size > agoMaxUploadSize {
		return nil, fmt.Errorf("%w: invalid encrypted .ago file size", errAGODecrypt)
	}
	header := make([]byte, ago2HeaderSize)
	if _, err := r.ReadAt(header, 0); err != nil && !errors.Is(err, io.EOF) {
		return nil, fmt.Errorf("read backup header: %w", err)
	}
	if string(header[:len(ago2Magic)]) != ago2Magic || header[len(ago2Magic)] != agoKDFArgon2ID {
		return nil, fmt.Errorf("%w: unsupported encrypted .ago header", errAGODecrypt)
	}
	gcm, err := ago2Cipher(header, password)
	if err != nil {
		return nil, err
	}
	out, err := os.CreateTemp(dir, "decrypted-*.zip")
	if err != nil {
		return nil, fmt.Errorf("create decrypted backup file: %w", err)
	}
	defer func() {
		if err != nil {
			out.Close()
			os.Remove(out.Name())
		}
	}()
	if err := fileutil.RestrictToOwner(out.Name()); err != nil {
		return nil, fmt.Errorf("protect decrypted backup file: %w", err)
	}
	sealed := make([]byte, record)
	plain := make([]byte, 0, ago2ChunkSize)
	chunks := (body + record - 1) / record
	for i := int64(0); i < chunks; i++ {
		offset := i * record
		chunk := sealed
		if rest := body - offset; rest < int64(record) {
			chunk = sealed[:rest]
		}
		if n, err := r.ReadAt(chunk, int64(ago2HeaderSize)+offset); n != len(chunk) {
			return nil, fmt.Errorf("read encrypted backup: %w", err)
		}
		plain, err = gcm.Open(plain[:0], ago2Nonce(header, uint32(i), i == chunks-1), chunk, header)
		if err != nil {
			return nil, fmt.Errorf("%w: chunk %d: %w", errAGODecrypt, i, err)
		}
		if _, err := out.Write(plain); err != nil {
			return nil, fmt.Errorf("write decrypted backup: %w", err)
		}
	}
	return out, nil
}
