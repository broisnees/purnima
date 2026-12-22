// Takes one "photo" of the night sky for the moon screensaver out of NASA's Deep Star Maps, which are
// flat all-sky maps in galactic coordinates. Recipe and credit: scripts/assets/moon-lroc.txt.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

enum { SIZE = 2048, GLOW_W = 4096, STAR_W = 8192 };

// Where the camera points (galactic degrees), how it is rolled, how wide it sees, and the exposure of
// the Milky Way and of the stars. The band runs corner to corner so both orientations cut across it.
static const double LON = 12, LAT = -4, ROLL = -50, FIELD = 78, GLOW = .26, STARS = 1.5;

// Planar G, B, R floats, linear light, twice as wide as high.
static float *load(const char *path, int w) {
  size_t n = (size_t)w * (w / 2) * 3;
  float *data = malloc(n * sizeof(float));
  FILE *f = fopen(path, "rb");
  if (!f || !data || fread(data, sizeof(float), n, f) != n) {
    fprintf(stderr, "cannot read %s\n", path);
    exit(1);
  }
  fclose(f);
  return data;
}

static double sample(const float *map, int w, int plane, double u, double v) {
  int h = w / 2, x0 = floor(u * w - .5), y0 = floor(v * h - .5);
  double fx = u * w - .5 - x0, fy = v * h - .5 - y0, sum = 0;
  for (int j = 0; j < 2; j++)
    for (int i = 0; i < 2; i++) {
      int x = ((x0 + i) % w + w) % w, y = y0 + j < 0 ? 0 : y0 + j >= h ? h - 1 : y0 + j;
      sum += map[((size_t)plane * h + y) * w + x] * (i ? fx : 1 - fx) * (j ? fy : 1 - fy);
    }
  return sum;
}

int main(int argc, char **argv) {
  if (argc != 4) return fprintf(stderr, "usage: moon-sky milkyway.raw stars.raw out.rgb\n"), 1;
  const float *glow = load(argv[1], GLOW_W), *stars = load(argv[2], STAR_W);
  FILE *out = fopen(argv[3], "wb");
  if (!out) return 1;
  const double deg = M_PI / 180, wide = 2 * tan(FIELD * deg / 4), cr = cos(ROLL * deg), sr = sin(ROLL * deg);
  const int plane[3] = {2, 0, 1};
  // The moon's own light is neutral, so the band's brown is cooled a little to sit with it.
  const double balance[3] = {.9, .97, 1.14};
  srand(1);
  for (int j = 0; j < SIZE; j++)
    for (int i = 0; i < SIZE; i++) {
      double px = (i + .5) / SIZE * 2 - 1, py = 1 - (j + .5) / SIZE * 2;
      double x = (px * cr - py * sr) * wide, y = (px * sr + py * cr) * wide;
      // Stereographic, so stars stay round out to the corners.
      double k = 1 / (1 + (x * x + y * y) / 4), dx = x * k, dy = y * k, dz = 2 * k - 1;
      double lat = asin(dy * cos(LAT * deg) + dz * sin(LAT * deg));
      double lon = LON * deg - atan2(dx, dz * cos(LAT * deg) - dy * sin(LAT * deg));
      double u = .5 - lon / (2 * M_PI), v = .5 - lat / M_PI, light[3], grey = 0;
      u -= floor(u);
      for (int c = 0; c < 3; c++) {
        light[c] = GLOW * pow(sample(glow, GLOW_W, plane[c], u, v), 1.25) * balance[c];
        grey += light[c] / 3;
      }
      for (int c = 0; c < 3; c++) {
        double lin = grey + (light[c] - grey) * .8 + STARS * sample(stars, STAR_W, plane[c], u, v);
        lin = 1 - exp(-lin);
        double srgb = lin <= .0031308 ? lin * 12.92 : 1.055 * pow(lin, 1 / 2.4) - .055;
        // Random rounding: without it the dark gradients show steps.
        double byte = srgb * 255 + (double)rand() / RAND_MAX;
        fputc(byte > 255 ? 255 : (int)byte, out);
      }
    }
  return fclose(out);
}
