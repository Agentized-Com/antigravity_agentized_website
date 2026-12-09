class AgentScene {
  constructor(canvas) { this.cv = canvas; this.start(); }
  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.onMove && this.cv) this.cv.removeEventListener('mousemove', this.onMove);
    if (this.renderer) this.renderer.dispose();
  }
  start() {
    const T = window.T3;
    if (!T) { this.retry = (this.retry || 0) + 1; if (this.retry < 80) setTimeout(() => this.start(), 100); return; }
    this.stop();
    const W = 1440, H = 900, cv = this.cv;
    const renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); renderer.setClearColor(0x000000, 0); // transparent: the page background shows through
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(W, H, false);
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85;
    renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer = renderer;
    const scene = new T.Scene();
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.45;

    const mkTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = Math.round(w * 1.5); c.height = Math.round(h * 1.5); const g = c.getContext('2d'); g.scale(1.5, 1.5); const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8; const o = { c, g, tex, draw, redraw: (...a) => { draw(g, w, h, ...a); tex.needsUpdate = true; } }; return o; };
    let budget = 1; const lazy = (fn) => { if (budget > 0) { budget--; fn(); return true; } return false; };
    const bg = mkTex(512, 512, (g, w, h) => { const gr = g.createRadialGradient(300, 230, 10, 256, 256, 420); gr.addColorStop(0, '#163a2c'); gr.addColorStop(0.55, '#0c1e17'); gr.addColorStop(1, '#070f0b'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    scene.background = null;

    const cam = new T.PerspectiveCamera(30, W / H, 0.1, 100);
    const key = new T.DirectionalLight('#ffffff', 1.4); key.position.set(-5, 7, 8); scene.add(key);
    const fill = new T.DirectionalLight('#9fe8c4', 0.8); fill.position.set(6, 2, -4); scene.add(fill);
    const warm = new T.PointLight('#FF8A3D', 0, 6, 2); scene.add(warm);

    const composer = new T.EffectComposer(renderer);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    composer.setSize(W, H);
    composer.addPass(new T.RenderPass(scene, cam));
    const bloom = new T.UnrealBloomPass(new T.Vector2(W / 2, H / 2), 0.32, 0.35, 1.05);
    // add the glow to colour only, so the transparent background stays transparent
    Object.assign(bloom.blendMaterial, { blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor });
    composer.addPass(bloom);
    composer.addPass(new T.OutputPass());

    const glowTex = (rgb) => { const t = mkTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.3, `rgba(${rgb},.35)`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }); t.redraw(); return t.tex; };
    const gG = glowTex('150,235,190'), gO = glowTex('255,150,80');
    const sprite = (tex, s, op) => { const m = new T.Sprite(new T.SpriteMaterial({ map: tex, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: op })); m.scale.set(s, s, 1); return m; };

    // materials
    const white = new T.MeshPhysicalMaterial({ color: '#c9d1cc', roughness: 0.55, metalness: 0.0, clearcoat: 0.25, clearcoatRoughness: 0.5, envMapIntensity: 0.5 });
    const dark = new T.MeshPhysicalMaterial({ color: '#18231e', roughness: 0.35, metalness: 0.55, clearcoat: 0.6 });
    const glass = new T.MeshPhysicalMaterial({ color: '#050908', roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 });
    const glowGreen = new T.MeshStandardMaterial({ color: '#0f2a20', emissive: '#7ED3A8', emissiveIntensity: 1.6 });
    const glowOrange = new T.MeshStandardMaterial({ color: '#2a170c', emissive: '#FF8A3D', emissiveIntensity: 1.4 });

    // robot
    const robot = new T.Group(); robot.position.set(0.6, -0.45, 0); robot.rotation.y = -0.12; scene.add(robot);
    const prof = [[0, -1.15], [0.32, -1.12], [0.55, -0.95], [0.68, -0.6], [0.78, -0.1], [0.82, 0.3], [0.78, 0.62], [0.62, 0.86], [0.3, 0.98], [0, 1.0]].map(([x, y]) => new T.Vector2(x, y));
    const torso = new T.Mesh(new T.LatheGeometry(prof, 64), white); torso.scale.set(1, 1, 0.78); robot.add(torso);
    const seam = new T.Mesh(new T.TorusGeometry(0.805, 0.012, 8, 96), dark); seam.rotation.x = Math.PI / 2; seam.position.y = 0.1; seam.scale.set(1, 0.78, 1); robot.add(seam);
    const chest = new T.Mesh(new T.CircleGeometry(0.16, 48), glowGreen); chest.position.set(0, 0.35, 0.66); robot.add(chest);
    const chestRing = new T.Mesh(new T.TorusGeometry(0.22, 0.012, 8, 64), dark); chestRing.position.set(0, 0.35, 0.655); robot.add(chestRing);
    const neck = new T.Mesh(new T.CylinderGeometry(0.16, 0.2, 0.34, 32), dark); neck.position.y = 1.12; robot.add(neck);
    const head = new T.Group(); head.position.y = 1.62; robot.add(head);
    head.add(new T.Mesh(new T.RoundedBoxGeometry(1.3, 0.86, 0.98, 6, 0.36), white));
    const face = new T.Mesh(new T.RoundedBoxGeometry(1.06, 0.58, 0.2, 5, 0.09), glass); face.position.z = 0.42; head.add(face);
    const eyes = [-0.22, 0.22].map((x) => { const e = new T.Mesh(new T.CapsuleGeometry(0.055, 0.14, 6, 16), glowGreen); e.rotation.z = Math.PI / 2; e.position.set(x, 0.02, 0.53); head.add(e); return e; });
    [-1, 1].forEach((sd) => { const ear = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 0.08, 40), dark); ear.rotation.z = Math.PI / 2; ear.position.x = sd * 0.67; head.add(ear); const er = new T.Mesh(new T.TorusGeometry(0.1, 0.012, 8, 40), glowGreen); er.rotation.y = Math.PI / 2; er.position.x = sd * 0.715; head.add(er); });
    const thr = new T.Mesh(new T.TorusGeometry(0.3, 0.03, 12, 64), glowGreen); thr.rotation.x = Math.PI / 2; thr.position.y = -1.18; robot.add(thr);
    const thrGlow = sprite(gG, 1.2, 0.3); thrGlow.position.y = -1.3; robot.add(thrGlow);
    const shadowTex = mkTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }); shadowTex.redraw();
    const shadow = new T.Mesh(new T.PlaneGeometry(2.6, 2.6), new T.MeshBasicMaterial({ map: shadowTex.tex, transparent: true, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.set(0.6, -2.45, 0); scene.add(shadow);

    // arms: [mount local pos]
    const mountsL = [[-0.86, 0.55, 0.05], [-0.74, -0.12, -0.15], [0.86, 0.55, 0.05], [0.74, -0.12, -0.15]];
    const mounts = mountsL.map((p) => { const o = new T.Object3D(); o.position.set(...p); robot.add(o); const pod = new T.Mesh(new T.SphereGeometry(0.19, 32, 32), white); pod.position.set(...p); robot.add(pod); const ring = new T.Mesh(new T.TorusGeometry(0.17, 0.015, 8, 40), dark); ring.position.set(...p); ring.rotation.y = Math.PI / 2; robot.add(ring); return o; });
    const up = new T.Vector3(0, 1, 0);
    const capU = new T.CylinderGeometry(0.1, 0.115, 1, 24, 1), capF = new T.CylinderGeometry(0.08, 0.1, 1, 24, 1), jointG = new T.SphereGeometry(0.135, 32, 32), fingerG = new T.CylinderGeometry(0.022, 0.026, 1, 12, 1);
    const place = (m, a, b) => { const d = new T.Vector3().subVectors(b, a); const len = d.length(); m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(1, Math.max(0.001, len), 1); m.quaternion.setFromUnitVectors(up, d.normalize()); };
    const mkArm = (pen) => {
      const a = { up: new T.Mesh(capU, white), fo: new T.Mesh(capF, white), el: new T.Mesh(jointG, dark), wr: new T.Mesh(new T.SphereGeometry(0.1, 24, 24), dark), fingers: [0, 1, 2].map(() => new T.Mesh(fingerG, dark)) };
      [a.up, a.fo, a.el, a.wr, ...a.fingers].forEach((m) => scene.add(m));
      if (pen) { a.pen = new T.Mesh(new T.CylinderGeometry(0.02, 0.004, 1, 12), glowGreen); scene.add(a.pen); a.penGlow = sprite(gG, 0.25, 0.5); scene.add(a.penGlow); }
      return a;
    };
    const L1 = 1.4, L2 = 1.35;
    const solveArm = (A, S, E, bendDir, handDir) => {
      const dv = new T.Vector3().subVectors(E, S); let d = dv.length();
      if (d > L1 + L2 - 0.02) { dv.setLength(L1 + L2 - 0.02); E = S.clone().add(dv); d = L1 + L2 - 0.02; }
      if (d < 0.35) { dv.setLength(0.35); E = S.clone().add(dv); d = 0.35; }
      const dn = dv.clone().normalize();
      const perp = bendDir.clone().addScaledVector(dn, -bendDir.dot(dn)).normalize();
      const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, L1 * L1 - along * along));
      const el = S.clone().addScaledVector(dn, along).addScaledVector(perp, h);
      place(A.up, S, el); place(A.fo, el, E);
      A.el.position.copy(el); A.wr.position.copy(E);
      const fd = (handDir ? handDir.clone() : new T.Vector3().subVectors(E, el)).normalize();
      const s1 = new T.Vector3().crossVectors(fd, Math.abs(fd.y) > 0.9 ? new T.Vector3(1, 0, 0) : up).normalize(); const s2 = new T.Vector3().crossVectors(fd, s1).normalize();
      const grip = A.grip == null ? 0.07 : A.grip;
      A.fingers.forEach((f, k) => { const ang = (k / 3) * Math.PI * 2 + 0.5; const off = s1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(s2, Math.sin(ang)); const b0 = E.clone().addScaledVector(off, 0.07).addScaledVector(fd, 0.06); const mid = b0.clone().addScaledVector(fd, 0.11).addScaledVector(off, grip - 0.07 + 0.02); const tip = mid.clone().addScaledVector(fd, 0.09).addScaledVector(off, -0.05); place(f, b0, tip); });
      if (A.pen) { const b0 = E.clone().addScaledVector(fd, 0.08); const tp = E.clone().addScaledVector(fd, 0.4); place(A.pen, b0, tp); A.penGlow.position.copy(tp); }
      return fd;
    };
    // stations
    const W2 = 1.5, H2 = 1.9;
    const panel = (w, h, cw, ch, x, y, z, ry, draw) => { const t = mkTex(cw, ch, draw); const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t.tex, transparent: true, side: T.DoubleSide, color: '#c4ccc7' })); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return { t, m }; };
    const font = (wt, px, fam) => `${wt} ${px}px ${fam}`;
    const MONO = '"JetBrains Mono", monospace', SANS = 'Inter, sans-serif', SERIF = '"Instrument Serif", serif';
    const frame = (g, w, h, label, title, stroke) => { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(244,248,245,0.97)'; g.fillRect(0, 0, w, h); g.fillStyle = '#0A1712'; g.fillRect(0, 0, w, 76); g.fillStyle = '#7ED3A8'; g.font = font(500, 24, MONO); g.fillText(label, 32, 48); g.fillStyle = '#E8F0EA'; g.textAlign = 'right'; g.fillText(title, w - 32, 48); g.textAlign = 'left'; if (stroke) { g.strokeStyle = stroke; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); } };
    // email
    const email = panel(1.35, 1.7, 600, 760, -1.45, -1.7, -0.55, 0.38, (g, w, h, p) => {
      frame(g, w, h, 'AGENT 01', 'WRITING', null);
      g.fillStyle = '#5d6f66'; g.font = font(500, 26, SANS); g.fillText('To: Dana, Northwind', 36, 136); g.fillText('Re: Your proposal', 36, 178);
      g.fillStyle = '#d7e0da'; g.fillRect(36, 204, w - 72, 2);
      const lines = [0.92, 0.84, 0.9, 0.7, 0.88, 0.8, 0.6, 0.86, 0.45];
      lines.forEach((lw, i) => { const lp = Math.max(0, Math.min(1, p * lines.length - i)); if (lp > 0) { g.fillStyle = '#1b2a23'; g.fillRect(36, 250 + i * 50, (w - 72) * lw * lp, 14); } else { g.fillStyle = '#e6ece8'; g.fillRect(36, 250 + i * 50, (w - 72) * lw, 14); } });
      g.fillStyle = p > 0.98 ? '#2e8a5e' : '#9aa9a1'; g.font = font(500, 22, MONO); g.fillText(p > 0.98 ? 'READY TO SEND' : 'DRAFTING…', 36, h - 40);
    });
    // post
    const post = panel(1.45, 1.82, 600, 760, 2.95, 0.6, -0.8, -0.38, (g, w, h, p, heart) => {
      frame(g, w, h, 'AGENT 02', 'DESIGNING', null);
      g.fillStyle = '#0A1712'; g.beginPath(); g.arc(62, 130, 24, 0, Math.PI * 2); g.fill(); g.fillStyle = '#1b2a23'; g.font = font(600, 24, SANS); g.fillText('Your Company', 100, 128); g.fillStyle = '#8a9a92'; g.font = font(400, 20, SANS); g.fillText('Sponsored', 100, 154);
      const ix = 36, iy = 180, iw = w - 72, ih = 330;
      g.fillStyle = '#e6ece8'; g.fillRect(ix, iy, iw, ih);
      g.save(); g.beginPath(); g.rect(ix, iy, iw * Math.min(1, p / 0.75), ih); g.clip();
      const gr = g.createLinearGradient(0, iy, 0, iy + ih); gr.addColorStop(0, '#0f3a2b'); gr.addColorStop(1, '#2e8a5e'); g.fillStyle = gr; g.fillRect(ix, iy, iw, ih);
      g.fillStyle = '#FF8A3D'; g.beginPath(); g.arc(ix + iw * 0.72, iy + 110, 46, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#0A1712'; g.beginPath(); g.moveTo(ix, iy + ih); g.lineTo(ix + iw * 0.3, iy + 170); g.lineTo(ix + iw * 0.5, iy + 250); g.lineTo(ix + iw * 0.7, iy + 190); g.lineTo(ix + iw, iy + ih); g.fill();
      g.fillStyle = '#E8F0EA'; g.font = font(400, 44, SERIF); g.fillText('Spring launch.', ix + 24, iy + 64);
      g.restore();
      const cp = Math.max(0, (p - 0.75) / 0.25);
      [0.85, 0.6].forEach((lw, i) => { g.fillStyle = cp > i * 0.5 ? '#1b2a23' : '#e6ece8'; g.fillRect(36, 548 + i * 40, (w - 72) * lw * (cp > i * 0.5 ? Math.min(1, (cp - i * 0.5) * 2) : 1), 14); });
      g.fillStyle = heart ? '#FF8A3D' : '#c4cec8'; g.font = font(500, 40, SANS); g.fillText('♥', 36, h - 44); g.fillStyle = '#8a9a92'; g.font = font(500, 22, MONO); g.fillText(heart ? 'SCHEDULED' : 'DRAFTING…', 90, h - 52);
    });
    // research
    const research = panel(1.7, 1.12, 760, 500, -1.95, -0.05, -0.9, 0.38, (g, w, h, p) => {
      frame(g, w, h, 'AGENT 03', 'RESEARCH', null);
      g.fillStyle = '#5d6f66'; g.font = font(500, 24, SANS); g.fillText('Northwind — account signals', 36, 128);
      const bars = [0.35, 0.55, 0.45, 0.7, 0.62, 0.9];
      bars.forEach((b, i) => { const bp = Math.max(0, Math.min(1, p * 1.6 - i * 0.12)); const bh = 230 * b * bp; g.fillStyle = i === 5 ? '#2e8a5e' : '#9fc7b1'; g.fillRect(60 + i * 100, 450 - bh, 64, bh); });
      g.fillStyle = '#d7e0da'; g.fillRect(40, 452, w - 80, 2);
      if (p > 0.85) { g.fillStyle = '#2e8a5e'; g.font = font(500, 22, MONO); g.fillText('BUYING SIGNAL FOUND', w - 330, 128); }
    });
    // invoice
    const invoice = panel(1.3, 1.6, 540, 660, 2.85, -1.5, -0.5, -0.38, (g, w, h, p, stamped) => {
      frame(g, w, h, 'AGENT 04', 'PROCESSING', null);
      g.fillStyle = '#1b2a23'; g.font = font(400, 48, SERIF); g.fillText('Invoice #2041', 36, 150);
      const rows = 5; for (let i = 0; i < rows; i++) { const rp = Math.max(0, Math.min(1, p * 1.5 * rows - i)); g.fillStyle = '#e6ece8'; g.fillRect(36, 200 + i * 56, w - 72, 2); g.fillStyle = rp > 0 ? '#2b3a33' : '#dfe6e2'; g.fillRect(36, 218 + i * 56, 200 * (rp || 1), 14); g.fillRect(w - 156, 218 + i * 56, 120 * (rp || 1), 14); }
      if (stamped) { g.save(); g.translate(w / 2, 560); g.rotate(-0.12); g.strokeStyle = '#2e8a5e'; g.lineWidth = 6; g.strokeRect(-150, -42, 300, 84); g.fillStyle = '#2e8a5e'; g.font = font(600, 34, MONO); g.textAlign = 'center'; g.fillText('PROCESSED', 0, 12); g.restore(); g.textAlign = 'left'; }
    });
    // tray (human)
    const trayPos = new T.Vector3(0.75, -1.68, 2.3);
    const desk = new T.Group(); desk.position.copy(trayPos); desk.rotation.x = -0.62; scene.add(desk);
    const tray = new T.Mesh(new T.RoundedBoxGeometry(2.8, 1.02, 0.1, 4, 0.04), new T.MeshStandardMaterial({ color: '#140b06', roughness: 0.7, metalness: 0.1 })); desk.add(tray);
    const trayEdge = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(2.74, 0.96)), new T.LineBasicMaterial({ color: '#FF8A3D' })); trayEdge.position.z = 0.056; desk.add(trayEdge);
    const trayGlow = sprite(gO, 3.6, 0.14); trayGlow.position.set(0, 0, 0.1); desk.add(trayGlow);
    warm.position.copy(trayPos).add(new T.Vector3(0, 1.4, -0.6));
    const labelTex = mkTex(1100, 380, (g, w, h, pulse) => { g.clearRect(0, 0, w, h); g.fillStyle = '#FFB07A'; g.font = font(500, 30, MONO); g.fillText('YOUR DESK', 60, 92); g.textAlign = 'right'; g.fillStyle = `rgba(255,176,122,${0.45 + 0.55 * pulse})`; g.fillText('FINISHED WORK LANDS HERE', w - 60, 92); g.textAlign = 'left'; g.fillStyle = '#F4EDE6'; g.font = font(400, 150, SERIF); g.fillText('You approve', 56, 270); });
    const labelMesh = new T.Mesh(new T.PlaneGeometry(2.7, 0.93), new T.MeshBasicMaterial({ map: labelTex.tex, transparent: true, color: '#e6ddd4' })); labelMesh.position.z = 0.058; desk.add(labelMesh);
    const label = { t: labelTex, m: labelMesh };
    const stack = [0, 1, 2, 3].map(() => { const m = new T.Mesh(new T.BoxGeometry(0.1, 0.1, 0.1)); m.visible = false; return m; });

    // paper airplane
    const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0.5, -0.32, 0.02, -0.3, 0, -0.06, -0.3, 0, 0, 0.5, 0, -0.06, -0.3, 0.32, 0.02, -0.3, 0, 0, 0.5, 0, -0.06, -0.3, 0, -0.16, -0.3], 3)); pg.computeVertexNormals();
    const plane = new T.Mesh(pg, new T.MeshStandardMaterial({ color: '#f4f8f5', roughness: 0.5, side: T.DoubleSide })); plane.visible = false; scene.add(plane);
    const trail = Array.from({ length: 14 }, () => { const s = sprite(gG, 0.22, 0); scene.add(s); return s; }); const trailPts = [];
    const chips = [0, 1, 2].map(() => { const s = sprite(gG, 0.4, 0); scene.add(s); return s; });

    const arms = [mkArm(false), mkArm(true), mkArm(true), mkArm(false)];
    // arm 0 (upper left) -> research, arm 1 (lower left) -> email, arm 2 (upper right) -> post, arm 3 (lower right) -> invoice
    const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    const cl = (x) => Math.max(0, Math.min(1, x));
    const bez = (a, c, b, t) => new T.Vector3().copy(a).multiplyScalar((1 - t) * (1 - t)).addScaledVector(c, 2 * (1 - t) * t).addScaledVector(b, t * t);
    const onPanel = (P, u, v, lift) => { const m = P.m; const w = m.geometry.parameters.width, h = m.geometry.parameters.height; const p = new T.Vector3((u - 0.5) * w, (0.5 - v) * h, lift || 0.12); return p.applyMatrix4(m.matrixWorld); };
    const restFor = (S, side) => S.clone().add(new T.Vector3(side * 0.12, -0.75, 0.6));
    const normalOf = (P) => new T.Vector3(0, 0, 1).applyQuaternion(P.m.quaternion).normalize();
    const contact = (P, u, v, hover) => { const n = normalOf(P); const tip = onPanel(P, u, v, 0.01 + (hover || 0)); return { wrist: tip.clone().addScaledVector(n, 0.4), dir: n.clone().negate() }; };
    const reachOf = (ph, a, b, c, d) => ph < a ? 0 : ph < b ? ease((ph - a) / (b - a)) : ph < c ? 1 : ph < d ? 1 - ease((ph - c) / (d - c)) : 0;

    let mx = 0, my = 0, tx = 0, ty = 0;
    this.onMove = (e) => { const r = cv.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width - 0.5) * 2; ty = ((e.clientY - r.top) / r.height - 0.5) * 2; };
    cv.addEventListener('mousemove', this.onMove);
    const clock = new T.Clock(); const P = 10;
    let pulse = 0, lastPulse = -1, delivered = 0;
    const lastDraw = { e: -1, p: -1, r: -1, i: -1 };
    const flyChip = (chip, from, ph0, ph1, ph, lift) => { const k = (ph - ph0) / (ph1 - ph0); if (k > 0 && k < 1) { const to = trayPos.clone().add(new T.Vector3(0.9, 0.25, 0.35)); const mid = from.clone().lerp(to, 0.5).add(new T.Vector3(0, lift, 0.6)); chip.position.copy(bez(from, mid, to, ease(k))); chip.material.opacity = Math.sin(k * Math.PI) * 0.95; chip.scale.setScalar(0.5 + Math.sin(k * Math.PI) * 0.2); return k > 0.95; } chip.material.opacity = 0; return false; };

    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      if (this.offscreen) return;
      const t = clock.getElapsedTime();
      mx += (tx - mx) * 0.04; my += (ty - my) * 0.04;
      const sway = Math.sin(t * 0.1) * 0.12 + mx * 0.22;
      cam.position.set(0.7 + Math.sin(sway) * 11.5, 0.6 - my * 0.7, Math.cos(sway) * 11.5);
      cam.lookAt(0.55, -0.35, 0);
      robot.position.y = -0.45 + Math.sin(t * 1.3) * 0.04;
      head.rotation.y = Math.sin(t * 0.35) * 0.22; head.rotation.x = Math.sin(t * 0.27) * 0.05;
      const blink = (t % 4.3) < 0.12 ? 0.15 : 1; eyes.forEach((e) => { e.scale.set(1, 1, 1); e.scale.x = blink; });
      thrGlow.material.opacity = 0.25 + Math.sin(t * 3) * 0.06; thr.scale.setScalar(1 + Math.sin(t * 3) * 0.03);
      robot.updateMatrixWorld(true); [email, post, research, invoice].forEach((o) => o.m.updateMatrixWorld());
      email.m.position.y = -1.7 + Math.sin(t * 0.7) * 0.04; post.m.position.y = 0.6 + Math.sin(t * 0.7 + 1) * 0.04; research.m.position.y = -0.05 + Math.sin(t * 0.7 + 2) * 0.04; invoice.m.position.y = -1.5 + Math.sin(t * 0.7 + 3) * 0.04;
      const S = mounts.map((m) => { const v = new T.Vector3(); m.getWorldPosition(v); return v; });
      pulse *= 0.95; budget = 1;

      const drive = (A, Si, side, P, u, v, hover, r, bend) => {
        const c = contact(P, u, v, hover); const rest = restFor(S[Si], side);
        const E = new T.Vector3().lerpVectors(rest, c.wrist, r);
        const restDir = new T.Vector3(side * 0.2, -0.3, 1).normalize();
        const dir = new T.Vector3().lerpVectors(restDir, c.dir, ease(Math.min(1, r * 1.3))).normalize();
        return solveArm(A, S[Si], E, bend, dir);
      };
      const bendL = new T.Vector3(-0.7, -0.45, 0.6).normalize(), bendR = new T.Vector3(0.7, -0.45, 0.6).normalize();

      // EMAIL (arm 1): write line by line, fold it, wind up, throw the paper airplane to the desk
      { const ph = ((t / P) + 0.0) % 1; const wp = cl((ph - 0.1) / 0.38);
        const lines = 9; const li = Math.min(lines - 1, Math.floor(wp * lines)); const lu = (wp * lines) % 1;
        const lw = [0.92, 0.84, 0.9, 0.7, 0.88, 0.8, 0.6, 0.86, 0.45][li];
        const u = 0.06 + lu * lw * 0.88, v = (250 + li * 50 + 7) / 760;
        const lift = (lu > 0.94 || wp <= 0 || wp >= 1) ? 0.06 : 0;
        const A = arms[1]; A.grip = 0.03;
        const S1 = S[1];
        const windPos = S1.clone().add(new T.Vector3(-0.75, 0.75, 0.35));
        const throwPos = S1.clone().add(new T.Vector3(0.2, 1.1, 1.35));
        let hand = null;
        if (ph < 0.5) { const r = reachOf(ph, 0.0, 0.1, 1, 1); drive(A, 1, -1, email, u, v, lift, r, bendL); hand = A.wr.position.clone(); }
        else {
          const c = contact(email, 0.5, 0.45, 0.05);
          let E, dir;
          if (ph < 0.56) { E = c.wrist; dir = c.dir; }
          else if (ph < 0.64) { const k = ease((ph - 0.56) / 0.08); E = new T.Vector3().lerpVectors(c.wrist, windPos, k); dir = new T.Vector3().lerpVectors(c.dir, new T.Vector3(-0.3, 0.6, -0.7).normalize(), k).normalize(); }
          else if (ph < 0.68) { const k = Math.pow((ph - 0.64) / 0.04, 0.6); E = new T.Vector3().lerpVectors(windPos, throwPos, k); dir = new T.Vector3().lerpVectors(new T.Vector3(-0.3, 0.6, -0.7), new T.Vector3(0.7, 0.4, 0.6), k).normalize(); }
          else { const k = ease(cl((ph - 0.68) / 0.14)); E = new T.Vector3().lerpVectors(throwPos, restFor(S1, -1), k); dir = new T.Vector3().lerpVectors(new T.Vector3(0.7, 0.4, 0.6), new T.Vector3(-0.2, -0.3, 1), k).normalize(); }
          const fd = solveArm(A, S1, E, bendL, dir); hand = E.clone().addScaledVector(fd, 0.28);
        }
        const fold = cl((ph - 0.5) / 0.06); const back = cl((ph - 0.92) / 0.07);
        email.m.scale.setScalar(Math.max(0.001, ph < 0.92 ? 1 - fold : back));
        const draw = ph >= 0.92 ? 0 : Math.round(wp * 36) / 36; if (draw !== lastDraw.e && lazy(() => email.t.redraw(draw))) lastDraw.e = draw;
        if (ph >= 0.53 && ph < 0.67) { plane.visible = true; plane.position.copy(hand); plane.scale.setScalar(0.35 + cl((ph - 0.53) / 0.04) * 0.45); const look = ph < 0.64 ? hand.clone().add(new T.Vector3(1, 0.2, 0.3)) : hand.clone().add(new T.Vector3(0.7, 0.4, 0.6)); plane.lookAt(look); trailPts.length = 0; this.relFrom = hand.clone(); }
        else if (ph >= 0.67 && ph < 0.92) { plane.visible = true; const fk = (ph - 0.67) / 0.25; const from = this.relFrom || hand; const to = trayPos.clone().add(new T.Vector3(-0.7, 0.3, 0.35)); const mid = from.clone().lerp(to, 0.45).add(new T.Vector3(0, 1.9, 2.0)); const e = 1 - Math.pow(1 - fk, 1.8); const pp = bez(from, mid, to, e); const p2 = bez(from, mid, to, Math.min(1, e + 0.02)); plane.position.copy(pp); plane.lookAt(p2); plane.rotateZ(Math.sin(fk * Math.PI * 2) * 0.3); plane.scale.setScalar(0.8 - (fk > 0.85 ? (fk - 0.85) / 0.15 * 0.4 : 0)); trailPts.unshift(pp.clone()); if (trailPts.length > 14) trailPts.pop(); if (fk > 0.97 && !this.eDone) { pulse = 1; this.eDone = true; delivered++; } }
        else { plane.visible = false; trailPts.length = 0; this.eDone = false; }
        trail.forEach((sp, k) => { if (trailPts[k]) { sp.position.copy(trailPts[k]); sp.material.opacity = (1 - k / 14) * 0.3; sp.scale.setScalar(0.18 * (1 - k / 14)); } else sp.material.opacity = 0; }); }

      // POST (arm 2): paint the image in strokes, write the caption, tap the heart
      { const ph = ((t / P) + 0.35) % 1; const dp = cl((ph - 0.1) / 0.48); const r = reachOf(ph, 0.0, 0.1, 0.66, 0.76);
        let u, v, lift = 0;
        if (dp < 0.75) { const k = dp / 0.75; const rows = 6; const ri = Math.min(rows - 1, Math.floor(k * rows)); const ru = (k * rows) % 1; u = 0.06 + (ri % 2 ? 1 - ru : ru) * 0.88 * Math.min(1, k / 1); v = (180 + 20 + ri * 52) / 760; u = 0.06 + Math.min(k / 1, 1) * 0.88; v = (190 + (Math.sin(k * Math.PI * 12) * 0.5 + 0.5) * 300) / 760; }
        else if (dp < 1) { const k = (dp - 0.75) / 0.25; const li = k < 0.5 ? 0 : 1; const lu = (k * 2) % 1; u = 0.06 + lu * [0.85, 0.6][li] * 0.88; v = (548 + li * 40 + 7) / 760; }
        else { const hk = cl((ph - 0.6) / 0.06); u = 0.09; v = (760 - 56) / 760; lift = hk < 0.5 ? 0.12 * (1 - hk * 2) : 0.12 * (hk - 0.5) * 2; }
        arms[2].grip = 0.03; drive(arms[2], 2, 1, post, u, v, lift, r, bendR);
        const heart = ph > 0.63 && ph < 0.97; const draw = ph >= 0.97 ? 0 : Math.round(dp * 30) / 30;
        const key2 = draw + (heart ? 10 : 0); if (key2 !== lastDraw.p && lazy(() => post.t.redraw(draw, heart))) lastDraw.p = key2;
        if (flyChip(chips[0], post.m.position.clone(), 0.68, 0.86, ph, 1.0) && !this.pDone) { pulse = 1; this.pDone = true; delivered++; } if (ph < 0.68) this.pDone = false; }

      // RESEARCH (arm 0): tap each bar as it rises
      { const ph = ((t / P) + 0.62) % 1; const rp = cl((ph - 0.1) / 0.45); const r = reachOf(ph, 0.0, 0.1, 0.62, 0.72);
        const bi = Math.min(5, Math.floor(rp * 6)); const bu = (rp * 6) % 1; const tap = bu < 0.3 ? 0.1 * Math.sin(bu / 0.3 * Math.PI) : 0;
        arms[0].grip = 0.08; drive(arms[0], 0, -1, research, (60 + bi * 100 + 32) / 760, 0.78, tap + 0.02, r, new T.Vector3(-0.7, -0.3, 0.65).normalize());
        const draw = ph >= 0.95 ? 0 : Math.round(rp * 24) / 24; if (draw !== lastDraw.r && lazy(() => research.t.redraw(draw))) lastDraw.r = draw;
        if (flyChip(chips[1], research.m.position.clone(), 0.62, 0.8, ph, 0.8) && !this.rDone) { pulse = 1; this.rDone = true; delivered++; } if (ph < 0.62) this.rDone = false; }

      // INVOICE (arm 3): check each line, then wind up and stamp
      { const ph = ((t / P) + 0.8) % 1; const ip = cl((ph - 0.1) / 0.3); const r = reachOf(ph, 0.0, 0.1, 0.62, 0.72);
        let u, v, lift;
        if (ph < 0.42) { const row = Math.min(4, Math.floor(ip * 5)); const ru = (ip * 5) % 1; u = 0.12 + ru * 0.76; v = (218 + row * 56 + 7) / 660; lift = ru > 0.92 ? 0.05 : 0; }
        else { const sk = cl((ph - 0.42) / 0.12); u = 0.5; v = 560 / 660; lift = sk < 0.65 ? Math.sin(sk / 0.65 * Math.PI / 2) * 0.55 : 0.55 * (1 - Math.pow((sk - 0.65) / 0.35, 3)); }
        arms[3].grip = ph < 0.42 ? 0.05 : 0.02; drive(arms[3], 3, 1, invoice, u, v, lift, r, bendR);
        const stamped = ph > 0.54 && ph < 0.96; const draw = ph >= 0.96 ? 0 : Math.round(ip * 20) / 20; const key4 = draw + (stamped ? 10 : 0);
        if (key4 !== lastDraw.i && lazy(() => invoice.t.redraw(draw, stamped))) lastDraw.i = key4;
        if (flyChip(chips[2], invoice.m.position.clone(), 0.62, 0.78, ph, 0.6) && !this.iDone) { pulse = 1; this.iDone = true; delivered++; } if (ph < 0.62) this.iDone = false; }

      
      trayGlow.material.opacity = 0.12 + pulse * 0.25; warm.intensity = 0;
      const pr = Math.round(pulse * 5) / 5; if (pr !== lastPulse && lazy(() => label.t.redraw(pulse))) lastPulse = pr;
      composer.render();
    };
    const redrawAll = () => { email.t.redraw(0); post.t.redraw(0, false); research.t.redraw(0); invoice.t.redraw(0, false); label.t.redraw(0); lastDraw.e = lastDraw.p = lastDraw.r = lastDraw.i = -1; };
    redrawAll();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawAll);
    if ('IntersectionObserver' in window) { this.io = new IntersectionObserver((es) => { this.offscreen = !es[0].isIntersecting; }, { rootMargin: '100px' }); this.io.observe(cv); }
    loop();
  }
}


// Boot: start the scene on the canvas with id "agent-scene"
window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('agent-scene');
  if (!canvas) return;
  // the scene renders at 1440x900; scale the stage to fit its container
  const stage = canvas.closest('.agent-hero-stage'), box = stage && stage.parentElement;
  if (box) { const fit = () => { stage.style.transform = 'scale(' + (box.clientWidth / 1440) + ')'; }; fit(); if ('ResizeObserver' in window) new ResizeObserver(fit).observe(box); else window.addEventListener('resize', fit); }
  window.agentScene = new AgentScene(canvas);
});
