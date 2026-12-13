// Package env reads the server configuration that Go route handlers share with
// lib/env.ts. Go handlers read the process environment directly: Next.js does
// not inline next.config values into them.
package env

import (
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
)

type Config struct {
	DatabaseURL          string
	NeonAuthBaseURL      string
	NeonAuthCookieSecret string
}

// Load validates the configuration once per process. Validation is lazy so a
// missing variable fails the requests that need it instead of server startup.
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
		return Config{}, fmt.Errorf("NEON_AUTH_COOKIE_SECRET must be at least 32 characters")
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

// LoadStorage validates the object storage settings, separately from Load so
// routes that never touch storage keep working without them.
var LoadStorage = sync.OnceValues(func() (StorageConfig, error) {
	config := StorageConfig{
		Endpoint:        value("AWS_ENDPOINT_URL_S3"),
		Region:          value("AWS_REGION"),
		AccessKeyID:     value("AWS_ACCESS_KEY_ID"),
		SecretAccessKey: value("AWS_SECRET_ACCESS_KEY"),
		Bucket:          value("NEON_STORAGE_BUCKET"),
	}
	if err := requireURL("AWS_ENDPOINT_URL_S3", config.Endpoint, "https"); err != nil {
		return StorageConfig{}, err
	}
	for name, setting := range map[string]string{
		"AWS_REGION":            config.Region,
		"AWS_ACCESS_KEY_ID":     config.AccessKeyID,
		"AWS_SECRET_ACCESS_KEY": config.SecretAccessKey,
		"NEON_STORAGE_BUCKET":   config.Bucket,
	} {
		if setting == "" {
			return StorageConfig{}, fmt.Errorf("%s is required", name)
		}
	}
	if len(config.Bucket) > 255 {
		return StorageConfig{}, fmt.Errorf("NEON_STORAGE_BUCKET must be at most 255 characters")
	}
	return config, nil
})

func value(name string) string {
	return strings.TrimSpace(os.Getenv(name))
}

func requireURL(name, raw string, schemes ...string) error {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" {
		return fmt.Errorf("%s must be a URL", name)
	}
	for _, scheme := range schemes {
		if parsed.Scheme == scheme {
			return nil
		}
	}
	return fmt.Errorf("%s must use %s", name, strings.Join(schemes, " or "))
}
