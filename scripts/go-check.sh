#!/usr/bin/env bash
# Vets and tests the Go code. Route folders such as [id] are not valid import
# paths, so `go vet ./...` cannot load them: each is vetted from its files.
set -euo pipefail
cd "$(dirname "$0")/.."

go vet . ./internal/... ./cmd/...
find app -name '*.go' -printf '%h\0' | sort -zu | while IFS= read -r -d '' dir; do
    go vet "$dir"/*.go
done
go test ./internal/... ./cmd/...
