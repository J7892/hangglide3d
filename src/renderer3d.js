// Three.js 3D Scene Renderer: Sky, Desert Terrain, Pylons, Clouds, Thermals, Birds & Effects
import * as THREE from 'three';
import {
  CLIFF_Y,
  CLIFF_Z,
  WORLD_HALF_W,
  sampleLandingSurfaceHeight,
  sampleTerrainHeight,
  getWindAt,
} from './world.js';
import {
  createHangGliderCockpit,
  createParagliderCockpit,
  createThirdPersonWing,
} from './cockpit.js';

export class Renderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      logarithmicDepthBuffer: true,
      powerPreference: 'high-performance',
    });
    const maxDpr = window.matchMedia?.('(pointer: coarse)')?.matches ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.textureLoader = new THREE.TextureLoader();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 16 / 10, 0.35, 45000);
    this.camera.rotation.order = 'YXZ';

    this.cameraMode = 'fpv'; // 'fpv' | 'chase'
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.smoothedRoll = 0;
    this.smoothedPitch = 0;

    // Scene containers
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.dynamicGroup = new THREE.Group();
    this.scene.add(this.dynamicGroup);

    // Cockpit rigs live in world space aligned to the glider (independent of pilot head look-around)
    this.cockpitHolder = new THREE.Group();
    this.cockpitHolder.rotation.order = 'YXZ';
    this.scene.add(this.cockpitHolder);
    this.scene.add(this.camera);

    this.hangCockpit = createHangGliderCockpit();
    this.paraCockpit = createParagliderCockpit();
    this.cockpitHolder.add(this.hangCockpit.root);
    this.cockpitHolder.add(this.paraCockpit.root);
    this.paraCockpit.root.visible = false;

    // 3rd-person player wing (for chase cam) & opponent wing (for net_2p)
    this.playerThirdWing = null;
    this.playerThirdWingType = null;
    this.remoteWing = null;
    this.remoteWingType = null;

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0x9ec8e8, 0xc2613a, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff3d1, 1.55);
    this.sunLight.position.set(320, 480, -400);
    this.scene.add(this.sunLight);

    // Sky dome + sun disc (follows camera so long/high-altitude courses never clip sky)
    this.skyMat = this.createSkyMaterial();
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(38000, 24, 16), this.skyMat);
    this.scene.add(this.skyMesh);

    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(950, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff7d6, fog: false })
    );
    this.scene.add(this.sunDisc);
    this.sunUnitDir = new THREE.Vector3(0.3, 0.45, -0.84).normalize();

    // Dynamic visual registries
    this.cloudMeshes = new Map();
    this.thermalMeshes = new Map();
    this.birdMeshes = new Map();
    this.sinkMeshes = [];
    this.devilMeshes = [];
    this.ridgeWispMeshes = [];
    this.windSocks = [];
    this.pylonRings = [];
    this.ambientGliders = [];
    this.lightningMesh = null;
    this.impactPuffMeshes = [];
    this.splashRings = [];

    // Soft glider ground shadows (delta wing for hang glider, curved elliptical parafoil for paraglider)
    this.hangShadowGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -3.4),
      new THREE.Vector3(-5.4, 0, 1.8),
      new THREE.Vector3(0, 0, 0.7),
      new THREE.Vector3(0, 0, -3.4),
      new THREE.Vector3(0, 0, 0.7),
      new THREE.Vector3(5.4, 0, 1.8),
    ]);
    const paraPts = [];
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const t0 = -0.5 + i / segs;
      const t1 = -0.5 + (i + 1) / segs;
      const a0 = t0 * Math.PI * 0.62;
      const a1 = t1 * Math.PI * 0.62;
      const x0 = Math.sin(a0) * 5.4;
      const x1 = Math.sin(a1) * 5.4;
      const c0 = 2.4 - Math.abs(t0) * 1.9;
      const c1 = 2.4 - Math.abs(t1) * 1.9;
      const zL0 = -c0 * 0.55;
      const zT0 = c0 * 0.45;
      const zL1 = -c1 * 0.55;
      const zT1 = c1 * 0.45;
      paraPts.push(
        new THREE.Vector3(x0, 0, zL0),
        new THREE.Vector3(x1, 0, zL1),
        new THREE.Vector3(x1, 0, zT1),
        new THREE.Vector3(x0, 0, zL0),
        new THREE.Vector3(x1, 0, zT1),
        new THREE.Vector3(x0, 0, zT0)
      );
    }
    this.paraShadowGeo = new THREE.BufferGeometry().setFromPoints(paraPts);
    this.gliderShadowMat = new THREE.MeshBasicMaterial({
      color: 0x0b0d14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.gliderShadow = new THREE.Mesh(this.hangShadowGeo, this.gliderShadowMat);
    this.scene.add(this.gliderShadow);

    // Sparse, faint 3D air-mote wind streaks around the glider for high-speed sensation
    this.streakCount = 34;
    this.streakBox = 56;
    this.streakAnchors = [];
    const streakPositions = new Float32Array(this.streakCount * 6);
    for (let i = 0; i < this.streakCount; i++) {
      this.streakAnchors.push({
        ox: (Math.random() - 0.5) * this.streakBox,
        oy: (Math.random() - 0.5) * 32,
        oz: (Math.random() - 0.5) * this.streakBox,
      });
    }
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
    this.windStreakMat = new THREE.LineBasicMaterial({
      color: 0xf0f8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.windStreaks = new THREE.LineSegments(streakGeo, this.windStreakMat);
    this.windStreaks.frustumCulled = false;
    this.scene.add(this.windStreaks);

    this.resize();
  }

  createSkyMaterial() {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x1b3a8a) },
        horizonColor: { value: new THREE.Color(0x9ec8e8) },
        bottomColor: { value: new THREE.Color(0xc98b63) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = h >= 0.0
            ? mix(horizonColor, topColor, pow(h, 0.55))
            : mix(horizonColor, bottomColor, pow(-h, 0.45));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w <= 0 || h <= 0) return;

    const maxDpr = window.matchMedia?.('(pointer: coarse)')?.matches ? 1.5 : 2;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(w, h, false);
  }

  disposeObject(root) {
    if (!root) return;
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.map) m.map.dispose();
          if (m.alphaMap) m.alphaMap.dispose();
          if (m.emissiveMap) m.emissiveMap.dispose();
          m.dispose();
        }
      }
    });
  }

  clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      this.disposeObject(child);
    }
  }

  buildWorld(level) {
    this.clearGroup(this.worldGroup);
    this.clearGroup(this.dynamicGroup);
    this.cloudMeshes.clear();
    this.thermalMeshes.clear();
    this.birdMeshes.clear();
    this.sinkMeshes = [];
    this.devilMeshes = [];
    this.ridgeWispMeshes = [];
    this.windSocks = [];
    this.pylonRings = [];
    this.ambientGliders = [];
    this.impactPuffMeshes = [];
    this.splashRings = [];

    // Update sky, lighting & fog for course palette
    this.skyMat.uniforms.topColor.value.setHex(level.skyTop);
    this.skyMat.uniforms.horizonColor.value.setHex(level.skyHorizon);
    this.skyMat.uniforms.bottomColor.value.setHex(level.groundColor);
    this.scene.fog = new THREE.FogExp2(level.fogColor, level.realSite ? 0.000032 : 0.00046);
    const isGolden = level.timeOfDay === 'golden';
    this.hemiLight.color.setHex(isGolden ? 0xffd6ad : level.skyHorizon);
    this.hemiLight.groundColor.setHex(isGolden ? 0x9e7054 : level.groundColor);
    this.hemiLight.intensity = isGolden ? 1.08 : 0.85;
    this.sunLight.color.setHex(level.sunColor);
    this.sunLight.intensity = isGolden ? 2.15 : 1.55;

    // Warm late-afternoon western sun for luminous Golden Hour alpenglow vs high midday sun
    this.sunUnitDir = isGolden
      ? new THREE.Vector3(-0.74, 0.24, -0.62).normalize()
      : new THREE.Vector3(0.32, 0.44, -0.84).normalize();
    this.sunLight.position.copy(this.sunUnitDir).multiplyScalar(800);
    this.sunDisc.material.color.setHex(isGolden ? 0xffcf87 : 0xfff7d6);

    // 1. Procedural 3D Terrain Mesh (+ Pre-baked 3D City Skyline, Hero Landmark & Real-Site Water Plane)
    this.buildTerrainMesh(level);
    if (typeof level.realSite?.meta?.waterPlaneY === 'number') {
      const wy = level.realSite.meta.waterPlaneY;
      const isGolden = level.timeOfDay === 'golden';
      const waterGeo = new THREE.PlaneGeometry(70000, 70000);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        color: isGolden ? 0x1e4c68 : 0x1a5b82,
        roughness: 0.24,
        metalness: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
      });
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.y = wy;
      this.worldGroup.add(waterMesh);
    }
    if (level.realSite?.buildings) {
      this.buildCityBuildings(level);
    }
    if (level.realSite?.meta?.landmark) {
      this.buildLandmark(level.realSite.meta.landmark);
    }
    if (Array.isArray(level.realSite?.meta?.extraLandmarks)) {
      for (const extraLm of level.realSite.meta.extraLandmarks) {
        this.buildLandmark(extraLm);
      }
    }
    if (level.realSite?.meta?.horizonRange === 'rockies') {
      this.buildRockiesHorizon(level);
    }

    // 2. Lakes & Shoreline Towns (valley / alpine courses)
    this.buildLakes(level);
    this.buildTowns(level);

    // 3. Launch Cliff Pad & Windsocks (+ Official Ground LZ marker on real sites)
    this.buildLaunchPad(level);
    if (level.realSite) {
      this.buildLandingZone(level.finishX, level.finishZ, level);
    }

    // 4. Goal Gate (oneWay), FAI Triangle (TP1 + TP2 + Finish LZ), or Out & Return (Turn + Finish)
    if (!level.freeFlight) {
      if (level.oneWay) {
        const halfGate = level.realSite ? 95 : 38;
        this.buildPylon(level.pylonX - halfGate, level.pylonZ, level, 0x55a049, 0xbfce72, 'GOAL');
        this.buildPylon(level.pylonX + halfGate, level.pylonZ, level, 0x55a049, 0xbfce72, 'GOAL');
      } else {
        this.buildPylon(level.pylonX, level.pylonZ, level, 0xe04838, 0x67b6bd, 'TURN');
        if (level.triangle && typeof level.pylon2X === 'number') {
          this.buildPylon(level.pylon2X, level.pylon2Z, level, 0xd9822b, 0xbfce72, 'TURN');
        }
        this.buildPylon(level.finishX, level.finishZ, level, 0x55a049, 0xbfce72, 'FINISH');
      }
    }

    // 5. Static Sink Zones
    this.buildSinkZones(level);

    // 6. Dust Devils
    this.buildDustDevils(level);

    // 7. Clouds
    this.buildClouds(level);

    // 8. Windward Ridge Lift Wisps around mountains
    this.buildRidgeWisps(level);

    // 9. Ambient NPC hang gliders & paragliders (real-world soaring sites only; excluded from procedural & 3D cities)
    if (level.realSite && !level.realSite.meta?.hasBuildings) {
      this.buildAmbientGliders(level);
    }
  }

  buildAmbientGliders(level) {
    const palettes = [
      { type: 'para', main: 0x2b8cbe, accent: 0xf7c948 },
      { type: 'hang', main: 0x38a169, accent: 0xf6e05e },
      { type: 'para', main: 0xe66a2e, accent: 0xf4f1ea },
      { type: 'hang', main: 0x7c5fd4, accent: 0x67b6bd },
      { type: 'para', main: 0xd64550, accent: 0xf7c948 },
    ];

    const fx = -Math.sin(level.launchYaw || 0);
    const fz = -Math.cos(level.launchYaw || 0);
    const rx = Math.cos(level.launchYaw || 0);
    const rz = -Math.sin(level.launchYaw || 0);

    // Place 5 ambient NPC flyers around the launch ridge, mid-valley, and near TP1/LZ
    const anchors = [
      { x: level.launchX + fx * 650 + rx * 420, z: level.launchZ + fz * 650 + rz * 420, pattern: 'circle', altRel: 0.92 },
      { x: level.launchX + fx * 1150 - rx * 540, z: level.launchZ + fz * 1150 - rz * 540, pattern: 'ridge', altRel: 0.85 },
      { x: (level.launchX + level.pylonX) * 0.5 + rx * 380, z: (level.launchZ + level.pylonZ) * 0.5 + rz * 380, pattern: 'circle', altRel: 0.78 },
      { x: (level.launchX + level.finishX) * 0.5 - rx * 340, z: (level.launchZ + level.finishZ) * 0.5 - rz * 340, pattern: 'ridge', altRel: 0.70 },
      { x: level.pylonX - fx * 420, z: level.pylonZ - fz * 420, pattern: 'circle', altRel: 0.74 },
    ];

    const maxFlightY = level.maxFlightY || 1800;
    anchors.forEach((a, i) => {
      const pal = palettes[i % palettes.length];
      const mesh = createThirdPersonWing(pal.type, pal.main, pal.accent);
      mesh.scale.setScalar(1.35);
      mesh.rotation.order = 'YXZ';
      this.worldGroup.add(mesh);

      const groundY = sampleTerrainHeight(a.x, a.z, level);
      const baseY = Math.min(
        maxFlightY - 120,
        Math.max(groundY + 135, (level.launchY || 450) * a.altRel)
      );

      // Realistic world-unit cruising speed matching player physics (para ~9.5 u/s ≈ 21 mph, hang ~11.8 u/s ≈ 26 mph)
      const cruiseSpeed = pal.type === 'para' ? 9.2 + (i % 3) * 0.6 : 11.2 + (i % 2) * 1.1;
      const rxSpan = a.pattern === 'circle' ? 105 + (i % 3) * 24 : 340 + (i % 2) * 90;
      const rzSpan = a.pattern === 'circle' ? rxSpan : 120 + (i % 2) * 25;

      this.ambientGliders.push({
        mesh,
        cx: a.x,
        cz: a.z,
        baseY,
        curY: baseY,
        curBank: 0,
        altAmp: 35 + (i % 3) * 14,
        pattern: a.pattern,
        rx: rxSpan,
        rz: rzSpan,
        axisYaw: (level.launchYaw || 0) + (i % 2 === 0 ? 0.35 : -0.45),
        dir: i % 2 === 0 ? 1 : -1,
        cruiseSpeed,
        param: i * 1.45 + Math.random() * 1.5,
        phase: i * 1.7 + Math.random() * 2.0,
      });
    });
  }

  buildTerrainMesh(level) {
    // Real-world DEM terrain draped with satellite aerial imagery
    if (level.realSite) {
      const span = level.realSite.worldSpan;
      const segs = span > 25000 ? 320 : 256;
      const geo = new THREE.PlaneGeometry(span, span, segs, segs);
      geo.rotateX(-Math.PI / 2);

      // Sample raw DEM cleanly, then lock physics collision to the exact rendered triangle mesh
      delete level.realSite.meshGrid;
      delete level.realSite.meshSize;

      const pos = geo.attributes.position;
      const meshGrid = new Float32Array(pos.count);
      const hasWaterPlane = typeof level.realSite.meta?.waterPlaneY === 'number';
      const waterCutY = (level.realSite.meta?.waterY ?? 0) + 0.35;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        const rawY = sampleTerrainHeight(vx, vz, level);
        meshGrid[i] = rawY;
        // Depress submerged lake/harbour vertices well below the 3D water plane to eliminate Z-fighting
        const vy = hasWaterPlane && rawY <= waterCutY ? rawY - 6.0 : rawY;
        pos.setY(i, vy);
      }
      level.realSite.meshGrid = meshGrid;
      level.realSite.meshSize = segs + 1;
      geo.computeVertexNormals();

      const satTex = this.textureLoader.load(level.realSite.satelliteUrl);
      satTex.colorSpace = THREE.SRGBColorSpace;
      satTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

      const mat = new THREE.MeshStandardMaterial({
        map: satTex,
        roughness: 0.92,
        metalness: 0.02,
      });
      this.worldGroup.add(new THREE.Mesh(geo, mat));
      return;
    }

    const cliffY = level.cliffY ?? CLIFF_Y;
    const width = WORLD_HALF_W * 2;
    const zMin = -(level.length + 460);
    const zMax = 240;
    const depth = zMax - zMin;
    const segX = 110;
    const segZ = Math.min(360, Math.max(180, Math.round(depth / 34)));

    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const cGround = new THREE.Color(level.groundColor);
    const cDune = new THREE.Color(level.duneColor);
    const cRock = new THREE.Color(level.rockColor);
    const cPeak = new THREE.Color(level.peakColor);
    const cCliffTop = new THREE.Color(level.cliffTopColor ?? 0xcfa06e);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i) + (zMin + zMax) * 0.5;
      const vy = sampleTerrainHeight(vx, vz, level);
      pos.setXYZ(i, vx, vy, vz);

      // Color by elevation & biome
      if (vz >= -4 && vy > cliffY - 4) {
        tmp.copy(cCliffTop);
      } else if (vy < 5.5) {
        const blend = Math.max(0, Math.min(1, vy / 5.5));
        tmp.copy(cGround).lerp(cDune, blend);
      } else if (vy < 55) {
        const blend = (vy - 5.5) / 49.5;
        tmp.copy(cDune).lerp(cRock, blend);
      } else {
        const blend = Math.min(1, (vy - 55) / (level.theme === 'alpine' ? 50 : 70));
        tmp.copy(cRock).lerp(cPeak, blend);
      }

      const grit = (Math.sin(vx * 0.08) * Math.cos(vz * 0.08)) * 0.035;
      colors[i * 3] = Math.max(0, Math.min(1, tmp.r + grit));
      colors[i * 3 + 1] = Math.max(0, Math.min(1, tmp.g + grit));
      colors[i * 3 + 2] = Math.max(0, Math.min(1, tmp.b + grit));
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      metalness: 0.02,
    });

    const mesh = new THREE.Mesh(geo, mat);
    this.worldGroup.add(mesh);
  }

  buildLakes(level) {
    if (!level.lakes || level.lakes.length === 0) return;
    const waterMat = new THREE.MeshStandardMaterial({
      color: level.theme === 'alpine' ? 0x1e6b8c : 0x227896,
      roughness: 0.16,
      metalness: 0.35,
      transparent: true,
      opacity: 0.9,
    });
    const shoreMat = new THREE.MeshStandardMaterial({
      color: 0xd4c29a,
      roughness: 0.95,
    });

    for (const lake of level.lakes) {
      const len = lake.d1 - lake.d0;
      const centerZ = -(lake.d0 + lake.d1) * 0.5;
      const water = new THREE.Mesh(new THREE.PlaneGeometry(820, len + 24), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(0, 1.6, centerZ);
      this.worldGroup.add(water);

      // Subtle sandy/pebble shoreline strips on near & far banks
      for (const zShore of [-lake.d0 + 8, -lake.d1 - 8]) {
        const shore = new THREE.Mesh(new THREE.PlaneGeometry(760, 22), shoreMat);
        shore.rotation.x = -Math.PI / 2;
        shore.position.set(0, 1.0, zShore);
        this.worldGroup.add(shore);
      }
    }
  }

  buildTowns(level) {
    if (!level.towns || level.towns.length === 0) return;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xeae2d2, roughness: 0.85 });
    const roofMatA = new THREE.MeshStandardMaterial({ color: 0xa84332, roughness: 0.8 });
    const roofMatB = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.8 });

    for (const town of level.towns) {
      const centerZ = -(town.d0 + town.d1) * 0.5;
      const spanZ = town.d1 - town.d0;
      for (let i = 0; i < 18; i++) {
        const angle = (i * 2.399) % (Math.PI * 2);
        const rad = 25 + (i % 5) * 32;
        const hx = Math.cos(angle) * rad + (i % 2 === 0 ? -90 : 90);
        const hz = centerZ + ((i / 18) - 0.5) * spanZ * 0.85;
        const gy = sampleTerrainHeight(hx, hz, level);
        if (gy > 10) continue;

        const w = 10 + (i % 3) * 4;
        const h = 8 + (i % 4) * 3;
        const d = 10 + ((i + 1) % 3) * 4;
        const house = new THREE.Group();
        house.position.set(hx, gy, hz);
        house.rotation.y = (i * 0.7) % Math.PI;

        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
        body.position.y = h * 0.5;
        house.add(body);

        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(Math.max(w, d) * 0.76, h * 0.65, 4),
          i % 2 === 0 ? roofMatA : roofMatB
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.y = h + h * 0.32;
        house.add(roof);

        this.worldGroup.add(house);
      }
    }
  }

  buildCityBuildings(level) {
    const buildings = level.realSite?.buildings;
    if (!buildings || buildings.length === 0) return;

    // Architectural palette (glass tower blue, steel silver, warm limestone, dark slate)
    const palettes = [
      { wallLo: [0.22, 0.30, 0.40], wallHi: [0.46, 0.62, 0.78], roof: [0.26, 0.31, 0.38] },
      { wallLo: [0.36, 0.39, 0.44], wallHi: [0.68, 0.73, 0.79], roof: [0.34, 0.37, 0.42] },
      { wallLo: [0.46, 0.41, 0.35], wallHi: [0.76, 0.70, 0.62], roof: [0.38, 0.35, 0.32] },
      { wallLo: [0.20, 0.23, 0.28], wallHi: [0.40, 0.46, 0.54], roof: [0.22, 0.25, 0.30] },
    ];

    const positions = [];
    const normals = [];
    const colors = [];

    const pushVert = (x, y, z, nx, ny, nz, r, g, b) => {
      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      colors.push(r, g, b);
    };

    for (let bIdx = 0; bIdx < buildings.length; bIdx++) {
      const b = buildings[bIdx];
      const rawPts = b.p;
      const n = rawPts.length;
      if (n < 3) continue;

      // Tiny deterministic micro-jitter in height & footprint inset prevents coplanar Z-fighting
      // on adjoining OSM party walls and overlapping building parts
      const yJitter = ((bIdx % 19) - 9) * 0.045;
      const xyInset = 0.992 - (bIdx % 7) * 0.0012;
      const y0 = Math.max(0, (b.y0 || 0) - 1.5);
      const y1 = (b.y0 || 0) + (b.h || 12) + yJitter;
      const pal = palettes[(b.c || 0) % palettes.length];

      // Compute centroid & signed area in XZ
      let area2 = 0;
      let cx = 0;
      let cz = 0;
      for (let i = 0; i < n; i++) {
        const a = rawPts[i];
        const next = rawPts[(i + 1) % n];
        area2 += a[0] * next[1] - next[0] * a[1];
        cx += a[0];
        cz += a[1];
      }
      cx /= n;
      cz /= n;
      const flip = area2 < 0;

      // Apply subtle inset toward centroid so shared party walls never overlap coplanarly
      const pts = rawPts.map((p) => [
        cx + (p[0] - cx) * xyInset,
        cz + (p[1] - cz) * xyInset,
      ]);

      // Extruded wall quads
      for (let i = 0; i < n; i++) {
        const a = flip ? pts[(i + 1) % n] : pts[i];
        const p2 = flip ? pts[i] : pts[(i + 1) % n];
        const ex = p2[0] - a[0];
        const ez = p2[1] - a[1];
        const eLen = Math.hypot(ex, ez) || 1;
        // Outward normal in XZ
        const nx = ez / eLen;
        const nz = -ex / eLen;

        // Subtle directional facade shade variation for crisp skyline readability
        const shade = 0.88 + 0.12 * (nx * 0.6 + nz * 0.4);
        const rL = pal.wallLo[0] * shade;
        const gL = pal.wallLo[1] * shade;
        const bL = pal.wallLo[2] * shade;
        const rH = pal.wallHi[0] * shade;
        const gH = pal.wallHi[1] * shade;
        const bH = pal.wallHi[2] * shade;

        // Tri 1
        pushVert(a[0], y0, a[1], nx, 0, nz, rL, gL, bL);
        pushVert(p2[0], y0, p2[1], nx, 0, nz, rL, gL, bL);
        pushVert(p2[0], y1, p2[1], nx, 0, nz, rH, gH, bH);
        // Tri 2
        pushVert(a[0], y0, a[1], nx, 0, nz, rL, gL, bL);
        pushVert(p2[0], y1, p2[1], nx, 0, nz, rH, gH, bH);
        pushVert(a[0], y1, a[1], nx, 0, nz, rH, gH, bH);
      }

      // Rooftop cap via ear-clipping triangulation (handles concave L/U-shaped towers with zero self-overlap!)
      const [rr, rg, rb] = pal.roof;
      const contour = pts.map((p) => new THREE.Vector2(p[0], p[1]));
      const faces = THREE.ShapeUtils.triangulateShape(contour, []);
      for (let f = 0; f < faces.length; f++) {
        const [i0, i1, i2] = faces[f];
        const v0 = pts[i0];
        const v1 = pts[i1];
        const v2 = pts[i2];
        pushVert(v0[0], y1, v0[1], 0, 1, 0, rr, rg, rb);
        pushVert(v2[0], y1, v2[1], 0, 1, 0, rr, rg, rb);
        pushVert(v1[0], y1, v1[1], 0, 1, 0, rr, rg, rb);
      }
    }

    if (positions.length === 0) return;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.22,
      side: THREE.DoubleSide,
    });
    const cityMesh = new THREE.Mesh(geo, mat);
    this.worldGroup.add(cityMesh);
  }

  buildLandmark(lm) {
    if (!lm) return;

    if (lm.type === 'cn_tower') {
      const s = lm.scale || 0.884; // world units per real meter
      const tower = new THREE.Group();
      tower.position.set(lm.x, lm.y, lm.z);

      const concreteMat = new THREE.MeshStandardMaterial({
        color: 0xd6d9de,
        roughness: 0.76,
        metalness: 0.08,
      });
      const ribMat = new THREE.MeshStandardMaterial({
        color: 0xc2c7cf,
        roughness: 0.8,
        metalness: 0.08,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x264866,
        emissive: 0x10283e,
        emissiveIntensity: 0.55,
        roughness: 0.18,
        metalness: 0.75,
      });
      const spireMat = new THREE.MeshStandardMaterial({
        color: 0xf4f6f9,
        roughness: 0.35,
        metalness: 0.25,
      });
      const redMat = new THREE.MeshBasicMaterial({ color: 0xe63b2e });

      // 1) Base podium & main tapered concrete shaft (0m -> 342m)
      const shaftH = 342 * s;
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(8.5 * s, 18.5 * s, shaftH, 12),
        concreteMat
      );
      shaft.position.y = shaftH * 0.5;
      tower.add(shaft);

      // Iconic 3 Y-shaped structural support legs tapering up the lower shaft
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3;
        const legH = 330 * s;
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(6.5 * s, legH, 16 * s),
          ribMat
        );
        leg.position.set(Math.sin(ang) * 9.5 * s, legH * 0.5, Math.cos(ang) * 9.5 * s);
        leg.rotation.y = ang;
        tower.add(leg);
      }

      // 2) Main Observation Pod (335m -> 368m) — EdgeWalk launch deck sits at 356m!
      const podBottom = new THREE.Mesh(
        new THREE.CylinderGeometry(24 * s, 10 * s, 11 * s, 24),
        concreteMat
      );
      podBottom.position.y = 340.5 * s;
      tower.add(podBottom);

      const podGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(24.5 * s, 24.5 * s, 8 * s, 24),
        glassMat
      );
      podGlass.position.y = 350 * s;
      tower.add(podGlass);

      // EdgeWalk roof ring (356m)
      const edgeWalkDeck = new THREE.Mesh(
        new THREE.CylinderGeometry(23 * s, 24.5 * s, 4 * s, 24),
        concreteMat
      );
      edgeWalkDeck.position.y = 356 * s;
      tower.add(edgeWalkDeck);

      const podTop = new THREE.Mesh(
        new THREE.CylinderGeometry(9.5 * s, 21 * s, 10 * s, 24),
        concreteMat
      );
      podTop.position.y = 363 * s;
      tower.add(podTop);

      // 3) Upper Shaft (368m -> 446m) + SkyPod (446m -> 456m)
      const upperH = 78 * s;
      const upperShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(6.5 * s, 8.2 * s, upperH, 12),
        concreteMat
      );
      upperShaft.position.y = 368 * s + upperH * 0.5;
      tower.add(upperShaft);

      const skyPod = new THREE.Mesh(
        new THREE.CylinderGeometry(11.5 * s, 10.5 * s, 9 * s, 18),
        glassMat
      );
      skyPod.position.y = 450 * s;
      tower.add(skyPod);

      const skyCap = new THREE.Mesh(
        new THREE.CylinderGeometry(5.5 * s, 11.5 * s, 6 * s, 18),
        concreteMat
      );
      skyCap.position.y = 457.5 * s;
      tower.add(skyCap);

      // 4) Broadcast Antenna Spire (460m -> 553m) + aviation beacon
      const spireH = 93 * s;
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9 * s, 4.2 * s, spireH, 10),
        spireMat
      );
      spire.position.y = 460 * s + spireH * 0.5;
      tower.add(spire);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.2 * s, 10, 8), redMat);
      beacon.position.y = 554 * s;
      tower.add(beacon);

      this.worldGroup.add(tower);
    } else if (lm.type === 'empire_state') {
      const s = lm.scale || 0.884; // world units per real meter
      const tower = new THREE.Group();
      tower.position.set(lm.x, lm.y, lm.z);
      // Align Empire State Building with Manhattan's 29-degree street grid!
      tower.rotation.y = -0.506;

      const stoneMat = new THREE.MeshStandardMaterial({
        color: 0xd8d3c8,
        roughness: 0.72,
        metalness: 0.12,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: 0xbcb6aa,
        roughness: 0.65,
        metalness: 0.25,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x2c3c4c,
        emissive: 0x1e2b38,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.68,
      });
      const spireMat = new THREE.MeshStandardMaterial({
        color: 0xeff2f6,
        roughness: 0.3,
        metalness: 0.45,
      });
      const redMat = new THREE.MeshBasicMaterial({ color: 0xe63b2e });

      const addBox = (w, h, d, yCenter, mat, xOff = 0, zOff = 0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w * s, h * s, d * s), mat);
        m.position.set(xOff * s, yCenter * s, zOff * s);
        tower.add(m);
      };

      // 1) Grand 5-story limestone base podium (0 -> 26m)
      addBox(122, 26, 62, 13, stoneMat);
      // 2) Lower setback wings (26 -> 88m)
      addBox(96, 62, 50, 57, stoneMat);
      addBox(102, 56, 26, 54, trimMat);
      // 3) Main Art Deco stepped tower shaft (88 -> 298m)
      addBox(58, 210, 42, 193, stoneMat);
      addBox(60, 204, 24, 190, glassMat);
      addBox(34, 206, 44, 191, glassMat);
      // Vertical Art Deco limestone piers along the main shaft
      for (const px of [-24, -10, 10, 24]) {
        addBox(4.5, 212, 45, 194, stoneMat, px, 0);
      }
      // 4) 86th Floor Observatory setback & terrace (298 -> 324m) — launch deck at 320m!
      addBox(44, 26, 34, 311, stoneMat);
      addBox(46, 6, 36, 320, trimMat); // Observatory parapet & terrace
      // 5) Upper Art Deco tower & 102nd Floor crown (324 -> 381m)
      addBox(28, 42, 24, 345, stoneMat);
      addBox(30, 12, 26, 355, glassMat);
      const mastBase = new THREE.Mesh(
        new THREE.CylinderGeometry(7.5 * s, 11.5 * s, 26 * s, 16),
        spireMat
      );
      mastBase.position.y = 378 * s;
      tower.add(mastBase);
      // 6) Iconic silver broadcast antenna spire (391 -> 443m) + red beacon
      const spireH = 54 * s;
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.8 * s, 3.6 * s, spireH, 10),
        spireMat
      );
      spire.position.y = 390 * s + spireH * 0.5;
      tower.add(spire);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.0 * s, 10, 8), redMat);
      beacon.position.y = 445 * s;
      tower.add(beacon);

      this.worldGroup.add(tower);
    } else if (lm.type === 'eiffel_tower') {
      const s = lm.scale || 0.884; // world units per real meter
      const tower = new THREE.Group();
      tower.position.set(lm.x, lm.y, lm.z);
      // Align legs with Champ de Mars axis
      tower.rotation.y = (lm.yaw ?? 0) + Math.PI * 0.25;

      const ironMat = new THREE.MeshStandardMaterial({
        color: 0x6f5b4b, // Iconic "Eiffel Tower Brown" bronze-iron
        roughness: 0.62,
        metalness: 0.45,
      });
      const darkIronMat = new THREE.MeshStandardMaterial({
        color: 0x4c3d32,
        roughness: 0.7,
        metalness: 0.4,
      });
      const deckMat = new THREE.MeshStandardMaterial({
        color: 0x877260,
        roughness: 0.55,
        metalness: 0.35,
      });
      const goldMat = new THREE.MeshBasicMaterial({ color: 0xffd27d });

      const addBeam = (p1, p2, rTop, rBot, mat = ironMat) => {
        const dir = new THREE.Vector3().subVectors(p2, p1);
        const len = dir.length();
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 8), mat);
        mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        tower.add(mesh);
      };

      // 4 curved tapered lattice legs: Ground (52m) -> 1st Deck (57m) -> 2nd Deck (115m) -> 3rd Deck (276m)
      const levels = [
        { y: 0, r: 52, thick: 9.5 },
        { y: 57, r: 35, thick: 6.5 },
        { y: 115, r: 21, thick: 4.5 },
        { y: 195, r: 10.5, thick: 3.0 },
        { y: 276, r: 6.5, thick: 2.2 },
      ];

      for (let corner = 0; corner < 4; corner++) {
        const ang = (corner * Math.PI) / 2 + Math.PI / 4;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        for (let lv = 0; lv < levels.length - 1; lv++) {
          const a = levels[lv];
          const b = levels[lv + 1];
          const p1 = new THREE.Vector3(ca * a.r * s, a.y * s, sa * a.r * s);
          const p2 = new THREE.Vector3(ca * b.r * s, b.y * s, sa * b.r * s);
          addBeam(p1, p2, b.thick * s, a.thick * s, ironMat);
        }
      }

      // Cross-bracing struts between adjacent legs for unmistakable open lattice silhouette
      for (const braceY of [38, 86, 155, 228]) {
        const t = braceY / 276;
        const r = (52 * Math.pow(1 - t, 1.55) + 6.5) * s;
        for (let c = 0; c < 4; c++) {
          const a1 = (c * Math.PI) / 2 + Math.PI / 4;
          const a2 = ((c + 1) * Math.PI) / 2 + Math.PI / 4;
          const p1 = new THREE.Vector3(Math.cos(a1) * r, braceY * s, Math.sin(a1) * r);
          const p2 = new THREE.Vector3(Math.cos(a2) * r, braceY * s, Math.sin(a2) * r);
          addBeam(p1, p2, 1.6 * s, 1.6 * s, darkIronMat);
        }
      }

      // 1st Floor Deck (57m), 2nd Floor Deck (115m) & Summit Launch Deck (276m)
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(66 * s, 8 * s, 66 * s), deckMat);
      deck1.position.y = 57 * s;
      tower.add(deck1);

      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(39 * s, 7 * s, 39 * s), deckMat);
      deck2.position.y = 115 * s;
      tower.add(deck2);

      const deck3 = new THREE.Mesh(new THREE.BoxGeometry(17 * s, 8 * s, 17 * s), deckMat);
      deck3.position.y = 276 * s;
      tower.add(deck3);

      // Summit cupola & 330m broadcast antenna spire + golden Parisian beacon
      const cupola = new THREE.Mesh(new THREE.CylinderGeometry(3.2 * s, 6.2 * s, 16 * s, 12), ironMat);
      cupola.position.y = 288 * s;
      tower.add(cupola);

      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.6 * s, 2.2 * s, 34 * s, 8), darkIronMat);
      spire.position.y = 313 * s;
      tower.add(spire);

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.4 * s, 10, 8), goldMat);
      beacon.position.y = 331 * s;
      tower.add(beacon);

      this.worldGroup.add(tower);
    } else if (lm.type === 'christ_redeemer') {
      // Christ the Redeemer on Corcovado summit (heroic 1.5x scale so silhouette reads clearly over Rio)
      const s = (lm.scale || 0.884) * 1.55;
      const monument = new THREE.Group();
      monument.position.set(lm.x, lm.y, lm.z);
      monument.rotation.y = lm.yaw ?? -1.55;

      const stoneMat = new THREE.MeshStandardMaterial({
        color: 0xe6e1d6,
        roughness: 0.72,
        metalness: 0.06,
      });
      const baseMat = new THREE.MeshStandardMaterial({
        color: 0xc2bcb0,
        roughness: 0.82,
        metalness: 0.05,
      });

      // Summit circular observation plaza & 8m Art Deco pedestal
      const terrace = new THREE.Mesh(
        new THREE.CylinderGeometry(18 * s, 21 * s, 4 * s, 20),
        baseMat
      );
      terrace.position.y = 1.5 * s;
      monument.add(terrace);

      const pedestal = new THREE.Mesh(
        new THREE.BoxGeometry(8.5 * s, 9 * s, 8.5 * s),
        baseMat
      );
      pedestal.position.y = 7.5 * s;
      monument.add(pedestal);

      // Draped robe torso (30m statue height above pedestal)
      const robe = new THREE.Mesh(
        new THREE.CylinderGeometry(3.2 * s, 5.4 * s, 25 * s, 12),
        stoneMat
      );
      robe.position.y = 24.5 * s;
      monument.add(robe);

      // Iconic 28m outstretched arms & draped sleeves
      const arms = new THREE.Mesh(
        new THREE.BoxGeometry(28 * s, 3.2 * s, 2.8 * s),
        stoneMat
      );
      arms.position.y = 33.5 * s;
      monument.add(arms);

      const sleeveDrop = new THREE.Mesh(
        new THREE.BoxGeometry(22 * s, 4.2 * s, 2.2 * s),
        stoneMat
      );
      sleeveDrop.position.y = 31.2 * s;
      monument.add(sleeveDrop);

      // Sculpted head tilted gently down over Guanabara Bay
      const head = new THREE.Mesh(new THREE.SphereGeometry(2.4 * s, 12, 10), stoneMat);
      head.scale.set(0.9, 1.15, 0.95);
      head.position.set(0, 39.2 * s, -0.5 * s);
      monument.add(head);

      this.worldGroup.add(monument);
    } else if (lm.type === 'statue_of_liberty') {
      // Statue of Liberty on Liberty Island (heroic 1.5x scale so Lady Liberty & torch shine across NY Harbor!)
      const s = (lm.scale || 0.884) * 1.5;
      const liberty = new THREE.Group();
      liberty.position.set(lm.x, lm.y, lm.z);
      liberty.rotation.y = lm.yaw ?? -2.35; // Facing SE toward the Narrows & Atlantic

      const fortMat = new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.84, metalness: 0.05 });
      const pedMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.72, metalness: 0.08 });
      const copperMat = new THREE.MeshStandardMaterial({
        color: 0x62b69a, // Iconic oxidized verdigris patina green
        roughness: 0.56,
        metalness: 0.28,
      });
      const torchGoldMat = new THREE.MeshBasicMaterial({ color: 0xffd15c });

      // 1) Star-shaped Fort Wood stone bastion base (0 -> 14m)
      const fortBase = new THREE.Mesh(new THREE.CylinderGeometry(28 * s, 32 * s, 12 * s, 11), fortMat);
      fortBase.position.y = 6 * s;
      liberty.add(fortBase);

      // 2) Neoclassical stepped granite pedestal (12 -> 47m)
      const pedLower = new THREE.Mesh(new THREE.BoxGeometry(19 * s, 14 * s, 19 * s), pedMat);
      pedLower.position.y = 19 * s;
      liberty.add(pedLower);

      const pedMid = new THREE.Mesh(new THREE.BoxGeometry(15 * s, 18 * s, 15 * s), pedMat);
      pedMid.position.y = 35 * s;
      liberty.add(pedMid);

      const pedCap = new THREE.Mesh(new THREE.BoxGeometry(17 * s, 3.5 * s, 17 * s), pedMat);
      pedCap.position.y = 45.5 * s;
      liberty.add(pedCap);

      // 3) Draped verdigris-green copper robe & torso (47 -> 80m)
      const robe = new THREE.Mesh(new THREE.CylinderGeometry(3.8 * s, 6.8 * s, 30 * s, 12), copperMat);
      robe.position.y = 62 * s;
      liberty.add(robe);

      // Left arm & Declaration tablet
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(2.2 * s, 6.5 * s, 4.8 * s), copperMat);
      tablet.position.set(-4.8 * s, 68 * s, -1.2 * s);
      tablet.rotation.z = 0.22;
      liberty.add(tablet);

      // Head & iconic 7-ray crown spikes
      const head = new THREE.Mesh(new THREE.SphereGeometry(2.8 * s, 12, 10), copperMat);
      head.scale.set(0.92, 1.15, 0.96);
      head.position.set(0, 80 * s, 0);
      liberty.add(head);

      for (let i = 0; i < 7; i++) {
        const ang = -Math.PI * 0.42 + (i / 6) * Math.PI * 0.84;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.45 * s, 4.4 * s, 5), copperMat);
        spike.position.set(Math.sin(ang) * 3.8 * s, 82.4 * s + Math.cos(ang) * 1.4 * s, -0.8 * s);
        spike.rotation.z = -ang;
        liberty.add(spike);
      }

      // Raised right arm holding the glowing golden torch high above Upper NY Bay (74 -> 93m)
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * s, 1.5 * s, 16 * s, 8), copperMat);
      arm.position.set(4.5 * s, 82.5 * s, -0.6 * s);
      arm.rotation.z = -0.14;
      liberty.add(arm);

      const torchCup = new THREE.Mesh(new THREE.CylinderGeometry(1.9 * s, 1.0 * s, 3.2 * s, 10), copperMat);
      torchCup.position.set(5.6 * s, 91.2 * s, -0.6 * s);
      liberty.add(torchCup);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(1.6 * s, 5.2 * s, 8), torchGoldMat);
      flame.position.set(5.6 * s, 95.2 * s, -0.6 * s);
      liberty.add(flame);

      this.worldGroup.add(liberty);
    } else if (lm.type === 'calgary_tower') {
      const s = lm.scale || 0.884; // world units per real meter
      const tower = new THREE.Group();
      tower.position.set(lm.x, lm.y, lm.z);

      const concreteMat = new THREE.MeshStandardMaterial({
        color: 0xd8dadf,
        roughness: 0.78,
        metalness: 0.06,
      });
      const redCrownMat = new THREE.MeshStandardMaterial({
        color: 0xc9352b, // Iconic Calgary Tower red upper ring
        roughness: 0.45,
        metalness: 0.18,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x224462,
        emissive: 0x0e2438,
        emissiveIntensity: 0.5,
        roughness: 0.18,
        metalness: 0.75,
      });
      const spireMat = new THREE.MeshStandardMaterial({
        color: 0xdfe4ea,
        roughness: 0.35,
        metalness: 0.35,
      });
      const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa62b });

      // 1) Base podium (0 -> 14m)
      const podium = new THREE.Mesh(
        new THREE.CylinderGeometry(13 * s, 15.5 * s, 14 * s, 20),
        concreteMat
      );
      podium.position.y = 7 * s;
      tower.add(podium);

      // 2) Sleek tapered cylindrical concrete shaft (14 -> 150m)
      const shaftH = 136 * s;
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(6.2 * s, 9.8 * s, shaftH, 20),
        concreteMat
      );
      shaft.position.y = 14 * s + shaftH * 0.5;
      tower.add(shaft);

      // 3) Flared under-collar supporting the observation deck (150 -> 158m)
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(16.5 * s, 6.4 * s, 8 * s, 24),
        concreteMat
      );
      collar.position.y = 154 * s;
      tower.add(collar);

      // 4) Observation Deck & Sky 360 Revolving Restaurant panoramic glass (158 -> 169m)
      const deckGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(17 * s, 17 * s, 11 * s, 24),
        glassMat
      );
      deckGlass.position.y = 163.5 * s;
      tower.add(deckGlass);

      // White concrete mid-deck ring
      const midRing = new THREE.Mesh(
        new THREE.CylinderGeometry(17.5 * s, 17.5 * s, 1.8 * s, 24),
        concreteMat
      );
      midRing.position.y = 163.5 * s;
      tower.add(midRing);

      // 5) Iconic Calgary Tower red crown & stepped roof (169 -> 182m)
      const redCrown = new THREE.Mesh(
        new THREE.CylinderGeometry(16.8 * s, 17.4 * s, 5.5 * s, 24),
        redCrownMat
      );
      redCrown.position.y = 171.75 * s;
      tower.add(redCrown);

      const upperCap = new THREE.Mesh(
        new THREE.CylinderGeometry(12.5 * s, 16.5 * s, 4.5 * s, 24),
        concreteMat
      );
      upperCap.position.y = 176.75 * s;
      tower.add(upperCap);

      const mechanicalDrum = new THREE.Mesh(
        new THREE.CylinderGeometry(8.5 * s, 9.5 * s, 4 * s, 20),
        concreteMat
      );
      mechanicalDrum.position.y = 181 * s;
      tower.add(mechanicalDrum);

      // 6) Cauldron & Olympic Torch flame beacon (183 -> 191m)
      const torchSpire = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1 * s, 2.2 * s, 8 * s, 12),
        spireMat
      );
      torchSpire.position.y = 187 * s;
      tower.add(torchSpire);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(1.6 * s, 4.5 * s, 8), flameMat);
      flame.position.y = 192.5 * s;
      tower.add(flame);

      this.worldGroup.add(tower);
    } else if (lm.type === 'rogers_centre') {
      // Iconic Rogers Centre / SkyDome with OPEN retractable roof & baseball diamond right beside the CN Tower!
      const s = lm.scale || 0.884;
      const dome = new THREE.Group();
      dome.position.set(lm.x, lm.y, lm.z);

      const concreteMat = new THREE.MeshStandardMaterial({
        color: 0xcfd3d9,
        roughness: 0.82,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      const ribMat = new THREE.MeshStandardMaterial({
        color: 0xb6bcc6,
        roughness: 0.85,
        metalness: 0.06,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x244a6e,
        emissive: 0x0e2236,
        emissiveIntensity: 0.45,
        roughness: 0.2,
        metalness: 0.72,
      });
      const bowlMat = new THREE.MeshStandardMaterial({
        color: 0x2a568a, // Blue Jays stadium seating tiers
        roughness: 0.88,
        metalness: 0.04,
        side: THREE.BackSide,
      });
      const turfMat = new THREE.MeshStandardMaterial({
        color: 0x1f9c4e, // Vibrant baseball turf
        roughness: 0.9,
        metalness: 0.0,
      });
      const dirtMat = new THREE.MeshStandardMaterial({
        color: 0xc49562, // Warning track & infield dirt
        roughness: 0.95,
        metalness: 0.0,
      });
      const roofMat = new THREE.MeshStandardMaterial({
        color: 0xf2f5f9,
        roughness: 0.55,
        metalness: 0.08,
        side: THREE.DoubleSide,
      });
      const seamMat = new THREE.MeshStandardMaterial({
        color: 0x626c7a,
        roughness: 0.7,
        metalness: 0.25,
      });

      // 1) Hollow open-top circular concrete stadium drum (0 -> 44m, radius 102m)
      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(102 * s, 105 * s, 44 * s, 32, 1, true),
        concreteMat
      );
      drum.position.y = 22 * s;
      dome.add(drum);

      // Solid top concourse rim ring (r = 86..105m at y = 44m)
      const topRim = new THREE.Mesh(new THREE.RingGeometry(86 * s, 105 * s, 32), ribMat);
      topRim.rotation.x = -Math.PI / 2;
      topRim.position.y = 44 * s;
      dome.add(topRim);

      // Wraparound glass concourse atrium band (20 -> 30m)
      const concourse = new THREE.Mesh(
        new THREE.CylinderGeometry(103.5 * s, 103.5 * s, 9.5 * s, 32, 1, true),
        glassMat
      );
      concourse.position.y = 25 * s;
      dome.add(concourse);

      // 20 vertical exterior structural concrete buttress ribs
      for (let i = 0; i < 20; i++) {
        const ang = (i * Math.PI * 2) / 20;
        const rib = new THREE.Mesh(new THREE.BoxGeometry(4.2 * s, 45 * s, 9 * s), ribMat);
        rib.position.set(Math.sin(ang) * 102 * s, 22.5 * s, Math.cos(ang) * 102 * s);
        rib.rotation.y = ang;
        dome.add(rib);
      }

      // 2) Interior sloped blue seating bowl (visible from the CN Tower!)
      const seatingBowl = new THREE.Mesh(
        new THREE.CylinderGeometry(86 * s, 66 * s, 37 * s, 32, 1, true),
        bowlMat
      );
      seatingBowl.position.y = 25.5 * s;
      dome.add(seatingBowl);

      // 3) Baseball field: dirt warning track, lush green turf & infield diamond
      const warningTrack = new THREE.Mesh(new THREE.CircleGeometry(66 * s, 32), dirtMat);
      warningTrack.rotation.x = -Math.PI / 2;
      warningTrack.position.y = 7.2 * s;
      dome.add(warningTrack);

      const turf = new THREE.Mesh(new THREE.CircleGeometry(61 * s, 32), turfMat);
      turf.rotation.x = -Math.PI / 2;
      turf.position.y = 7.6 * s;
      dome.add(turf);

      const diamond = new THREE.Mesh(new THREE.PlaneGeometry(28 * s, 28 * s), dirtMat);
      diamond.rotation.x = -Math.PI / 2;
      diamond.rotation.z = Math.PI / 4;
      diamond.position.set(0, 8.0 * s, 26 * s);
      dome.add(diamond);

      const infieldGrass = new THREE.Mesh(new THREE.PlaneGeometry(18 * s, 18 * s), turfMat);
      infieldGrass.rotation.x = -Math.PI / 2;
      infieldGrass.rotation.z = Math.PI / 4;
      infieldGrass.position.set(0, 8.3 * s, 25 * s);
      dome.add(infieldGrass);

      // 4) Integrated North Outfield Hotel wing (Marriott City Centre — kept 3m below topRim to prevent Z-fighting)
      const hotel = new THREE.Mesh(new THREE.BoxGeometry(82 * s, 40 * s, 20 * s), glassMat);
      hotel.position.set(0, 20 * s, -93 * s);
      dome.add(hotel);

      // 5) Retracted white dome roof panels stacked over the north end (-Z), leaving the bowl wide open!
      // After rotateX(+PI/2), cylinder theta=PI maps to +Y (upward arch over the north rim)
      const openRoofGeo = new THREE.CylinderGeometry(
        96 * s,
        96 * s,
        54 * s,
        28,
        1,
        true,
        Math.PI * 0.56,
        Math.PI * 0.88
      );
      openRoofGeo.rotateX(Math.PI / 2);
      const openRoof = new THREE.Mesh(openRoofGeo, roofMat);
      openRoof.scale.set(1, 0.44, 1);
      openRoof.position.set(0, 44.5 * s, -61 * s);
      dome.add(openRoof);

      // Front arched lip seam on the retracted white roof
      const lipArch = new THREE.Mesh(
        new THREE.TorusGeometry(96 * s, 1.8 * s, 8, 28, Math.PI),
        seamMat
      );
      lipArch.position.set(0, 44.8 * s, -34 * s);
      lipArch.scale.set(1, 0.44, 1);
      dome.add(lipArch);

      this.worldGroup.add(dome);
    }
  }

  buildRockiesHorizon(level) {
    // Subtle, naked-eye-scale western horizon panorama of the Canadian Rockies (~80 km west of Calgary)
    const isGolden = level.timeOfDay === 'golden';
    const W = 2048;
    const H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    // Deterministic 1D value noise + ridged multi-octave fractal for sharp, irregular alpine peaks (never flat-topped)
    const hash1 = (n) => {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return s - Math.floor(s);
    };
    const vnoise = (x) => {
      const i = Math.floor(x);
      const f = x - i;
      const u = f * f * (3 - 2 * f);
      return hash1(i) * (1 - u) + hash1(i + 1) * u;
    };
    const ridgedFbm = (x) => {
      let sum = 0;
      let amp = 0.52;
      let freq = 1.0;
      let norm = 0;
      for (let o = 0; o < 5; o++) {
        const n = vnoise(x * freq + o * 17.3);
        const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
        sum += ridge * ridge * amp;
        norm += amp;
        freq *= 2.15;
        amp *= 0.48;
      }
      return sum / norm;
    };

    const ridgeY = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      // Taper softly at NNW and SSW ends; keep peaks well below top of canvas so zero flat clipping occurs
      const env = Math.pow(Math.sin(u * Math.PI), 0.65);
      const macro = 0.62 + 0.38 * vnoise(u * 6.5 + 1.4);
      const detail = ridgedFbm(u * 21.0 + 3.1);
      const peakFrac = (0.18 + detail * 0.76 * macro) * env;
      ridgeY[x] = H * (0.94 - peakFrac * 0.78);
    }

    // 1) Crisp, hazy distant Canadian Rockies range
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x < W; x += 2) ctx.lineTo(x, ridgeY[x]);
    ctx.lineTo(W, H);
    ctx.closePath();

    const rockGrad = ctx.createLinearGradient(0, H * 0.2, 0, H);
    if (isGolden) {
      rockGrad.addColorStop(0.0, 'rgba(108, 88, 124, 0.88)');
      rockGrad.addColorStop(0.5, 'rgba(138, 108, 128, 0.78)');
      rockGrad.addColorStop(0.84, 'rgba(202, 152, 132, 0.48)');
      rockGrad.addColorStop(1.0, 'rgba(232, 184, 150, 0.0)');
    } else {
      rockGrad.addColorStop(0.0, 'rgba(78, 106, 144, 0.88)');
      rockGrad.addColorStop(0.5, 'rgba(106, 138, 174, 0.76)');
      rockGrad.addColorStop(0.84, 'rgba(148, 186, 218, 0.44)');
      rockGrad.addColorStop(1.0, 'rgba(166, 210, 242, 0.0)');
    }
    ctx.fillStyle = rockGrad;
    ctx.fill();

    // 2) Crisp snow-dusted upper ridges & subtle shaded/sunlit facets
    ctx.save();
    ctx.clip();
    for (let x = 2; x < W - 2; x += 2) {
      const y = ridgeY[x];
      const slope = ridgeY[x + 2] - ridgeY[x - 2];
      const peakElev = (H * 0.94 - y) / (H * 0.78);
      if (peakElev < 0.34) continue;
      const snowH = Math.min(48, (peakElev - 0.3) * 76 + (slope > 0 ? 10 : -3));
      if (snowH <= 2) continue;
      const grad = ctx.createLinearGradient(x, y, x, y + snowH);
      if (isGolden) {
        grad.addColorStop(0, slope > 0 ? 'rgba(255, 228, 208, 0.76)' : 'rgba(196, 166, 184, 0.34)');
        grad.addColorStop(1, 'rgba(255, 228, 208, 0.0)');
      } else {
        grad.addColorStop(0, slope > 0 ? 'rgba(248, 251, 255, 0.84)' : 'rgba(192, 216, 238, 0.36)');
        grad.addColorStop(1, 'rgba(248, 251, 255, 0.0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, 2, snowH);
    }
    ctx.restore();

    // 3) Soft distant Foothills shelf blending into western prairie horizon
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x < W; x += 4) {
      const u = x / (W - 1);
      const env = Math.pow(Math.sin(u * Math.PI), 0.5);
      const hill = (0.14 + 0.16 * vnoise(u * 9.5 + 4.2)) * env;
      ctx.lineTo(x, H * (0.96 - hill * 0.44));
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    const footGrad = ctx.createLinearGradient(0, H * 0.72, 0, H);
    if (isGolden) {
      footGrad.addColorStop(0.0, 'rgba(136, 114, 126, 0.54)');
      footGrad.addColorStop(1.0, 'rgba(232, 184, 150, 0.0)');
    } else {
      footGrad.addColorStop(0.0, 'rgba(110, 144, 168, 0.52)');
      footGrad.addColorStop(1.0, 'rgba(166, 210, 242, 0.0)');
    }
    ctx.fillStyle = footGrad;
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    // Sweet-spot angular height (~3.8–4.4° above horizon so peaks clear Signal Hill cleanly)
    const radius = 19500;
    const height = 1850;
    const arc = Math.PI * 0.92;
    const thetaStart = Math.PI * 1.5 - arc * 0.5;
    const geo = new THREE.CylinderGeometry(radius, radius, height, 64, 1, true, thetaStart, arc);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, height * 0.45 + 30, 0);
    this.worldGroup.add(mesh);
  }

  buildLaunchPad(level) {
    if (level.realSite) {
      if (level.realSite.meta?.skyLaunch) {
        // Elevated mid-air sky launch (no ground ramp)
        return;
      }
      if (level.realSite.meta?.landmark) {
        // Landmark rooftop launch (3D cities): keep the launch deck clean with no windsock
        return;
      }
      // Mountain timber launch ramp positioned on the real ridge facing out over the valley
      const ramp = new THREE.Group();
      ramp.position.set(level.launchX, level.launchY, level.launchZ);
      ramp.rotation.y = level.launchYaw;

      const deckMat = new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.9 });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 1.2, 24), deckMat);
      deck.position.set(0, 0.5, 0);
      ramp.add(deck);

      const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf4f1ea });
      for (const sx of [-6.8, 6.8]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.3, 22), stripeMat);
        stripe.position.set(sx, 0.55, 0);
        ramp.add(stripe);
      }
      this.worldGroup.add(ramp);

      const rx = Math.cos(level.launchYaw) * 14;
      const rz = -Math.sin(level.launchYaw) * 14;
      this.addWindSock(level.launchX + rx, sampleTerrainHeight(level.launchX + rx, level.launchZ + rz, level), level.launchZ + rz);
      this.addWindSock(level.launchX - rx, sampleTerrainHeight(level.launchX - rx, level.launchZ - rz, level), level.launchZ - rz);
      return;
    }

    const cliffY = level.cliffY ?? CLIFF_Y;
    // Runway / launch ramp markers on cliff edge
    const padMat = new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.9 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(22, 0.6, 26), padMat);
    pad.position.set(0, cliffY + 0.15, CLIFF_Z + 12);
    this.worldGroup.add(pad);

    // White edge chevron lines
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf4f1ea });
    for (const sx of [-9, 9]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 24), stripeMat);
      stripe.position.set(sx, cliffY + 0.2, CLIFF_Z + 12);
      this.worldGroup.add(stripe);
    }

    // Wind socks at cliff edge
    this.addWindSock(16, cliffY, CLIFF_Z + 2);
    this.addWindSock(-16, cliffY, CLIFF_Z + 2);
  }

  addWindSock(x, groundY, z) {
    const group = new THREE.Group();
    group.position.set(x, groundY, z);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 12, 6),
      new THREE.MeshStandardMaterial({ color: 0xd8dde3, metalness: 0.5, roughness: 0.4 })
    );
    pole.position.y = 6;
    group.add(pole);

    const sockPivot = new THREE.Group();
    sockPivot.position.y = 11.5;
    group.add(sockPivot);

    const sockGeo = new THREE.ConeGeometry(1.1, 6.5, 8, 1, true);
    sockGeo.rotateX(Math.PI / 2);
    sockGeo.translate(0, 0, 3.25);
    const sock = new THREE.Mesh(
      sockGeo,
      new THREE.MeshStandardMaterial({ color: 0xff6b2b, side: THREE.DoubleSide, roughness: 0.6 })
    );
    sockPivot.add(sock);

    this.worldGroup.add(group);
    this.windSocks.push({ pivot: sockPivot, sock, z });
  }

  buildLandingZone(x, z, level) {
    const gy = sampleTerrainHeight(x, z, level);
    const lzGroup = new THREE.Group();
    lzGroup.position.set(x, gy + 0.8, z);

    // Crisp white landing circle + inner target ring on the official LZ
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(42, 48, 36), ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    lzGroup.add(outerRing);

    const innerRing = new THREE.Mesh(new THREE.RingGeometry(12, 16, 28), ringMat);
    innerRing.rotation.x = -Math.PI / 2;
    lzGroup.add(innerRing);

    // Subtle green landing pad tint inside the circle
    const padDisc = new THREE.Mesh(
      new THREE.CircleGeometry(42, 32),
      new THREE.MeshBasicMaterial({
        color: 0x55a049,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
      })
    );
    padDisc.rotation.x = -Math.PI / 2;
    padDisc.position.y = -0.15;
    lzGroup.add(padDisc);

    this.worldGroup.add(lzGroup);

    // LZ windsock on the edge of the landing circle
    const sockX = x + 56;
    const sockZ = z;
    this.addWindSock(sockX, sampleTerrainHeight(sockX, sockZ, level), sockZ);
  }

  buildPylon(x, z, level, towerColor, beaconColor, kind) {
    const groundY = sampleTerrainHeight(x, z, level);
    const group = new THREE.Group();
    group.position.set(x, groundY, z);

    const isReal = Boolean(level.realSite);
    const height = isReal
      ? kind === 'FINISH'
        ? 520
        : 680
      : kind === 'TURN'
        ? 145
        : 105;
    const segments = 6;
    const segH = height / segments;

    for (let i = 0; i < segments; i++) {
      const rScale = isReal ? (kind === 'FINISH' ? 2.8 : 3.5) : 1;
      const rBot = (5.5 - (i / segments) * 2.5) * rScale;
      const rTop = (5.5 - ((i + 1) / segments) * 2.5) * rScale;
      const segMat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? towerColor : 0xf4f1ea,
        roughness: 0.5,
      });
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segH, 8), segMat);
      seg.position.y = i * segH + segH * 0.5;
      group.add(seg);
    }

    // Glowing beacon orb on top
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(isReal ? (kind === 'FINISH' ? 18 : 24) : 6.5, 0),
      new THREE.MeshBasicMaterial({ color: beaconColor })
    );
    orb.position.y = height + (isReal ? 20 : 7);
    group.add(orb);

    // Translucent vertical light beam for long-range visibility
    const beamH = isReal ? (kind === 'FINISH' ? Math.max(700, level.cloudY - groundY) : 1850) : 230;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(isReal ? 10 : 2.2, isReal ? 10 : 2.2, beamH, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: beaconColor,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = beamH * 0.5;
    group.add(beam);

    // Floating checkpoint ring around pylon
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(level.pylonRadius * 0.85, isReal ? 4.5 : 1.4, 8, 28),
      new THREE.MeshBasicMaterial({
        color: beaconColor,
        transparent: true,
        opacity: 0.55,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = isReal
      ? kind === 'FINISH'
        ? 340
        : 540
      : Math.max(45, CLIFF_Y - groundY - 10);
    group.add(ring);
    this.pylonRings.push({ ring, orb, kind, baseY: ring.position.y });

    this.worldGroup.add(group);
  }

  buildClouds(level) {
    for (const c of level.clouds) {
      const g = new THREE.Group();
      const baseColor = c.isStorm ? 0x3b3648 : 0xf7f9fc;
      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        flatShading: true,
        roughness: 0.95,
      });

      const puffs = 5;
      for (let i = 0; i < puffs; i++) {
        const ang = (i / puffs) * Math.PI * 2 + c.phase;
        const dist = i === 0 ? 0 : c.radius * 0.42;
        const r = i === 0 ? c.radius * 0.55 : c.radius * (0.35 + (i % 2) * 0.1);
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat);
        puff.scale.set(1.25, 0.52, 1.15);
        puff.position.set(Math.cos(ang) * dist, i === 0 ? 4 : -2, Math.sin(ang) * dist);
        g.add(puff);
      }

      // Pre-strike electric glow underneath storm clouds
      let sparkMesh = null;
      if (c.isStorm) {
        sparkMesh = new THREE.Mesh(
          new THREE.ConeGeometry(c.radius * 0.45, 22, 6, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0xaeefff,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        sparkMesh.position.y = -18;
        g.add(sparkMesh);
      }

      g.position.set(c.x, c.y, c.z);
      this.dynamicGroup.add(g);
      this.cloudMeshes.set(c.id, { group: g, mat, sparkMesh });
    }
  }

  buildSinkZones(level) {
    for (const sz of level.sinkZones) {
      const height = Math.max(40, sz.topY - sz.bottomY);
      const g = new THREE.Group();
      g.position.set(sz.x, sz.bottomY + height * 0.5, sz.z);

      const outer = new THREE.Mesh(
        new THREE.CylinderGeometry(sz.radius, sz.radius * 0.88, height, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x8b3f96,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      g.add(outer);

      // Downward-moving purple chevron rings
      const rings = [];
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(sz.radius * 0.62, 0.9, 6, 16),
          new THREE.MeshBasicMaterial({
            color: 0xc06ad1,
            transparent: true,
            opacity: 0.32,
            depthWrite: false,
          })
        );
        ring.rotation.x = Math.PI / 2;
        g.add(ring);
        rings.push(ring);
      }

      this.dynamicGroup.add(g);
      this.sinkMeshes.push({ group: g, rings, sz, height });
    }
  }

  buildDustDevils(level) {
    for (const dd of level.dustDevils) {
      const g = new THREE.Group();
      const funnel = new THREE.Mesh(
        new THREE.CylinderGeometry(dd.radius * 0.95, dd.radius * 0.22, dd.height, 10, 4, true),
        new THREE.MeshBasicMaterial({
          color: 0xd99b52,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      funnel.position.y = dd.height * 0.5;
      g.add(funnel);

      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(dd.radius * 0.45, dd.radius * 0.12, dd.height * 0.92, 8, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xf2cb7e,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      core.position.y = dd.height * 0.46;
      g.add(core);

      this.dynamicGroup.add(g);
      this.devilMeshes.push({ group: g, funnel, dd });
    }
  }

  buildRidgeWisps(level) {
    const wispMat = new THREE.MeshBasicMaterial({
      color: 0xe6f7ff,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (const m of level.mountains) {
      for (let i = 0; i < 6; i++) {
        const wisp = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 16), wispMat);
        this.dynamicGroup.add(wisp);
        this.ridgeWispMeshes.push({ mesh: wisp, mountain: m, index: i });
      }
    }
  }

  createThermalVisual(th) {
    const height = Math.max(40, th.topY - th.bottomY);
    const g = new THREE.Group();

    // Outer soft cyan cylinder
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(th.radius, th.radius * 0.82, height, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x67b6bd,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    outer.position.y = height * 0.5;
    g.add(outer);

    // Brighter white-cyan inner core
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(th.radius * 0.38, th.radius * 0.3, height, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xdcfaff,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    core.position.y = height * 0.5;
    g.add(core);

    // Rising helical rings
    const rings = [];
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(th.radius * 0.68, 0.85, 6, 18),
        new THREE.MeshBasicMaterial({
          color: 0xaef2ff,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
        })
      );
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      rings.push(ring);
    }

    this.dynamicGroup.add(g);
    return { group: g, outer, core, rings, height };
  }

  createBirdVisual(count = 1, scale = 1) {
    const root = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x181614, side: THREE.DoubleSide });
    const members = [];

    for (let i = 0; i < count; i++) {
      const bird = new THREE.Group();
      bird.scale.setScalar(scale * (0.88 + (i % 3) * 0.12));

      const leftWing = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 1.5), mat);
      leftWing.rotation.x = -Math.PI / 2;
      leftWing.position.x = -2.75;

      const rightWing = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 1.5), mat);
      rightWing.rotation.x = -Math.PI / 2;
      rightWing.position.x = 2.75;

      const leftPivot = new THREE.Group();
      leftPivot.add(leftWing);
      const rightPivot = new THREE.Group();
      rightPivot.add(rightWing);

      bird.add(leftPivot, rightPivot);
      root.add(bird);
      members.push({
        bird,
        leftPivot,
        rightPivot,
        phaseOff: i * ((Math.PI * 2) / Math.max(1, count)) + i * 0.45,
        radMult: 0.76 + (i % 3) * 0.2,
        altOff: (i - (count - 1) * 0.5) * (scale > 1 ? 34 : 28),
      });
    }

    this.dynamicGroup.add(root);
    return { group: root, members };
  }

  triggerLightningBolt(fromPos, toPos) {
    if (this.lightningMesh) {
      this.dynamicGroup.remove(this.lightningMesh);
      this.lightningMesh.geometry.dispose();
      this.lightningMesh.material.dispose();
      this.lightningMesh = null;
    }

    const pts = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = new THREE.Vector3().lerpVectors(fromPos, toPos, t);
      if (i > 0 && i < steps) {
        p.x += (Math.random() - 0.5) * 18;
        p.z += (Math.random() - 0.5) * 18;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0xe8fbff, linewidth: 3 });
    this.lightningMesh = new THREE.Line(geo, mat);
    this.lightningMesh.userData.timer = 0.45;
    this.dynamicGroup.add(this.lightningMesh);
  }

  triggerSplash(x, y, z) {
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2 + i * 1.5, 3.6 + i * 1.5, 24),
        new THREE.MeshBasicMaterial({
          color: 0xdff8ff,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, y + 0.25, z);
      this.dynamicGroup.add(ring);
      this.splashRings.push({ mesh: ring, life: 1.1 + i * 0.2, maxLife: 1.3, rate: 10 + i * 4 });
    }
  }

  spawnImpactPuffs(x, y, z, count = 12, scale = 1) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (8 + Math.random() * 18) * (0.45 + scale * 0.55);
      const mesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry((2.2 + Math.random() * 2) * scale, 0),
        new THREE.MeshStandardMaterial({
          color: 0xd9a06c,
          transparent: true,
          opacity: scale < 0.6 ? 0.55 : 0.85,
          roughness: 1,
        })
      );
      mesh.position.set(x, y + 0.8 * scale, z);
      this.dynamicGroup.add(mesh);
      const maxLife = scale < 0.6 ? 0.55 : 1.25;
      this.impactPuffMeshes.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: (6 + Math.random() * 12) * scale,
        vz: Math.sin(ang) * spd,
        life: maxLife * (0.65 + Math.random() * 0.35),
        maxLife,
      });
    }
  }

  syncRemoteWing(remoteRacer, visible) {
    if (!visible) {
      if (this.remoteWing) this.remoteWing.visible = false;
      return;
    }
    const wt = remoteRacer.wing === 'para' ? 'para' : 'hang';
    const cMain = remoteRacer.wingColors?.isCustom ? remoteRacer.wingColors.main : 0x55a049;
    const cAccent = remoteRacer.wingColors?.isCustom ? remoteRacer.wingColors.accent : 0xbfce72;
    const remoteKey = `${wt}:${cMain}:${cAccent}`;
    if (!this.remoteWing || this.remoteWingKey !== remoteKey) {
      if (this.remoteWing) this.scene.remove(this.remoteWing);
      this.remoteWing = createThirdPersonWing(wt, cMain, cAccent);
      this.remoteWingKey = remoteKey;
      this.scene.add(this.remoteWing);
    }
    this.remoteWing.visible = true;
    this.remoteWing.position.set(remoteRacer.x, remoteRacer.y, remoteRacer.z);
    this.remoteWing.rotation.order = 'YXZ';
    this.remoteWing.rotation.y = remoteRacer.yaw;
    this.remoteWing.rotation.x = -remoteRacer.pitch * 0.35;
    this.remoteWing.rotation.z = -remoteRacer.roll;
  }

  updateAndRender(level, localRacer, remoteRacer, opts) {
    const {
      elapsed,
      dt,
      state,
      varioMode,
      showRemote,
    } = opts;

    // 1. Animate clouds
    for (const c of level.clouds) {
      const entry = this.cloudMeshes.get(c.id);
      if (!entry) continue;
      entry.group.position.set(c.x, c.y, c.z);
      if (c.isStorm) {
        const shade = 1 - c.darkness * 0.68;
        entry.mat.color.setRGB(0.32 * shade, 0.28 * shade, 0.42 * shade);
        if (entry.sparkMesh) {
          entry.sparkMesh.material.opacity = c.preStrike ? 0.35 + Math.random() * 0.45 : 0;
          entry.sparkMesh.rotation.y += dt * 8;
        }
      } else {
        const s = 0.72 + (c.maturity ?? 0.8) * 0.38;
        entry.group.scale.setScalar(s);
      }
    }

    // 2. Sync & animate thermals (and soaring birds for Vario Mode)
    const activeThermalIds = new Set();
    const showThermalVisuals = state === 'title' || !varioMode;

    for (const th of level.thermals) {
      if (!th.visible) continue;
      activeThermalIds.add(th.id);

      let tv = this.thermalMeshes.get(th.id);
      if (!tv) {
        tv = this.createThermalVisual(th);
        this.thermalMeshes.set(th.id, tv);
      }
      tv.group.visible = showThermalVisuals;
      tv.group.position.set(th.x, th.bottomY, th.z);
      tv.group.scale.y = Math.max(0.05, th.reveal);

      const isActive = localRacer.activeThermal === th;
      tv.outer.material.opacity = isActive ? 0.2 : 0.12;
      tv.core.material.opacity = isActive ? 0.28 : 0.16;

      tv.rings.forEach((ring, idx) => {
        const cycle = ((elapsed * 0.28 + idx / tv.rings.length + th.phase) % 1);
        ring.position.y = cycle * tv.height;
        ring.material.opacity = Math.sin(cycle * Math.PI) * (isActive ? 0.55 : 0.32);
      });

      // Soaring birds (always visible when th.hasBird; 2 staggered birds on procedural, 3-bird kettles on real/city sites)
      if (th.hasBird) {
        let bv = this.birdMeshes.get(th.id);
        if (!bv) {
          bv = this.createBirdVisual(level.realSite ? 3 : 2, level.realSite ? 2.3 : 1.0);
          this.birdMeshes.set(th.id, bv);
        }
        const baseR = th.radius * 0.52;
        const baseY = level.realSite
          ? Math.min(
              th.topY - 60,
              th.bottomY +
                Math.max(
                  105,
                  Math.min(540, (level.launchY || 320) * (0.42 + th.birdAlt * 0.72))
                )
            )
          : th.bottomY + (th.topY - th.bottomY) * th.birdAlt;

        const minBirdClearance = level.realSite ? 45 : 42;
        for (const m of bv.members) {
          const ang = elapsed * (level.realSite ? 0.72 : 1.15) + th.birdPhase + m.phaseOff;
          const r = baseR * m.radMult;
          const bx = th.x + Math.cos(ang) * r;
          const bz = th.z + Math.sin(ang) * r;
          const groundAtBird = sampleTerrainHeight(bx, bz, level);
          const rawY = baseY + m.altOff + Math.sin(elapsed * 0.9 + th.birdPhase + m.phaseOff) * 8;
          const by = Math.min(th.topY - 12, Math.max(groundAtBird + minBirdClearance, rawY));
          m.bird.position.set(bx, by, bz);
          m.bird.rotation.y = -ang;
          m.bird.rotation.z = 0.35; // Banked into circle
          const flap = Math.sin(elapsed * 4.2 + th.birdPhase + m.phaseOff) * 0.22;
          m.leftPivot.rotation.z = flap;
          m.rightPivot.rotation.z = -flap;
        }
      }
    }

    // Cleanup expired thermals/birds and dispose their GPU buffers
    for (const [id, tv] of this.thermalMeshes.entries()) {
      if (!activeThermalIds.has(id)) {
        this.dynamicGroup.remove(tv.group);
        this.disposeObject(tv.group);
        this.thermalMeshes.delete(id);
      }
    }
    for (const [id, bv] of this.birdMeshes.entries()) {
      if (!activeThermalIds.has(id)) {
        this.dynamicGroup.remove(bv.group);
        this.disposeObject(bv.group);
        this.birdMeshes.delete(id);
      }
    }

    // 3. Sink zones
    for (const item of this.sinkMeshes) {
      item.group.visible = showThermalVisuals;
      item.rings.forEach((ring, idx) => {
        const cycle = 1 - ((elapsed * 0.34 + idx / item.rings.length + item.sz.phase) % 1);
        ring.position.y = (cycle - 0.5) * item.height;
        ring.material.opacity = Math.sin(cycle * Math.PI) * 0.34;
      });
    }

    // 4. Dust devils
    for (const item of this.devilMeshes) {
      const gy = sampleTerrainHeight(item.dd.x, item.dd.z, level);
      item.group.position.set(item.dd.x, gy, item.dd.z);
      item.funnel.rotation.y += dt * 6.5;
    }

    // 5. Windward ridge wisps
    for (const w of this.ridgeWispMeshes) {
      w.mesh.visible = showThermalVisuals;
      if (!showThermalVisuals) continue;
      const m = w.mountain;
      const wind = getWindAt(level, m.z);
      const wspd = Math.hypot(wind.wx, wind.wz);
      if (wspd < 1.2) {
        w.mesh.visible = false;
        continue;
      }
      // Place wisps on the windward face of the mountain / cross-valley ridge
      let wx;
      let wz;
      if (m.isRidge) {
        wx = -250 + (w.index / 5) * 500 + Math.sin(w.index * 2.1 + m.seed) * 28;
        const windSign = wind.wz >= 0 ? -1 : 1; // Wind blowing toward +Z hits -Z slope, and vice versa
        const slopeFrac = 0.35 + ((w.index * 0.17) % 0.36);
        wz = m.z + windSign * m.rz * slopeFrac;
      } else {
        const windAng = Math.atan2(-wind.wz, -wind.wx);
        const spread = (w.index / 5 - 0.5) * 1.1;
        const ang = windAng + spread;
        const distFactor = 0.45 + ((w.index * 0.17) % 0.35);
        wx = m.x + Math.cos(ang) * m.rx * distFactor;
        wz = m.z + Math.sin(ang) * m.rz * distFactor;
      }
      const gy = sampleTerrainHeight(wx, wz, level);
      const rise = ((elapsed * 0.45 + w.index * 0.2) % 1) * 32;
      w.mesh.position.set(wx, gy + 6 + rise, wz);
      w.mesh.lookAt(this.camera.position.x, gy + 6 + rise, this.camera.position.z);
    }

    // 6. Wind socks & pylon rings
    for (const ws of this.windSocks) {
      const wind = getWindAt(level, ws.z);
      const ang = Math.atan2(wind.wx, wind.wz);
      ws.pivot.rotation.y = ang + Math.sin(elapsed * 5 + ws.z) * 0.08;
      const spd = Math.hypot(wind.wx, wind.wz);
      ws.sock.scale.z = 0.55 + Math.min(0.65, spd * 0.06);
    }

    for (const pr of this.pylonRings) {
      pr.orb.rotation.y += dt * 1.4;
      pr.ring.position.y = pr.baseY + Math.sin(elapsed * 2.2) * 3.5;
    }

    // 6b. Ambient NPC hang gliders & paragliders on real-world soaring sites
    if (this.ambientGliders.length > 0) {
      const maxY = (level.maxFlightY || 1800) - 70;
      const samplePos = (npc, u) => {
        const ang = u * npc.dir;
        if (npc.pattern === 'circle') {
          return {
            x: npc.cx + Math.cos(ang) * npc.rx,
            z: npc.cz + Math.sin(ang) * npc.rz,
          };
        }
        // Smooth elongated ridge-soaring oval (no sharp figure-8 whips)
        const lx = Math.cos(ang) * npc.rx;
        const lz = Math.sin(ang) * npc.rz;
        const ca = Math.cos(npc.axisYaw);
        const sa = Math.sin(npc.axisYaw);
        return {
          x: npc.cx + lx * ca - lz * sa,
          z: npc.cz + lx * sa + lz * ca,
        };
      };

      const stepDt = Math.min(0.1, Math.max(0, dt));
      for (const npc of this.ambientGliders) {
        // Advance curve parameter at constant real-world cruising speed
        const dU = 0.015;
        const pNow = samplePos(npc, npc.param);
        const pStep = samplePos(npc, npc.param + dU);
        const dsDu = Math.max(10, Math.hypot(pStep.x - pNow.x, pStep.z - pNow.z) / dU);
        npc.param += (npc.cruiseSpeed / dsDu) * stepDt;

        const p0 = samplePos(npc, npc.param);
        const p1 = samplePos(npc, npc.param + 0.03);
        const p2 = samplePos(npc, npc.param + 0.06);
        const vx = p1.x - p0.x;
        const vz = p1.z - p0.z;
        const yaw = Math.atan2(-vx, -vz);

        // Smooth coordinated bank angle from local turn curvature
        const yawNext = Math.atan2(-(p2.x - p1.x), -(p2.z - p1.z));
        let dYaw = yawNext - yaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;
        const ds = Math.max(1, Math.hypot(vx, vz));
        const curvature = dYaw / ds;
        // Coordinated bank: tan(bank) ≈ v^2 * curvature / g (clamped to a calm 26°)
        const targetBank = Math.max(-0.45, Math.min(0.45, -curvature * npc.cruiseSpeed * 2.2));
        npc.curBank += (targetBank - npc.curBank) * Math.min(1, stepDt * 2.6);

        const groundY = sampleTerrainHeight(p0.x, p0.z, level);
        const targetY = Math.min(
          maxY,
          Math.max(groundY + 105, npc.baseY + Math.sin(elapsed * 0.055 + npc.phase) * npc.altAmp)
        );
        const prevY = npc.curY;
        npc.curY += (targetY - npc.curY) * Math.min(1, stepDt * 1.4);
        const vyEst = stepDt > 0.001 ? (npc.curY - prevY) / stepDt : 0;

        npc.mesh.position.set(p0.x, npc.curY, p0.z);
        npc.mesh.rotation.y = yaw;
        npc.mesh.rotation.z = -npc.curBank;
        npc.mesh.rotation.x = Math.max(-0.08, Math.min(0.08, -vyEst * 0.015 + 0.02));
      }
    }

    // 7. Lightning bolt fade
    if (this.lightningMesh) {
      this.lightningMesh.userData.timer -= dt;
      if (this.lightningMesh.userData.timer <= 0) {
        this.dynamicGroup.remove(this.lightningMesh);
        this.lightningMesh.geometry.dispose();
        this.lightningMesh.material.dispose();
        this.lightningMesh = null;
      }
    }

    // 8. Impact dust puffs
    for (let i = this.impactPuffMeshes.length - 1; i >= 0; i--) {
      const p = this.impactPuffMeshes[i];
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 18 * dt;
      p.mesh.scale.multiplyScalar(1 + dt * 1.2);
      p.life -= dt;
      p.mesh.material.opacity = Math.max(0, (p.life / p.maxLife) * 0.85);
      if (p.life <= 0) {
        this.dynamicGroup.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.impactPuffMeshes.splice(i, 1);
      }
    }

    // 8b. Water splash rings
    for (let i = this.splashRings.length - 1; i >= 0; i--) {
      const sr = this.splashRings[i];
      sr.mesh.scale.addScalar(dt * sr.rate * 0.35);
      sr.life -= dt;
      sr.mesh.material.opacity = Math.max(0, (sr.life / sr.maxLife) * 0.85);
      if (sr.life <= 0) {
        this.dynamicGroup.remove(sr.mesh);
        sr.mesh.geometry.dispose();
        sr.mesh.material.dispose();
        this.splashRings.splice(i, 1);
      }
    }

    // 9. Camera & Cockpit positioning
    if (state === 'title') {
      this.cockpitHolder.visible = false;
      if (this.playerThirdWing) this.playerThirdWing.visible = false;
      if (level.realSite) {
        // Scenic panoramic sweep high above Mount 7 looking down into the deep Columbia Valley
        const ang = elapsed * 0.11;
        const cx = level.launchX - Math.sin(level.launchYaw) * 950 + Math.cos(ang) * 750;
        const cz = level.launchZ - Math.cos(level.launchYaw) * 950 + Math.sin(ang) * 750;
        this.camera.position.set(cx, level.launchY + 210, cz);
        this.camera.lookAt(
          level.pylonX * 0.55 + level.launchX * 0.45,
          level.launchY * 0.22,
          level.pylonZ * 0.55 + level.launchZ * 0.45
        );
      } else {
        const cliffY = level.cliffY ?? CLIFF_Y;
        const orbitZ = -260 - ((elapsed * 32) % Math.max(400, Math.min(2000, level.length - 420)));
        const orbitX = Math.sin(elapsed * 0.18) * 140;
        const orbitY = cliffY + 25 + Math.sin(elapsed * 0.3) * 14;
        this.camera.position.set(orbitX, orbitY, orbitZ);
        this.camera.lookAt(0, cliffY * 0.45, orbitZ - 260);
      }
    } else {
      const wingType = localRacer.wing === 'para' ? 'para' : 'hang';
      const isFpv = this.cameraMode === 'fpv';
      const isWrecked = localRacer.state === 'crashing' || localRacer.state === 'crashed';

      this.cockpitHolder.visible = isFpv && !isWrecked;
      this.hangCockpit.root.visible = wingType === 'hang';
      this.paraCockpit.root.visible = wingType === 'para';

      if (wingType === 'hang') this.hangCockpit.update(localRacer, elapsed);
      else this.paraCockpit.update(localRacer, elapsed);

      // Smooth damped camera roll/pitch for comfort
      this.smoothedRoll += (localRacer.roll - this.smoothedRoll) * Math.min(1, dt * 7);
      this.smoothedPitch += (localRacer.pitch - this.smoothedPitch) * Math.min(1, dt * 6);

      if (isWrecked) {
        // Flip the glider upside-down and leave it wrecked on the terrain (no explosion)
        const cMain = localRacer.wingColors?.main ?? 0xe64833;
        const cAccent = localRacer.wingColors?.accent ?? 0xf7c948;
        const wingKey = `${wingType}:${cMain}:${cAccent}`;
        if (!this.playerThirdWing || this.playerThirdWingKey !== wingKey) {
          if (this.playerThirdWing) this.scene.remove(this.playerThirdWing);
          this.playerThirdWing = createThirdPersonWing(wingType, cMain, cAccent);
          this.playerThirdWingKey = wingKey;
          this.scene.add(this.playerThirdWing);
        }
        const rawT = localRacer.state === 'crashed' ? 1 : localRacer.crashProgress || 0;
        const flipT = 1 - Math.pow(1 - rawT, 3); // Ease-out flip
        const groundY = sampleLandingSurfaceHeight(localRacer.x, localRacer.z, level);

        this.playerThirdWing.visible = true;
        // Slight bounce up while flipping over, then settle wrecked onto the ground
        const hopY = Math.sin(flipT * Math.PI) * 2.2;
        this.playerThirdWing.position.set(localRacer.x, groundY + 1.4 + hopY, localRacer.z);
        this.playerThirdWing.rotation.order = 'YXZ';
        this.playerThirdWing.rotation.y = localRacer.yaw + flipT * 0.45;
        this.playerThirdWing.rotation.x = flipT * 0.35;
        this.playerThirdWing.rotation.z = -(this.smoothedRoll + (Math.PI * 0.96 - this.smoothedRoll) * flipT);
        // Crumpled/bent wreck silhouette without exploding
        this.playerThirdWing.scale.set(
          1 - flipT * 0.08,
          1 - flipT * (wingType === 'para' ? 0.45 : 0.25),
          1 - flipT * 0.06
        );

        const camDist = 6 + flipT * 10;
        const baseElev = Math.atan2(3.2 + flipT * 3.8, camDist);
        const orbitYaw = localRacer.yaw + this.lookYawOffset;
        const orbitElev = Math.max(0.08, Math.min(1.18, baseElev - this.lookPitchOffset));
        const horiz = Math.cos(orbitElev) * camDist;
        const camX = localRacer.x + Math.sin(orbitYaw) * horiz;
        const camZ = localRacer.z + Math.cos(orbitYaw) * horiz;
        const camGround = sampleTerrainHeight(camX, camZ, level);
        const camY = Math.max(groundY + 1.2 + Math.sin(orbitElev) * camDist, camGround + 1.5);
        this.camera.position.set(camX, camY, camZ);
        this.camera.lookAt(localRacer.x, groundY + 1.2, localRacer.z);
      } else if (isFpv) {
        if (this.playerThirdWing) {
          this.playerThirdWing.visible = false;
          this.playerThirdWing.scale.set(1, 1, 1);
        }

        const isRunning = localRacer.state === 'running';
        const runBob =
          isRunning && !localRacer.stumbled
            ? Math.abs(Math.sin((localRacer.runoutPhase || 0) * Math.PI)) *
              Math.min(0.42, (localRacer.groundSpeed || 0) * 0.018)
            : 0;
        const stumbleDip = localRacer.stumbled
          ? Math.sin(Math.min(1, 1 - (localRacer.stumbleTimer || 0) / 0.72) * Math.PI)
          : 0;

        this.camera.position.set(localRacer.x, localRacer.y + runBob - stumbleDip * 1.15, localRacer.z);
        this.cockpitHolder.position.set(localRacer.x, localRacer.y + runBob - stumbleDip * 1.15, localRacer.z);
        if (localRacer.state === 'falling') {
          this.camera.rotation.y = localRacer.yaw + localRacer.tumbleRoll * 0.4;
          this.camera.rotation.x = -0.35 + Math.sin(localRacer.tumblePitch) * 0.65;
          this.camera.rotation.z = Math.cos(localRacer.tumbleRoll) * 0.85;
          this.cockpitHolder.rotation.copy(this.camera.rotation);
        } else {
          // Glider & control bar stay locked to the aircraft's flight heading & bank
          this.cockpitHolder.rotation.y = localRacer.yaw;
          this.cockpitHolder.rotation.x = -this.smoothedPitch * 0.24 - stumbleDip * 0.28;
          this.cockpitHolder.rotation.z = -this.smoothedRoll * 0.7 + stumbleDip * 0.18;

          // Pilot head view rotates independently (W/A/S/D glance, mouse-drag, subtle look-into-turn)
          const turnLead = -this.smoothedRoll * 0.16;
          this.camera.rotation.y = localRacer.yaw + turnLead + this.lookYawOffset;
          this.camera.rotation.x = -this.smoothedPitch * 0.24 + this.lookPitchOffset - stumbleDip * 0.34;
          this.camera.rotation.z = -this.smoothedRoll * 0.7 + stumbleDip * 0.22;
        }
      } else {
        // 3rd-person chase camera
        const cMain = localRacer.wingColors?.main ?? 0xe64833;
        const cAccent = localRacer.wingColors?.accent ?? 0xf7c948;
        const wingKey = `${wingType}:${cMain}:${cAccent}`;
        if (!this.playerThirdWing || this.playerThirdWingKey !== wingKey) {
          if (this.playerThirdWing) this.scene.remove(this.playerThirdWing);
          this.playerThirdWing = createThirdPersonWing(wingType, cMain, cAccent);
          this.playerThirdWingKey = wingKey;
          this.scene.add(this.playerThirdWing);
        }
        const isRunning = localRacer.state === 'running';
        const stumbleDip = localRacer.stumbled
          ? Math.sin(Math.min(1, 1 - (localRacer.stumbleTimer || 0) / 0.72) * Math.PI)
          : 0;
        const runBob =
          isRunning && !localRacer.stumbled
            ? Math.abs(Math.sin((localRacer.runoutPhase || 0) * Math.PI)) *
              Math.min(0.45, (localRacer.groundSpeed || 0) * 0.018)
            : 0;

        this.playerThirdWing.visible = true;
        this.playerThirdWing.scale.set(1, 1, 1);
        this.playerThirdWing.position.set(localRacer.x, localRacer.y + runBob - stumbleDip * 0.9, localRacer.z);
        this.playerThirdWing.rotation.order = 'YXZ';
        this.playerThirdWing.rotation.y = localRacer.yaw;
        this.playerThirdWing.rotation.x =
          localRacer.state === 'falling'
            ? localRacer.tumblePitch
            : -this.smoothedPitch * 0.35 - stumbleDip * 0.38;
        this.playerThirdWing.rotation.z =
          localRacer.state === 'falling' ? localRacer.tumbleRoll : -this.smoothedRoll + stumbleDip * 0.2;

        // Animate running legs & upright posture during landing runout!
        const pilotObj = this.playerThirdWing.userData?.pilot;
        if (pilotObj?.userData?.legPivots) {
          const [legL, legR] = pilotObj.userData.legPivots;
          if (isRunning && !localRacer.stumbled && (localRacer.groundSpeed || 0) > 1.0) {
            const amp = Math.min(0.75, 0.28 + (localRacer.groundSpeed || 0) * 0.022);
            const swing = Math.sin((localRacer.runoutPhase || 0) * Math.PI) * amp;
            legL.rotation.x = swing;
            legR.rotation.x = -swing;
            pilotObj.rotation.x = pilotObj.userData.pose === 'prone' ? 0.35 : 0.08;
          } else {
            legL.rotation.x *= 0.8;
            legR.rotation.x *= 0.8;
            pilotObj.rotation.x *= 0.8;
          }
        }

        // Orbit chase camera smoothly (full 360° with mouse drag, Q/E glance, or gamepad stick)
        const orbitYaw = localRacer.yaw + this.lookYawOffset;
        const orbitElev = Math.max(-0.45, Math.min(1.15, 0.32 - this.lookPitchOffset));
        const dist = 16.8;
        const horiz = Math.cos(orbitElev) * dist;
        const camX = localRacer.x + Math.sin(orbitYaw) * horiz;
        const camZ = localRacer.z + Math.cos(orbitYaw) * horiz;
        const camGround = sampleTerrainHeight(camX, camZ, level);
        const camY = Math.max(localRacer.y + Math.sin(orbitElev) * dist, camGround + 1.5);
        this.camera.position.set(camX, camY, camZ);
        this.camera.lookAt(localRacer.x, localRacer.y + 0.5, localRacer.z);
      }
    }

    // 10. Sync remote/AI opponent glider if active
    this.syncRemoteWing(remoteRacer, Boolean(showRemote && state !== 'title'));

    // 10b. Update glider ground shadow (fades in smoothly below 140u AGL for landing approach)
    if (state !== 'title' && localRacer.state !== 'crashed' && !localRacer.splashed) {
      const groundY = sampleLandingSurfaceHeight(localRacer.x, localRacer.z, level);
      const agl = Math.max(0, localRacer.y - groundY);
      if (agl < 140) {
        const wantGeo = localRacer.wing === 'para' ? this.paraShadowGeo : this.hangShadowGeo;
        if (this.gliderShadow.geometry !== wantGeo) {
          this.gliderShadow.geometry = wantGeo;
        }
        const prox = 1 - agl / 140;
        this.gliderShadow.visible = true;
        this.gliderShadow.position.set(localRacer.x, groundY + 0.4, localRacer.z);
        this.gliderShadow.rotation.y = localRacer.yaw;
        const spread = 1.0 + (1 - prox) * 0.75;
        this.gliderShadow.scale.set(spread, 1, spread);
        this.gliderShadowMat.opacity = prox * prox * 0.48;
      } else {
        this.gliderShadow.visible = false;
      }
    } else {
      this.gliderShadow.visible = false;
    }

    // 10c. Update high-speed air-mote wind streaks around the glider
    const flyingNow = state === 'playing' && localRacer.state === 'flying';
    const spdMag = flyingNow ? Math.hypot(localRacer.vx, localRacer.vy, localRacer.vz) : 0;
    const speedFactor = Math.max(0, Math.min(1, (spdMag - 16) / 30));
    if (flyingNow && speedFactor > 0.04) {
      this.windStreaks.visible = true;
      this.windStreakMat.opacity = 0.06 + speedFactor * 0.24;
      const posAttr = this.windStreaks.geometry.attributes.position;
      const half = this.streakBox * 0.5;
      const halfY = 16;
      const streakLen = 1.4 + speedFactor * 4.2;
      const invSpd = 1 / Math.max(1, spdMag);
      const dirX = localRacer.vx * invSpd;
      const dirY = localRacer.vy * invSpd;
      const dirZ = localRacer.vz * invSpd;

      for (let i = 0; i < this.streakCount; i++) {
        const a = this.streakAnchors[i];
        a.ox -= localRacer.vx * dt * 0.95;
        a.oy -= localRacer.vy * dt * 0.95;
        a.oz -= localRacer.vz * dt * 0.95;
        if (a.ox > half) a.ox -= this.streakBox;
        else if (a.ox < -half) a.ox += this.streakBox;
        if (a.oy > halfY) a.oy -= halfY * 2;
        else if (a.oy < -halfY) a.oy += halfY * 2;
        if (a.oz > half) a.oz -= this.streakBox;
        else if (a.oz < -half) a.oz += this.streakBox;

        const wx = localRacer.x + a.ox;
        const wy = localRacer.y + a.oy;
        const wz = localRacer.z + a.oz;
        posAttr.setXYZ(i * 2, wx, wy, wz);
        posAttr.setXYZ(i * 2 + 1, wx - dirX * streakLen, wy - dirY * streakLen, wz - dirZ * streakLen);
      }
      posAttr.needsUpdate = true;
    } else {
      this.windStreaks.visible = false;
    }

    // Keep sky dome & sun centered on camera for arbitrarily long courses
    this.skyMesh.position.copy(this.camera.position);
    this.sunDisc.position
      .copy(this.camera.position)
      .addScaledVector(this.sunUnitDir, 32000);
    this.sunDisc.lookAt(this.camera.position);

    this.renderer.render(this.scene, this.camera);
  }
}
