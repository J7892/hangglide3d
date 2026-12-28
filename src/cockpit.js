// First-Person Cockpit Rigs & Third-Person 3D Wing Models (Hang Glider & Paraglider)
import * as THREE from 'three';

function createTubeBetween(p1, p2, radius, material) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, 8);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * First-person Hang Glider cockpit positioned around camera origin (0, 0, 0) looking down -Z.
 */
export function createHangGliderCockpit() {
  const root = new THREE.Group();
  const frameGroup = new THREE.Group();
  root.add(frameGroup);

  const aluMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde3,
    metalness: 0.7,
    roughness: 0.3,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x22252b,
    roughness: 0.85,
  });
  const wingSailMat = new THREE.MeshStandardMaterial({
    color: 0xe64833,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const accentSailMat = new THREE.MeshStandardMaterial({
    color: 0xf7c948,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0xf4f1ea,
    roughness: 0.4,
  });

  // A-frame Control Bar (Base tube in front of pilot)
  const barL = new THREE.Vector3(-0.78, -0.52, -1.08);
  const barR = new THREE.Vector3(0.78, -0.52, -1.08);
  const apex = new THREE.Vector3(0, 0.72, -0.88);
  const noseTip = new THREE.Vector3(0, 0.78, -2.55);
  const tipL = new THREE.Vector3(-3.6, 0.72, 0.45);
  const tipR = new THREE.Vector3(3.6, 0.72, 0.45);
  const keelBack = new THREE.Vector3(0, 0.76, 0.55);

  frameGroup.add(createTubeBetween(barL, barR, 0.022, aluMat));
  // Left & right foam grips on control bar
  frameGroup.add(
    createTubeBetween(
      new THREE.Vector3(-0.62, -0.52, -1.08),
      new THREE.Vector3(-0.22, -0.52, -1.08),
      0.028,
      gripMat
    )
  );
  frameGroup.add(
    createTubeBetween(
      new THREE.Vector3(0.22, -0.52, -1.08),
      new THREE.Vector3(0.62, -0.52, -1.08),
      0.028,
      gripMat
    )
  );

  // A-frame downtubes
  frameGroup.add(createTubeBetween(barL, apex, 0.02, aluMat));
  frameGroup.add(createTubeBetween(barR, apex, 0.02, aluMat));

  // Keel & leading edge spars
  frameGroup.add(createTubeBetween(noseTip, keelBack, 0.026, aluMat));
  frameGroup.add(createTubeBetween(noseTip, tipL, 0.026, aluMat));
  frameGroup.add(createTubeBetween(noseTip, tipR, 0.026, aluMat));

  // Nose cone
  const coneGeo = new THREE.ConeGeometry(0.11, 0.34, 8);
  coneGeo.rotateX(-Math.PI / 2);
  const cone = new THREE.Mesh(coneGeo, noseMat);
  cone.position.set(0, 0.78, -2.5);
  frameGroup.add(cone);

  // Delta wing sail (left & right panels + yellow leading-edge stripe)
  const makeTri = (a, b, c, mat) => {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b, c]);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  };
  const midL = new THREE.Vector3(-1.85, 0.75, -1.0);
  const midR = new THREE.Vector3(1.85, 0.75, -1.0);
  const innerL = new THREE.Vector3(-1.3, 0.76, -0.15);
  const innerR = new THREE.Vector3(1.3, 0.76, -0.15);

  frameGroup.add(makeTri(noseTip, midL, innerL, accentSailMat));
  frameGroup.add(makeTri(noseTip, innerR, midR, accentSailMat));
  frameGroup.add(makeTri(noseTip, innerL, keelBack, wingSailMat));
  frameGroup.add(makeTri(noseTip, keelBack, innerR, wingSailMat));
  frameGroup.add(makeTri(midL, tipL, innerL, wingSailMat));
  frameGroup.add(makeTri(midR, innerR, tipR, wingSailMat));

  // Flight instrument pod mounted on right downtube
  const pod = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.18, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.6 })
  );
  pod.position.set(0.46, -0.02, -0.99);
  pod.rotation.y = -0.35;
  frameGroup.add(pod);

  const varioLedMat = new THREE.MeshBasicMaterial({ color: 0x67b6bd });
  const varioLed = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.01), varioLedMat);
  varioLed.position.set(0, 0.04, 0.026);
  pod.add(varioLed);

  return {
    root,
    frameGroup,
    varioLedMat,
    update(racer, elapsed) {
      // Physical weight-shift feel: pushing bar forward flares, pulling bar in dives
      const targetZ = racer.pitch * 0.14;
      const targetX = -racer.roll * 0.22;
      frameGroup.position.x += (targetX - frameGroup.position.x) * 0.18;
      frameGroup.position.z += (targetZ - frameGroup.position.z) * 0.18;

      // Subtle buffet vibration near stall
      if (racer.buffetAmount > 0.02) {
        const shake = racer.buffetAmount * 0.018;
        frameGroup.position.y = Math.sin(elapsed * 55) * shake;
        frameGroup.rotation.z = Math.cos(elapsed * 47) * shake * 1.4;
      } else {
        frameGroup.position.y *= 0.85;
        frameGroup.rotation.z *= 0.85;
      }

      // Vario LED color feedback
      if (racer.staticCharge > 0.45 && Math.floor(elapsed * 14) % 2 === 0) {
        varioLedMat.color.setHex(0xffffff);
      } else if (racer.vy > 1.2) {
        varioLedMat.color.setHex(0x94e089);
      } else if (racer.vy < -4.5) {
        varioLedMat.color.setHex(0xe04838);
      } else {
        varioLedMat.color.setHex(0x67b6bd);
      }
    },
  };
}

/**
 * First-person Paraglider cockpit: overhead curved multi-cell canopy, risers & brake toggles.
 */
export function createParagliderCockpit() {
  const root = new THREE.Group();
  const canopyGroup = new THREE.Group();
  root.add(canopyGroup);

  const riserMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.8 });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0.45 });
  const toggleMat = new THREE.MeshStandardMaterial({ color: 0xf7c948, roughness: 0.45 });
  const cellMatA = new THREE.MeshStandardMaterial({ color: 0x2b8cbe, roughness: 0.5, side: THREE.DoubleSide });
  const cellMatB = new THREE.MeshStandardMaterial({ color: 0xf7c948, roughness: 0.5, side: THREE.DoubleSide });

  // Left & Right risers positioned clearly in forward peripheral vision
  const shL = new THREE.Vector3(-0.56, -0.55, -0.88);
  const shR = new THREE.Vector3(0.56, -0.55, -0.88);
  const risTopL = new THREE.Vector3(-0.62, 0.42, -0.96);
  const risTopR = new THREE.Vector3(0.62, 0.42, -0.96);
  canopyGroup.add(createTubeBetween(shL, risTopL, 0.018, riserMat));
  canopyGroup.add(createTubeBetween(shR, risTopR, 0.018, riserMat));

  // Brake toggles (animated with bank & flare)
  const toggleL = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 12), toggleMat);
  toggleL.position.set(-0.56, -0.04, -0.94);
  canopyGroup.add(toggleL);

  const toggleR = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 12), toggleMat);
  toggleR.position.set(0.56, -0.04, -0.94);
  canopyGroup.add(toggleR);

  // Curved paraglider canopy arched overhead & slightly forward so leading edge is visible in FPV
  const cellCount = 9;
  const arcRadius = 2.6;
  const arcSpan = Math.PI * 0.64;
  const linePoints = [];

  for (let i = 0; i < cellCount; i++) {
    const t0 = -0.5 + i / cellCount;
    const t1 = -0.5 + (i + 1) / cellCount;
    const a0 = t0 * arcSpan;
    const a1 = t1 * arcSpan;

    const x0 = Math.sin(a0) * arcRadius;
    const y0 = Math.cos(a0) * arcRadius - 1.15;
    const x1 = Math.sin(a1) * arcRadius;
    const y1 = Math.cos(a1) * arcRadius - 1.15;

    const chord = 1.2 - Math.abs((t0 + t1) * 0.5) * 0.48;
    const zLead = -2.25 - chord * 0.35;
    const zTrail = zLead + chord;

    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x0, y0, zLead),
      new THREE.Vector3(x1, y1, zLead),
      new THREE.Vector3(x1, y1 - 0.08, zTrail),
      new THREE.Vector3(x0, y0, zLead),
      new THREE.Vector3(x1, y1 - 0.08, zTrail),
      new THREE.Vector3(x0, y0 - 0.08, zTrail),
    ]);
    geo.computeVertexNormals();
    const mat = i % 2 === 0 ? cellMatA : cellMatB;
    canopyGroup.add(new THREE.Mesh(geo, mat));

    // Suspension lines from risers up to canopy cells
    const riserAnchor = t0 + t1 < 0 ? risTopL : risTopR;
    linePoints.push(
      riserAnchor.clone(),
      new THREE.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, zLead + chord * 0.45)
    );
  }

  const linesGeo = new THREE.BufferGeometry().setFromPoints(linePoints);
  canopyGroup.add(new THREE.LineSegments(linesGeo, lineMat));

  // Lap flight deck with vario LED
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.06, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.7 })
  );
  deck.position.set(0, -0.58, -0.88);
  deck.rotation.x = 0.42;
  canopyGroup.add(deck);

  const varioLedMat = new THREE.MeshBasicMaterial({ color: 0x67b6bd });
  const varioLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 0.03), varioLedMat);
  varioLed.position.set(0, 0.032, -0.02);
  deck.add(varioLed);

  return {
    root,
    canopyGroup,
    varioLedMat,
    update(racer, elapsed) {
      // Brake toggles pull down on turn / flare
      const flarePull = Math.max(0, -racer.pitch) * 0.18;
      const leftPull = Math.max(0, -racer.roll) * 0.28 + flarePull;
      const rightPull = Math.max(0, racer.roll) * 0.28 + flarePull;
      toggleL.position.y = -0.04 - leftPull;
      toggleR.position.y = -0.04 - rightPull;

      // Canopy swings slightly with pendulum lag
      canopyGroup.rotation.x = -racer.pitch * 0.08;

      if (racer.buffetAmount > 0.02) {
        const shake = racer.buffetAmount * 0.022;
        canopyGroup.position.y = Math.sin(elapsed * 48) * shake;
      } else {
        canopyGroup.position.y *= 0.85;
      }

      if (racer.staticCharge > 0.45 && Math.floor(elapsed * 14) % 2 === 0) {
        varioLedMat.color.setHex(0xffffff);
      } else if (racer.vy > 1.2) {
        varioLedMat.color.setHex(0x94e089);
      } else if (racer.vy < -4.5) {
        varioLedMat.color.setHex(0xe04838);
      } else {
        varioLedMat.color.setHex(0x67b6bd);
      }
    },
  };
}

/**
 * Full 3rd-person glider/paraglider mesh (for Chase Camera toggle & 2P Network opponent).
 */
export function createThirdPersonWing(wingType = 'hang', primaryColor = 0xe64833, accentColor = 0xf7c948) {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x222630, roughness: 0.7 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4 });
  const sailMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });

  if (wingType === 'para') {
    // Seated pilot in harness
    const pilot = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 1.0), bodyMat);
    pilot.position.set(0, -1.6, 0);
    group.add(pilot);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 8), helmetMat);
    head.position.set(0, -0.75, -0.1);
    group.add(head);

    // Horizontally arched multi-cell paraglider canopy overhead + suspension lines
    const cellCount = 9;
    const arcR = 5.4;
    const arcSpan = Math.PI * 0.62;
    const linePts = [];
    const lineMat = new THREE.LineBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0.65 });

    for (let i = 0; i < cellCount; i++) {
      const t0 = -0.5 + i / cellCount;
      const t1 = -0.5 + (i + 1) / cellCount;
      const a0 = t0 * arcSpan;
      const a1 = t1 * arcSpan;

      const x0 = Math.sin(a0) * arcR;
      const y0 = Math.cos(a0) * arcR - 1.5;
      const x1 = Math.sin(a1) * arcR;
      const y1 = Math.cos(a1) * arcR - 1.5;

      const chord = 2.4 - Math.abs((t0 + t1) * 0.5) * 1.1;
      const zLead = -chord * 0.55;
      const zTrail = chord * 0.45;

      const cellGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x0, y0, zLead),
        new THREE.Vector3(x1, y1, zLead),
        new THREE.Vector3(x1, y1 - 0.18, zTrail),
        new THREE.Vector3(x0, y0, zLead),
        new THREE.Vector3(x1, y1 - 0.18, zTrail),
        new THREE.Vector3(x0, y0 - 0.18, zTrail),
      ]);
      cellGeo.computeVertexNormals();
      group.add(new THREE.Mesh(cellGeo, i % 2 === 0 ? sailMat : trimMat));

      const anchor = new THREE.Vector3(t0 + t1 < 0 ? -0.45 : 0.45, -1.1, 0);
      linePts.push(anchor, new THREE.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0));
    }
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(linePts), lineMat));
  } else {
    // Prone pilot harness
    const pilot = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 2.2), bodyMat);
    pilot.position.set(0, -1.1, 0.2);
    group.add(pilot);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), helmetMat);
    head.position.set(0, -0.95, -0.95);
    group.add(head);

    // Delta wing
    const nose = new THREE.Vector3(0, 0.2, -3.2);
    const left = new THREE.Vector3(-5.2, 0.0, 1.8);
    const right = new THREE.Vector3(5.2, 0.0, 1.8);
    const tail = new THREE.Vector3(0, 0.15, 0.7);

    const wingGeo = new THREE.BufferGeometry().setFromPoints([
      nose, left, tail,
      nose, tail, right,
    ]);
    wingGeo.computeVertexNormals();
    group.add(new THREE.Mesh(wingGeo, sailMat));

    // Leading edge accent strip
    const stripGeo = new THREE.BufferGeometry().setFromPoints([
      nose,
      new THREE.Vector3(-2.6, 0.1, -0.7),
      new THREE.Vector3(2.6, 0.1, -0.7),
    ]);
    stripGeo.computeVertexNormals();
    const strip = new THREE.Mesh(stripGeo, trimMat);
    strip.position.y = 0.04;
    group.add(strip);
  }

  return group;
}
