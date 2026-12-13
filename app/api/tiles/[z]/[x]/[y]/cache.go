package route

import (
	"container/list"
	"context"
	"fmt"
	"sync"

	"github.com/Ret2Hell/geotagged-photos/internal/tiles"
	"golang.org/x/sync/singleflight"
)

// The map requests tiles with ?v=<tileCacheKey>, which changes whenever a
// photo is added, so a tile never changes for a given key. Tiles are the same
// for every signed-in user; the route checks the session before the cache.
const (
	maxCacheBytes  = 64 << 20
	maxVersionSize = 64
)

type tileCache struct {
	mu      sync.Mutex
	bytes   int
	order   *list.List // front is most recently used
	entries map[string]*list.Element
	loading singleflight.Group
}

type cacheEntry struct {
	key  string
	tile []byte
}

var cache = &tileCache{order: list.New(), entries: map[string]*list.Element{}}

// get returns the tile from the cache, or loads it once however many requests
// for it arrive together. Requests without a usable version are not cached.
func (c *tileCache) get(ctx context.Context, version string, t tiles.Coordinates) ([]byte, error) {
	if version == "" || len(version) > maxVersionSize {
		return tiles.Get(ctx, t)
	}
	key := fmt.Sprintf("%s|%d/%d/%d", version, t.Z, t.X, t.Y)
	if tile, ok := c.lookup(key); ok {
		return tile, nil
	}
	result, err, _ := c.loading.Do(key, func() (any, error) {
		tile, err := tiles.Get(context.WithoutCancel(ctx), t)
		if err == nil {
			c.store(key, tile)
		}
		return tile, err
	})
	if err != nil {
		return nil, err
	}
	return result.([]byte), nil
}

func (c *tileCache) lookup(key string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	element, ok := c.entries[key]
	if !ok {
		return nil, false
	}
	c.order.MoveToFront(element)
	return element.Value.(*cacheEntry).tile, true
}

func (c *tileCache) store(key string, tile []byte) {
	size := len(key) + len(tile)
	if size > maxCacheBytes {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if _, ok := c.entries[key]; ok {
		return
	}
	c.entries[key] = c.order.PushFront(&cacheEntry{key: key, tile: tile})
	c.bytes += size
	for c.bytes > maxCacheBytes {
		oldest := c.order.Back()
		entry := oldest.Value.(*cacheEntry)
		c.order.Remove(oldest)
		delete(c.entries, entry.key)
		c.bytes -= len(entry.key) + len(entry.tile)
	}
}
