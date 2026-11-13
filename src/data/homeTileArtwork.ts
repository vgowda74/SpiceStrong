// Exact photo regions from the user's confirmed, clean home-screen reference.
// Viewer controls and the rasterized tile titles are excluded; labels stay native.
const source = require('@/assets/images/home-hub/reference-artwork.png');
const region = (x: number, y: number, width: number, height: number) => ({
  source, sourceWidth: 852, sourceHeight: 1846, x, y, width, height,
});
export const HOME_TILE_ARTWORK = {
  recipes: region(23, 193, 389, 295),
  eatOut: region(442, 193, 388, 295),
  tracker: region(23, 597, 389, 286),
  planner: region(442, 597, 388, 286),
  workouts: region(23, 995, 389, 283),
  scanLabel: region(442, 995, 388, 283),
  pantry: region(23, 1392, 389, 281),
  profile: region(442, 1392, 388, 281),
};
