package env

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"slices"
	"strings"
	"sync"
)

// ErrConfig marks a missing or invalid variable. Its messages name the
// variable and never include its value, so they are safe to log.
var ErrConfig = errors.New("invalid configuration")

func configError(format string, args ...any) error {
	return fmt.Errorf("%w: "+format, append([]any{ErrConfig}, args...)...)
}

type Config struct {
	DatabaseURL          string
	NeonAuthBaseURL      string
	NeonAuthCookieSecret string
}

var Load = sync.OnceValues(func() (Config, error) {
	config := Config{
		DatabaseURL:          value("DATABASE_URL"),
		NeonAuthBaseURL:      strings.TrimRight(value("NEON_AUTH_BASE_URL"), "/"),
		NeonAuthCookieSecret: value("NEON_AUTH_COOKIE_SECRET"),
	}
	if err := requireURL("DATABASE_URL", config.DatabaseURL, "postgres", "postgresql"); err != nil {
		return Config{}, err
	}
	if err := requireURL("NEON_AUTH_BASE_URL", config.NeonAuthBaseURL, "https"); err != nil {
		return Config{}, err
	}
	if len(config.NeonAuthCookieSecret) < 32 {
		return Config{}, configError("NEON_AUTH_COOKIE_SECRET must be at least 32 characters")
	}
	return config, nil
})

type StorageConfig struct {
	Endpoint        string
	Region          string
	AccessKeyID     string
	SecretAccessKey string
	Bucket          string
}

var LoadStorage = sync.OnceValues(func() (StorageConfig, error) {
	config := StorageConfig{
		Endpoint:        value("NEON_STORAGE_ENDPOINT"),
		Region:          value("NEON_STORAGE_REGION"),
		AccessKeyID:     value("NEON_STORAGE_ACCESS_KEY_ID"),
		SecretAccessKey: value("NEON_STORAGE_SECRET_ACCESS_KEY"),
		Bucket:          value("NEON_STORAGE_BUCKET"),
	}
	if err := requireURL("NEON_STORAGE_ENDPOINT", config.Endpoint, "https"); err != nil {
		return StorageConfig{}, err
	}
	for name, setting := range map[string]string{
		"NEON_STORAGE_REGION":            config.Region,
		"NEON_STORAGE_ACCESS_KEY_ID":     config.AccessKeyID,
		"NEON_STORAGE_SECRET_ACCESS_KEY": config.SecretAccessKey,
		"NEON_STORAGE_BUCKET":            config.Bucket,
	} {
		if setting == "" {
			return StorageConfig{}, configError("%s is required", name)
		}
	}
	if len(config.Bucket) > 255 {
		return StorageConfig{}, configError("NEON_STORAGE_BUCKET must be at most 255 characters")
	}
	return config, nil
})

func value(name string) string {
	return strings.TrimSpace(os.Getenv(name))
}

func requireURL(name, raw string, schemes ...string) error {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" {
		return configError("%s must be a URL", name)
	}
	if slices.Contains(schemes, parsed.Scheme) {
		return nil
	}
	return configError("%s must use %s", name, strings.Join(schemes, " or "))
}
