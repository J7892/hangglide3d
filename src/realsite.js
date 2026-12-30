// Loader & cache for pre-baked real-world topography + satellite imagery site packs

const MAX_CACHED_SITES = 2;
const siteCache = new Map();

function touchCache(siteId, packed) {
  siteCache.delete(siteId);
  siteCache.set(siteId, packed);
  while (siteCache.size > MAX_CACHED_SITES) {
    const oldestKey = siteCache.keys().next().value;
    const old = siteCache.get(oldestKey);
    if (old) {
      old.satelliteImage = null;
      old.buildings = null;
      old.buildingBoxes = null;
      old.heightGrid = null;
    }
    siteCache.delete(oldestKey);
  }
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

export async function loadRealSite(siteId) {
  if (siteCache.has(siteId)) {
    const hit = siteCache.get(siteId);
    touchCache(siteId, hit);
    return hit;
  }

  const base = `./assets/sites/${siteId}`;
  const [meta, hmImg] = await Promise.all([
    fetch(`${base}/meta.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load ${siteId} metadata`);
      return r.json();
    }),
    loadImage(`${base}/heightmap.png`),
  ]);

  const size = meta.size || hmImg.width;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(hmImg, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;

  const heightGrid = new Float32Array(size * size);
  const maxH = meta.worldMaxH || 215;
  for (let i = 0; i < size * size; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    heightGrid[i] = ((r * 256 + g) / 65535) * maxH;
  }

  let buildings = null;
  let buildingBoxes = null;
  let maxBuildingTopY = 0;
  if (meta.hasBuildings) {
    try {
      const bRes = await fetch(`${base}/buildings.json`);
      if (bRes.ok) {
        buildings = await bRes.json();
        buildingBoxes = [];
        for (const b of buildings) {
          if (!Array.isArray(b.p) || b.p.length < 3) continue;
          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          for (const pt of b.p) {
            if (pt[0] < minX) minX = pt[0];
            if (pt[0] > maxX) maxX = pt[0];
            if (pt[1] < minZ) minZ = pt[1];
            if (pt[1] > maxZ) maxZ = pt[1];
          }
          const topY = (b.y0 || 0) + (b.h || 10);
          if (topY > maxBuildingTopY) maxBuildingTopY = topY;
          buildingBoxes.push({ minX, maxX, minZ, maxZ, topY });
        }
      }
    } catch {
      // Non-fatal: site still renders terrain & landmark if buildings fail to load
    }
  }

  const satelliteUrl = `${base}/satellite.jpg`;
  const packed = {
    id: siteId,
    meta,
    size,
    heightGrid,
    worldSpan: meta.worldSpan || 3200,
    satelliteUrl,
    satelliteImage: null,
    buildings,
    buildingBoxes,
    maxBuildingTopY,
  };
  // Preload satellite image for 2D Mini XC Map backdrop (shares browser cache with Three.js texture)
  loadImage(satelliteUrl)
    .then((img) => {
      if (siteCache.get(siteId) === packed) packed.satelliteImage = img;
    })
    .catch(() => {});
  touchCache(siteId, packed);
  return packed;
}

export function getCachedRealSite(siteId) {
  return siteCache.get(siteId) || null;
}

/**
 * Convert 3D world (x, z) on a real site back into exact WGS84 (lat, lon) via inverse Web Mercator.
 */
export function worldToLatLon(x, z, meta) {
  if (!meta || typeof meta.tx0 !== 'number' || typeof meta.ty0 !== 'number') return null;
  const zLvl = meta.tileZoom || 12;
  const grid = meta.tileGrid || 4;
  const n = 2 ** zLvl;
  const span = meta.worldSpan || 21000;
  const u = x / span + 0.5;
  const v = z / span + 0.5;
  const fx = meta.tx0 + u * grid;
  const fy = meta.ty0 + v * grid;
  const lon = (fx / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * fy) / n)));
  const lat = (latRad * 180) / Math.PI;
  return { lat, lon };
}
