package route

import (
	"net/http"
	"strconv"

	"github.com/Ret2Hell/geotagged-photos/internal/auth"
	"github.com/Ret2Hell/geotagged-photos/internal/httpjson"
	"github.com/Ret2Hell/geotagged-photos/internal/tiles"
)

func GET(w http.ResponseWriter, r *http.Request) {
	if _, ok := auth.ReadUser(w, r, "Sign in to view photographs."); !ok {
		return
	}
	tile, ok := parseTile(r)
	if !ok {
		httpjson.Error(w, http.StatusNotFound, "Tile not found.")
		return
	}
	body, err := cache.get(r.Context(), r.URL.Query().Get("v"), tile)
	if err != nil {
		httpjson.Fail(w, "[tiles] Tile failed", err, "The map tile could not be loaded.")
		return
	}
	w.Header().Set("Content-Type", "application/vnd.mapbox-vector-tile")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	w.Write(body)
}

func parseTile(r *http.Request) (tiles.Coordinates, bool) {
	z, zErr := strconv.Atoi(r.PathValue("z"))
	x, xErr := strconv.Atoi(r.PathValue("x"))
	y, yErr := strconv.Atoi(r.PathValue("y"))
	if zErr != nil || xErr != nil || yErr != nil || z < 0 || z > tiles.PointZoom || x < 0 || y < 0 {
		return tiles.Coordinates{}, false
	}
	if n := 1 << z; x >= n || y >= n {
		return tiles.Coordinates{}, false
	}
	return tiles.Coordinates{Z: z, X: x, Y: y}, true
}
