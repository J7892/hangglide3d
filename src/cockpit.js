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

  // A-frame Control Bar (Base tube in front of pilot; wing mounted realistically high above prone pilot)
  const barL = new THREE.Vector3(-0.86, -0.58, -1.06);
  const barR = new THREE.Vector3(0.86, -0.58, -1.06);
  const apex = new THREE.Vector3(0, 1.12, -0.88);
  const noseTip = new THREE.Vector3(0, 1.22, -2.15);
  const tipL = new THREE.Vector3(-3.6, 1.12, 0.45);
  const tipR = new THREE.Vector3(3.6, 1.12, 0.45);
  const keelBack = new THREE.Vector3(0, 1.16, 0.55);

  frameGroup.add(createTubeBetween(barL, barR, 0.022, aluMat));
  // Left & right foam grips on control bar
  frameGroup.add(
    createTubeBetween(
      new THREE.Vector3(-0.68, -0.58, -1.06),
      new THREE.Vector3(-0.24, -0.58, -1.06),
      0.028,
      gripMat
    )
  );
  frameGroup.add(
    createTubeBetween(
      new THREE.Vector3(0.24, -0.58, -1.06),
      new THREE.Vector3(0.68, -0.58, -1.06),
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
  cone.position.set(0, 1.22, -2.10);
  frameGroup.add(cone);

  // Delta wing sail (left & right panels + yellow leading-edge stripe)
  const makeTri = (a, b, c, mat) => {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b, c]);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  };
  const midL = new THREE.Vector3(-1.85, 1.16, -0.85);
  const midR = new THREE.Vector3(1.85, 1.16, -0.85);
  const innerL = new THREE.Vector3(-1.3, 1.17, -0.10);
  const innerR = new THREE.Vector3(1.3, 1.17, -0.10);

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
  pod.position.set(0.57, -0.01, -1.0);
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
      const cMain = racer.wingColors?.isCustom ? racer.wingColors.main : 0xe64833;
      const cAcc = racer.wingColors?.isCustom ? racer.wingColors.accent : 0xf7c948;
      wingSailMat.color.setHex(cMain);
      accentSailMat.color.setHex(cAcc);

      // Physical weight-shift feel: pushing bar forward flares, pulling bar in dives
      const targetZ = racer.pitch * 0.14;
      const targetX = -racer.roll * 0.22;
      frameGroup.position.x += (targetX - frameGroup.position.x) * 0.18;
      frameGroup.position.z += (targetZ - frameGroup.position.z) * 0.18;

      // Subtle buffet vibration near stall or chop in lee-side rotor turbulence
      const shakeAmt = Math.max(racer.buffetAmount, (racer.leeRotor || 0) * 0.45);
      if (shakeAmt > 0.02) {
        const shake = shakeAmt * 0.018;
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

  // Left & Right risers positioned comfortably wide in peripheral vision
  const shL = new THREE.Vector3(-0.66, -0.62, -0.82);
  const shR = new THREE.Vector3(0.66, -0.62, -0.82);
  const risTopL = new THREE.Vector3(-0.74, 0.56, -0.86);
  const risTopR = new THREE.Vector3(0.74, 0.56, -0.86);
  canopyGroup.add(createTubeBetween(shL, risTopL, 0.018, riserMat));
  canopyGroup.add(createTubeBetween(shR, risTopR, 0.018, riserMat));

  // Brake toggles (animated with bank & flare)
  const toggleL = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 6, 12), toggleMat);
  toggleL.position.set(-0.66, -0.08, -0.86);
  canopyGroup.add(toggleL);

  const toggleR = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.013, 6, 12), toggleMat);
  toggleR.position.set(0.66, -0.08, -0.86);
  canopyGroup.add(toggleR);

  // Curved paraglider canopy mounted high overhead (pilot sits well below sail with wide open sky)
  const cellCount = 9;
  const arcRadius = 5.0;
  const arcSpan = Math.PI * 0.30;
  const linePoints = [];

  for (let i = 0; i < cellCount; i++) {
    const t0 = -0.5 + i / cellCount;
    const t1 = -0.5 + (i + 1) / cellCount;
    const a0 = t0 * arcSpan;
    const a1 = t1 * arcSpan;

    const x0 = Math.sin(a0) * arcRadius;
    const y0 = Math.cos(a0) * arcRadius - 3.12;
    const x1 = Math.sin(a1) * arcRadius;
    const y1 = Math.cos(a1) * arcRadius - 3.12;

    const chord = 1.15 - Math.abs((t0 + t1) * 0.5) * 0.42;
    const zLead = -2.55 - chord * 0.30;
    const zTrail = zLead + chord;

    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x0, y0, zLead),
      new THREE.Vector3(x1, y1, zLead),
      new THREE.Vector3(x1, y1 - 0.07, zTrail),
      new THREE.Vector3(x0, y0, zLead),
      new THREE.Vector3(x1, y1 - 0.07, zTrail),
      new THREE.Vector3(x0, y0 - 0.07, zTrail),
    ]);
    geo.computeVertexNormals();
    const mat = i % 2 === 0 ? cellMatA : cellMatB;
    canopyGroup.add(new THREE.Mesh(geo, mat));

    // Suspension lines from risers angling steeply up to overhead canopy cells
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
    new THREE.BoxGeometry(0.24, 0.055, 0.15),
    new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.7 })
  );
  deck.position.set(0, -0.66, -0.86);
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
      const cMain = racer.wingColors?.isCustom ? racer.wingColors.main : 0x2b8cbe;
      const cAcc = racer.wingColors?.isCustom ? racer.wingColors.accent : 0xf7c948;
      cellMatA.color.setHex(cMain);
      cellMatB.color.setHex(cAcc);

      // Brake toggles pull down on turn / flare
      const flarePull = Math.max(0, -racer.pitch) * 0.18;
      const leftPull = Math.max(0, -racer.roll) * 0.28 + flarePull;
      const rightPull = Math.max(0, racer.roll) * 0.28 + flarePull;
      toggleL.position.y = -0.08 - leftPull;
      toggleR.position.y = -0.08 - rightPull;

      // Canopy swings slightly with pendulum lag
      canopyGroup.rotation.x = -racer.pitch * 0.08;

      const shakeAmt = Math.max(racer.buffetAmount, (racer.leeRotor || 0) * 0.45);
      if (shakeAmt > 0.02) {
        const shake = shakeAmt * 0.022;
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

function createLimb(p1, p2, rTop, rBot, mat) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, 8);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * Articulated humanlike pilot figure (prone for hang glider, seated for paraglider).
 */
function createHumanPilot(pose, suitColor, helmetColor) {
  const pilot = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x262b36, roughness: 0.78 });
  const harnessMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.7 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x202228, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdba886, roughness: 0.65 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: helmetColor, roughness: 0.32, metalness: 0.15 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.12, metalness: 0.8 });

  // Head + Helmet + Visor
  const headGroup = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), helmetMat);
  skull.scale.set(0.95, 1.05, 1.1);
  headGroup.add(skull);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.245, 12, 8, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.28, Math.PI * 0.36),
    visorMat
  );
  visor.rotation.y = Math.PI;
  visor.position.set(0, 0.01, -0.04);
  headGroup.add(visor);

  const chin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.16), skinMat);
  chin.position.set(0, -0.17, -0.11);
  headGroup.add(chin);

  if (pose === 'prone') {
    // Prone Hang Glider pilot suspended beneath the delta wing
    // Torso (horizontal along Z: shoulders at z = -0.65, hips at z = +0.25)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.68, 6, 10), jacketMat);
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(1.22, 1.0, 0.82);
    torso.position.set(0, -1.25, -0.18);
    pilot.add(torso);

    // Aerodynamic harness pack on back
    const harness = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.8, 6, 10), harnessMat);
    harness.rotation.x = Math.PI / 2;
    harness.scale.set(1.05, 1.0, 0.7);
    harness.position.set(0, -1.14, 0.02);
    pilot.add(harness);

    // Hang strap connecting harness back to keel apex
    pilot.add(
      createTubeBetween(
        new THREE.Vector3(0, -1.0, -0.22),
        new THREE.Vector3(0, 0.12, -0.22),
        0.04,
        harnessMat
      )
    );

    // Head angled forward looking ahead
    headGroup.position.set(0, -1.18, -0.92);
    headGroup.rotation.x = 0.25;
    pilot.add(headGroup);

    // Neck
    pilot.add(
      createLimb(new THREE.Vector3(0, -1.24, -0.62), new THREE.Vector3(0, -1.2, -0.78), 0.1, 0.11, skinMat)
    );

    // Arms reaching forward/down to grip the A-frame control bar (y = -1.65, z = -1.15)
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Vector3(side * 0.34, -1.24, -0.58);
      const elbow = new THREE.Vector3(side * 0.56, -1.52, -0.82);
      const hand = new THREE.Vector3(side * 0.48, -1.66, -1.15);

      pilot.add(createLimb(shoulder, elbow, 0.095, 0.08, jacketMat));
      pilot.add(createLimb(elbow, hand, 0.075, 0.06, jacketMat));

      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), gloveMat);
      glove.position.copy(hand);
      pilot.add(glove);
    }

    // Legs extended straight back with boots (hip-pivoted so pilot can run out landings!)
    const legPivots = [];
    for (const side of [-1, 1]) {
      const hipPos = new THREE.Vector3(side * 0.16, -1.28, 0.24);
      const legPivot = new THREE.Group();
      legPivot.position.copy(hipPos);
      const knee = new THREE.Vector3(side * 0.02, -0.04, 0.68);
      const ankle = new THREE.Vector3(0, -0.01, 1.32);

      legPivot.add(createLimb(new THREE.Vector3(0, 0, 0), knee, 0.125, 0.1, pantsMat));
      legPivot.add(createLimb(knee, ankle, 0.095, 0.075, pantsMat));

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.24, 0.18), bootMat);
      boot.position.set(0, -0.09, 1.42);
      legPivot.add(boot);
      pilot.add(legPivot);
      legPivots.push(legPivot);
    }
    pilot.userData.legPivots = legPivots;
    pilot.userData.pose = 'prone';
  } else {
    // Seated Paraglider pilot in harness
    // Slightly reclined torso
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.56, 6, 10), jacketMat);
    torso.scale.set(1.22, 1.0, 0.85);
    torso.rotation.x = 0.2;
    torso.position.set(0, -1.48, 0.08);
    pilot.add(torso);

    // Harness seat + back airbag protector
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.22, 0.72), harnessMat);
    seat.position.set(0, -1.96, -0.04);
    pilot.add(seat);
    const backPack = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.52, 6, 10), harnessMat);
    backPack.rotation.x = 0.2;
    backPack.position.set(0, -1.52, 0.34);
    pilot.add(backPack);

    // Head upright looking forward
    headGroup.position.set(0, -0.92, -0.04);
    pilot.add(headGroup);

    // Neck
    pilot.add(
      createLimb(new THREE.Vector3(0, -1.14, 0.0), new THREE.Vector3(0, -1.04, -0.02), 0.1, 0.11, skinMat)
    );

    // Arms raised holding brake toggles near shoulders/risers
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Vector3(side * 0.34, -1.22, 0.02);
      const elbow = new THREE.Vector3(side * 0.52, -1.26, -0.22);
      const hand = new THREE.Vector3(side * 0.48, -0.94, -0.26);

      pilot.add(createLimb(shoulder, elbow, 0.095, 0.08, jacketMat));
      pilot.add(createLimb(elbow, hand, 0.075, 0.06, jacketMat));

      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), gloveMat);
      glove.position.copy(hand);
      pilot.add(glove);
    }

    // Bent seated legs (hip-pivoted so pilot can run out landings!)
    const legPivots = [];
    for (const side of [-1, 1]) {
      const hipPos = new THREE.Vector3(side * 0.18, -1.86, 0.0);
      const legPivot = new THREE.Group();
      legPivot.position.copy(hipPos);
      const knee = new THREE.Vector3(side * 0.04, -0.04, -0.62);
      const ankle = new THREE.Vector3(side * 0.02, -0.66, -0.44);

      legPivot.add(createLimb(new THREE.Vector3(0, 0, 0), knee, 0.125, 0.105, pantsMat));
      legPivot.add(createLimb(knee, ankle, 0.095, 0.075, pantsMat));

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.28), bootMat);
      boot.position.set(side * 0.02, -0.72, -0.52);
      legPivot.add(boot);
      pilot.add(legPivot);
      legPivots.push(legPivot);
    }
    pilot.userData.legPivots = legPivots;
    pilot.userData.pose = 'seated';
  }

  return pilot;
}

/**
 * Full 3rd-person glider/paraglider mesh (for Chase Camera toggle & 2P Network opponent).
 */
export function createThirdPersonWing(wingType = 'hang', primaryColor = 0xe64833, accentColor = 0xf7c948) {
  const group = new THREE.Group();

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
  const aluMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde3,
    metalness: 0.65,
    roughness: 0.35,
  });

  if (wingType === 'para') {
    // Humanlike seated pilot
    const pilotMesh = createHumanPilot('seated', 0x2b6cb0, accentColor);
    group.add(pilotMesh);
    group.userData.pilot = pilotMesh;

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

      const anchor = new THREE.Vector3(t0 + t1 < 0 ? -0.46 : 0.46, -1.0, -0.2);
      linePts.push(anchor, new THREE.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0));
    }
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(linePts), lineMat));
  } else {
    // Humanlike prone pilot
    const pilotMesh = createHumanPilot('prone', 0xc9422c, accentColor);
    group.add(pilotMesh);
    group.userData.pilot = pilotMesh;

    // A-frame control bar & downtubes under the delta wing
    const apex = new THREE.Vector3(0, 0.14, -1.05);
    const barL = new THREE.Vector3(-0.95, -1.66, -1.15);
    const barR = new THREE.Vector3(0.95, -1.66, -1.15);
    group.add(createTubeBetween(barL, barR, 0.032, aluMat));
    group.add(createTubeBetween(barL, apex, 0.028, aluMat));
    group.add(createTubeBetween(barR, apex, 0.028, aluMat));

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
