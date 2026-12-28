// Turns Natural Earth land (public domain) into a dot grid for the takeover map.
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoContains, geoNaturalEarth1 } from 'd3-geo';
const topo = JSON.parse(readFileSync('node_modules/world-atlas/land-110m.json'));
const land = feature(topo, topo.objects.land);
const W = 1000, H = 500, step = 9.5;
const proj = geoNaturalEarth1().fitExtent([[0, 0], [W, H]], { type: 'Sphere' });
const out = [];
for (let y = step / 2, row = 0; y < H; y += step * 0.87, row++) for (let x = row % 2 ? step : step / 2; x < W; x += step) {
  const ll = proj.invert([x, y]); if (!ll || ll[1] < -58 || Math.abs(ll[0]) > 180) continue;
  if (geoContains(land, ll)) out.push(Math.round(x), Math.round(y));
}
writeFileSync('src/land.json', JSON.stringify(out)); console.log(out.length / 2, 'dots');
