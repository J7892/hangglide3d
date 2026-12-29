// Loader & cache for pre-baked real-world topography + satellite imagery site packs

const siteCache = new Map();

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
  if (siteCache.has(siteId)) return siteCache.get(siteId);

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

  const packed = {
    id: siteId,
    meta,
    size,
    heightGrid,
    worldSpan: meta.worldSpan || 3200,
    satelliteUrl: `${base}/satellite.jpg`,
  };
  siteCache.set(siteId, packed);
  return packed;
}

export function getCachedRealSite(siteId) {
  return siteCache.get(siteId) || null;
}
