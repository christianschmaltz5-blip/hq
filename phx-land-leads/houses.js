// Premium procedural houses (Spanish A/B/C, desert-modern M) for the 3D site viewer (phx-land-leads.html). Classic script, no assets: every texture is drawn on a small canvas.
// Globals: buildHouseV2(T, style 'M'|'A'|'B'|'C', hd{st,w,d,h,area}) -> Group, houseMaterials(T), applyStudioLook(T, renderer, scene), tuneStudioLights(sun, hemi, sr).
// House local frame (same contract as the old buildHouse / landscape.js): origin = footprint centre on the ground, +x along the front edge, garage wing on the +x side, +z toward the road.
// Geometry is merged per material (about 14 draw calls per house). Wall openings are real holes in extruded wall slabs, so windows and doors have true reveals.
const HV2 = { tex: new WeakMap(), mats: null, env: null };
const hvRng = s => { let a = s >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const hvCv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const hvT = (T, c, srgb) => { const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; if(srgb !== false) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };

function hvTextures(T){
  let k = HV2.tex.get(T); if(k) return k;
  const wrap = f => { for(const dx of [-256, 0, 256]) for(const dy of [-256, 0, 256]) f(dx, dy); };
  // stucco (2.4 m repeat): warm cream, soft blotches, vertical weathering streaks, sand speckle; the bump map is fine grain
  let r = hvRng(7), c = hvCv(256, 256), x = c.getContext('2d'); x.fillStyle = '#f5e9d0'; x.fillRect(0, 0, 256, 256);
  for(let i = 0; i < 30; i++){ const px = r() * 256, py = r() * 256, rad = 24 + r() * 56, col = r() < .5 ? 'rgba(214,180,130,.035)' : 'rgba(255,253,244,.08)'; wrap((dx, dy) => { const g = x.createRadialGradient(px + dx, py + dy, 0, px + dx, py + dy, rad); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px + dx - rad, py + dy - rad, rad * 2, rad * 2); }); }
  for(let i = 0; i < 70; i++){ x.fillStyle = `rgba(120,92,62,${.02 + r() * .03})`; const px = r() * 256, h = 50 + r() * 150; x.fillRect(px, 0, 1 + r() * 2.5, h); }
  for(let i = 0; i < 3500; i++){ x.fillStyle = r() < .5 ? 'rgba(120,95,65,.07)' : 'rgba(255,255,255,.12)'; x.fillRect(r() * 256, r() * 256, 1, 1); }
  const sMap = hvT(T, c); c = hvCv(256, 256); x = c.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
  for(let i = 0; i < 11000; i++){ const v = 80 + r() * 100 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2); }
  const sBump = hvT(T, c, false);
  // clay barrel tile (1 m repeat): 4 pan/cover pairs wide, 3 rows, per-tile colour, shaded barrels, overlap shadow at each row
  r = hvRng(11); c = hvCv(256, 256); x = c.getContext('2d'); const pal = ['#b4583a', '#c46a46', '#a64c32', '#bd6444', '#9c4733', '#cf7b53', '#b9603f'];
  for(let j = 0; j < 3; j++) for(let i = 0; i < 4; i++){
    const x0 = i * 64, y0 = j * 85.34; x.fillStyle = pal[r() * pal.length | 0]; x.fillRect(x0, y0, 64, 85.34);
    if(r() < .07){ x.fillStyle = 'rgba(40,20,15,.35)'; x.fillRect(x0, y0, 64, 85.34); } else if(r() < .1){ x.fillStyle = 'rgba(235,150,100,.25)'; x.fillRect(x0, y0, 64, 85.34); }
    const g = x.createLinearGradient(x0, 0, x0 + 64, 0); [[0, .32], [.16, 0], [.28, -.2], [.46, .42], [.52, .5], [.7, .05], [.85, -.15], [1, .32]].forEach(([p, v]) => g.addColorStop(p, v >= 0 ? `rgba(30,12,8,${v})` : `rgba(255,214,170,${-v})`)); x.fillStyle = g; x.fillRect(x0, y0, 64, 85.34);
    const v = x.createLinearGradient(0, y0, 0, y0 + 85.34); v.addColorStop(0, 'rgba(25,8,5,.5)'); v.addColorStop(.3, 'rgba(25,8,5,0)'); v.addColorStop(.86, 'rgba(255,215,170,.18)'); v.addColorStop(1, 'rgba(20,6,4,.55)'); x.fillStyle = v; x.fillRect(x0, y0, 64, 85.34);
  }
  for(let i = 0; i < 1400; i++){ x.fillStyle = r() < .5 ? 'rgba(255,230,200,.10)' : 'rgba(40,20,10,.10)'; x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1); }
  const tile = hvT(T, c);
  // wood grain (1 m repeat), grey so the material colour tints it
  r = hvRng(3); c = hvCv(128, 128); x = c.getContext('2d'); x.fillStyle = '#d9d2c8'; x.fillRect(0, 0, 128, 128);
  for(let i = 0; i < 160; i++){ x.strokeStyle = `rgba(70,45,25,${.05 + r() * .13})`; x.lineWidth = .6 + r() * 1.6; const px = r() * 128; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + r() * 8 - 4, 40, px + r() * 8 - 4, 90, px + r() * 6 - 3, 128); x.stroke(); }
  for(let i = 0; i < 3; i++){ x.fillStyle = 'rgba(60,35,18,.22)'; x.beginPath(); x.ellipse(r() * 128, r() * 128, 2 + r() * 2, 5 + r() * 4, 0, 0, 7); x.fill(); }
  const wood = hvT(T, c);
  // irregular flagstone / paver (2 m repeat) in running-bond courses
  r = hvRng(19); c = hvCv(256, 256); x = c.getContext('2d'); x.fillStyle = '#8c7e66'; x.fillRect(0, 0, 256, 256); const sp = ['#d8c8a8', '#cbb894', '#dccfb4', '#c2ae8c', '#d2c19f'];
  for(let yy = 0, j = 0; yy < 256; j++){ const hh = j % 2 ? 52 : 44; for(let xx = -(r() * 40); xx < 256; ){ const ww = 40 + r() * 38; x.fillStyle = sp[r() * sp.length | 0]; x.fillRect(xx + 2, yy + 2, ww - 4, hh - 4); xx += ww; } yy += hh; if(yy > 250) break; }
  for(let i = 0; i < 2200; i++){ x.fillStyle = r() < .5 ? 'rgba(90,70,45,.08)' : 'rgba(255,255,255,.1)'; x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1); }
  const stone = hvT(T, c); 
  // desert-modern set. Coursed limestone blocks (2.4 m repeat): grey joints, warm cream faces, light split-face mottling; the bump copy is the same drawing
  r = hvRng(41); c = hvCv(1024, 1024); x = c.getContext('2d'); x.fillStyle = '#b8a07c'; x.fillRect(0, 0, 1024, 1024); const lp = ['#dfcba8', '#d8c29c', '#e4d2b2', '#d2ba92', '#dcc7a2', '#cfb78f'];
  for(let j = 0; j < 11; j++){ const y0 = j * 1024 / 11, hh = 1024 / 11, cuts = [0]; while(cuts[cuts.length - 1] < 1024 - 250) cuts.push(cuts[cuts.length - 1] + 95 + r() * 150); cuts.push(1024); const off = r() * 1024;
    for(let i = 0; i < cuts.length - 1; i++) for(const wx of [-1024, 0]){ const X = cuts[i] + off + wx, W = cuts[i + 1] - cuts[i]; x.fillStyle = lp[(i * 5 + j * 3) % lp.length]; x.fillRect(X + 2, y0 + 2, W - 4, hh - 4); x.fillStyle = 'rgba(255,246,225,.3)'; x.fillRect(X + 2, y0 + 2, W - 4, 3); x.fillStyle = 'rgba(80,55,25,.28)'; x.fillRect(X + 2, y0 + hh - 6, W - 4, 4); x.fillRect(X + W - 5, y0 + 2, 3, hh - 4); } }
  for(let i = 0; i < 26000; i++){ x.fillStyle = r() < .5 ? 'rgba(105,75,40,.10)' : 'rgba(255,250,235,.13)'; x.fillRect(r() * 1024, r() * 1024, 1 + r() * 9, 1 + r() * 4); }
  for(let i = 0; i < 900; i++){ x.fillStyle = 'rgba(95,65,35,.16)'; x.beginPath(); x.ellipse(r() * 1024, r() * 1024, 2 + r() * 9, 1 + r() * 4, r() * 3, 0, 7); x.fill(); }
  const lime = hvT(T, c);
  // smooth sand-finish stucco: soft mottling only, no streaks (3 m repeat)
  r = hvRng(59); c = hvCv(512, 512); x = c.getContext('2d'); x.fillStyle = '#f4eee4'; x.fillRect(0, 0, 512, 512); for(let i = 0; i < 90; i++){ const X = r() * 512, Y = r() * 512, R = 30 + r() * 90, col = r() < .5 ? '190,160,120' : '255,255,250'; for(const ox of [-512, 0, 512]) for(const oy of [-512, 0, 512]){ const g = x.createRadialGradient(X + ox, Y + oy, 0, X + ox, Y + oy, R); g.addColorStop(0, `rgba(${col},.05)`); g.addColorStop(1, `rgba(${col},0)`); x.fillStyle = g; x.fillRect(X + ox - R, Y + oy - R, 2 * R, 2 * R); } } for(let i = 0; i < 16000; i++){ x.fillStyle = r() < .5 ? 'rgba(120,95,65,.05)' : 'rgba(255,255,255,.08)'; x.fillRect(r() * 512, r() * 512, 1.5, 1.5); }
  const plain = hvT(T, c);
  // desert gravel (2 m repeat): tumbled stones with a lit top and a shadow under each
  r = hvRng(61); c = hvCv(512, 512); x = c.getContext('2d'); x.fillStyle = '#a08c74'; x.fillRect(0, 0, 512, 512); const gp = ['#c9b496', '#b5a084', '#d6c4a8', '#aa957b', '#c0aa8d', '#dfd0b8', '#b09c86'];
  for(let i = 0; i < 5200; i++){ const X = r() * 512, Y = r() * 512, a = 2 + r() * 5, b2 = a * (.55 + r() * .35), q = r() * 3; for(const ox of [-512, 0, 512]) for(const oy of [-512, 0, 512]){ if(X + ox < -9 || X + ox > 521 || Y + oy < -9 || Y + oy > 521) continue; x.fillStyle = 'rgba(45,30,18,.5)'; x.beginPath(); x.ellipse(X + ox + 1, Y + oy + 1.3, a, b2, q, 0, 7); x.fill(); x.fillStyle = gp[i % 7]; x.beginPath(); x.ellipse(X + ox, Y + oy, a, b2, q, 0, 7); x.fill(); x.fillStyle = 'rgba(255,240,215,.2)'; x.beginPath(); x.ellipse(X + ox - .6, Y + oy - .8, a * .6, b2 * .5, q, 0, 7); x.fill(); } }
  const grav = hvT(T, c);
  // horizontal walnut planks (1 m repeat, 6 boards)
  r = hvRng(43); c = hvCv(512, 512); x = c.getContext('2d'); for(let j = 0; j < 6; j++){ const y0 = j * 512 / 6, v = [118, 106, 124, 111, 101, 120][j]; x.fillStyle = `rgb(${v},${v * .66 | 0},${v * .42 | 0})`; x.fillRect(0, y0, 512, 86); for(let i = 0; i < 70; i++){ const yy = y0 + r() * 84, am = 1 + r() * 3, ph = r() * 6; x.strokeStyle = `rgba(${r() < .55 ? '45,22,10' : '190,125,80'},${.05 + r() * .13})`; x.lineWidth = .6 + r() * 1.8; x.beginPath(); for(let t = 0; t <= 16; t++) x[t ? 'lineTo' : 'moveTo'](t * 32, yy + am * Math.sin(t * Math.PI / 8 + ph)); x.stroke(); } x.fillStyle = 'rgba(20,10,4,.85)'; x.fillRect(0, y0, 512, 3); }
  const plank = hvT(T, c);
  // room behind the glass (one 3.3 m storey tall, 6.6 m wide): ceiling wash with downlights, back wall, drapes, sofa, lamp, art, plus the pale sky and desert the glass mirrors
  r = hvRng(47); c = hvCv(1024, 512); x = c.getContext('2d'); let ig = x.createLinearGradient(0, 0, 0, 512); [[0, '#d9a868'], [.16, '#c08a50'], [.22, '#a87c4c'], [.7, '#8a6640'], [.84, '#6b4c30'], [.85, '#4a3423'], [1, '#33251a']].forEach(([q, k]) => ig.addColorStop(q, k)); x.fillStyle = ig; x.fillRect(0, 0, 1024, 512);
  for(let i = 0; i < 9; i++){ const X = 60 + i * 114; ig = x.createRadialGradient(X, 62, 1, X, 62, 58); ig.addColorStop(0, 'rgba(255,240,205,.95)'); ig.addColorStop(.12, 'rgba(255,225,165,.5)'); ig.addColorStop(1, 'rgba(255,205,130,0)'); x.fillStyle = ig; x.fillRect(X - 58, 4, 116, 116); }
  x.fillStyle = '#5a3b22'; x.fillRect(430, 150, 190, 280); x.fillStyle = 'rgba(255,205,140,.35)'; for(let i = 0; i < 4; i++) x.fillRect(440, 205 + i * 56, 170, 5); [[250, 170, 120, 86, '#d8c4a2'], [262, 182, 96, 62, '#9c7b58'], [742, 180, 86, 110, '#cdb48c'], [754, 194, 62, 82, '#7f8d86']].forEach(([a, b, w, h, k]) => { x.fillStyle = k; x.fillRect(a, b, w, h); });
  const sofa = (a, w, k) => { x.fillStyle = 'rgba(25,15,8,.45)'; x.fillRect(a - 4, 462, w + 8, 10); x.fillStyle = k; x.beginPath(); x.roundRect ? x.roundRect(a, 372, w, 92, 12) : x.rect(a, 372, w, 92); x.fill(); x.fillStyle = 'rgba(255,240,215,.35)'; x.fillRect(a + 10, 378, w - 20, 6); x.fillStyle = 'rgba(60,40,22,.3)'; x.fillRect(a, 424, w, 5); for(let i = 1; i < 3; i++) x.fillRect(a + w * i / 3, 380, 3, 80); }; sofa(180, 210, '#cdb797'); sofa(690, 230, '#bfa988');
  [[142, 300], [648, 290], [958, 305]].forEach(([X, Y]) => { x.fillStyle = '#2b2018'; x.fillRect(X - 2, Y, 4, 165); ig = x.createRadialGradient(X, Y, 3, X, Y, 95); ig.addColorStop(0, 'rgba(255,236,190,.95)'); ig.addColorStop(.2, 'rgba(255,208,135,.45)'); ig.addColorStop(1, 'rgba(255,195,115,0)'); x.fillStyle = ig; x.fillRect(X - 95, Y - 95, 190, 190); x.fillStyle = '#ffedc6'; x.fillRect(X - 20, Y - 20, 40, 34); });
  [[0, 74], [520, 46], [966, 58]].forEach(([X, W]) => { for(let i = 0; i < W; i += 4){ const q = .5 + .5 * Math.sin(i * .75); x.fillStyle = `rgba(${150 + q * 85 | 0},${120 + q * 80 | 0},${82 + q * 70 | 0},.9)`; x.fillRect(X + i, 34, 4.5, 450); } });
  for(let i = 0; i < 420; i++){ x.fillStyle = `rgba(38,44,28,${.05 + r() * .09})`; const X = r() * 1024, Y = 250 + r() * 200; x.beginPath(); x.ellipse(X, Y, 5 + r() * 26, 4 + r() * 16, r() * 3, 0, 7); x.fill(); }
  const room = hvT(T, c);
  // large-format travertine pavers (2.4 m repeat, 2 x 4 slabs)
  r = hvRng(53); c = hvCv(1024, 1024); x = c.getContext('2d'); x.scale(4, 4); x.fillStyle = '#9d8a72'; x.fillRect(0, 0, 256, 256); const tp = ['#d9c6ab', '#d0bb9e', '#e0cfb6', '#cbb698'];
  for(let j = 0; j < 4; j++) for(let i = -1; i < 2; i++){ x.fillStyle = tp[(i + 2 * j + 5) % 4]; x.fillRect(i * 128 + (j % 2) * 64 + .5, j * 64 + .5, 127, 63); } for(let i = 0; i < 1500; i++){ x.fillStyle = r() < .5 ? 'rgba(150,115,80,.06)' : 'rgba(255,248,235,.14)'; x.fillRect(r() * 256, r() * 256, 6 + r() * 40, .3 + r() * 1.1); }
  const trav = hvT(T, c); [lime, plain, grav, plank, room, trav].forEach(q => { q.anisotropy = 16; }); k = { sMap, sBump, tile, wood, stone, lime, plain, grav, plank, room, trav }; HV2.tex.set(T, k); return k;
}

function hvGlow(v){ if(HV2.mats && HV2.mats.glass){ HV2.mats.glass.emissiveIntensity = v; HV2.mats.mglass.emissiveIntensity = .95 + v; } }   // warm interior glow (0 by day, up to ~1 at dusk)
function houseMaterials(T){
  if(HV2.mats && HV2.mats.T === T) return HV2.mats;
  const t = hvTextures(T), env = HV2.env, S = (o, box, ei) => { const m = new T.MeshStandardMaterial(o); if(box) m.userData.box = box; if(env){ m.envMap = env; m.envMapIntensity = ei == null ? .35 : ei; } return m; };
  const st = { map: t.sMap, bumpMap: t.sBump, bumpScale: .7, roughness: .95, metalness: 0 };
  const m = { T,
    stucco: S({ ...st, color: '#f7efdf' }, 2.4), trim: S({ ...st, color: '#fffaf0' }, 2.4), plinth: S({ ...st, color: '#d9c7a4' }, 2.4),
    roof: S({ map: t.tile, bumpMap: t.tile, bumpScale: 2.2, roughness: .8, side: T.DoubleSide }), clay: S({ color: '#b25a3a', roughness: .75 }),
    wood: S({ map: t.wood, color: '#b27a44', roughness: .6 }, 1), beam: S({ map: t.wood, color: '#5b3b27', roughness: .7 }, 1),
    glass: S({ color: '#1f3852', roughness: .05, metalness: .25, emissive: '#ffb866', emissiveIntensity: 0 }, 0, 2.2), bronze: S({ color: '#2a221d', roughness: .42, metalness: .8 }, 0, .9), pool: S({ color: '#2aa6c4', roughness: .06, metalness: .1, emissive: '#0b4f68', emissiveIntensity: .35 }, 0, 1.5), iron: S({ color: '#202327', roughness: .5, metalness: .7 }, 0, .6),
    stone: S({ map: t.stone, bumpMap: t.stone, bumpScale: 1.5, color: '#ffffff', roughness: .92 }, 2), paver: S({ map: t.stone, bumpMap: t.stone, bumpScale: 1.5, color: '#efe6d6', roughness: .95 }, 2),
    leaf: S({ color: '#69875a', roughness: .8 }),
    mst: S({ map: t.plain, bumpMap: t.sBump, bumpScale: .25, roughness: .96, color: '#dcc6a6' }, 3, .15), mstone: S({ map: t.lime, bumpMap: t.lime, bumpScale: 3.2, roughness: .94, color: '#e9dcc6' }, 2.4, .15), mbronze: S({ color: '#33271f', roughness: .5, metalness: .35 }, 0, .6), mwood: S({ map: t.plank, color: '#f2dcc6', roughness: .55 }, 1, .3),
    mglass: S({ map: t.room, color: '#4a5058', roughness: .02, metalness: .6, emissive: '#ffffff', emissiveMap: t.room, emissiveIntensity: .95 }, 0, 1.1), mpave: S({ map: t.trav, bumpMap: t.trav, bumpScale: .7, roughness: .8, color: '#d6c8b6' }, 2.4, .2), mgrav: S({ map: t.grav, bumpMap: t.grav, bumpScale: 2, roughness: 1, color: '#e6dccd' }, 2, .1), mroof: S({ color: '#cfc5b4', roughness: 1 }, 0, .15),
    mrock: S({ map: t.plain, bumpMap: t.grav, bumpScale: 1.1, color: '#b59f86', roughness: 1 }, 1.6, .1), mcact: S({ color: '#a59244', roughness: .9 }, 0, .1), mleaf: S({ color: '#6d8262', roughness: .75 }, 0, .2), mfol: S({ color: '#8c9447', roughness: .85, side: T.DoubleSide }, 0, .1),
    lamp: new T.MeshStandardMaterial({ color: '#ffe2a0', emissive: '#ffb347', emissiveIntensity: 1.8 }) };
  return HV2.mats = m;
}

// ---- geometry collector: boxes / extrusions / bars with a transform stack, merged into one mesh per material ----
function hvBuilder(T, mats){
  const buckets = {}, st = [new T.Matrix4()], m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), p = new T.Vector3(), one = new T.Vector3(1, 1, 1), up = new T.Vector3(0, 1, 0);
  const B = {
    push(x, y, z, ry){ m.compose(p.set(x, y, z), q.setFromEuler(e.set(0, ry || 0, 0)), one); st.push(st[st.length - 1].clone().multiply(m)); }, pop(){ st.pop(); },
    add(key, geo, x, y, z, ry, rx){
      const g = geo.index ? geo.toNonIndexed() : geo; if(g !== geo) geo.dispose();
      m.compose(p.set(x || 0, y || 0, z || 0), q.setFromEuler(e.set(rx || 0, ry || 0, 0, 'YXZ')), one); g.applyMatrix4(st[st.length - 1].clone().multiply(m));
      (buckets[key] || (buckets[key] = [])).push(g);
    },
    box(key, w, h, d, x, y, z, ry){ const g = new T.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); B.add(key, g, x, y, z, ry); },
    cyl(key, rt, rb, h, seg, x, y, z, rx, ry){ const g = new T.CylinderGeometry(rt, rb, h, seg); g.translate(0, h / 2, 0); B.add(key, g, x, y, z, ry, rx); },
    shape(key, s, depth, x, y, z, ry){ B.add(key, new T.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 }), x, y, z, ry); },
    bar(key, a, b, r, seg){ const dv = new T.Vector3().subVectors(b, a), len = dv.length(); if(len < 1e-5) return; const g = new T.CylinderGeometry(r, r, len, seg || 6); g.applyMatrix4(new T.Matrix4().compose(a.clone().add(b).multiplyScalar(.5), new T.Quaternion().setFromUnitVectors(up, dv.normalize()), one)); B.add(key, g); },
    finish(){
      const grp = new T.Group();
      for(const key in buckets){
        const gs = buckets[key], n = gs.reduce((t, g) => t + g.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
        gs.forEach(g => { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); if(g.attributes.uv) uv.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; g.dispose(); });
        if(key === 'mglass') for(let i = 0; i < n; i++){ const side = Math.abs(nor[i * 3]) > .5, Y = pos[i * 3 + 1]; uv[i * 2] = ((side ? pos[i * 3 + 2] : pos[i * 3]) + 40) / 6.6; uv[i * 2 + 1] = Y / 3.3; }
        const sz = mats[key].userData.box; if(sz) for(let i = 0; i < n; i++){ const ax = Math.abs(nor[i * 3]), ay = Math.abs(nor[i * 3 + 1]), az = Math.abs(nor[i * 3 + 2]), X = pos[i * 3] / sz, Y = pos[i * 3 + 1] / sz, Z = pos[i * 3 + 2] / sz; if(ay >= ax && ay >= az){ uv[i * 2] = X; uv[i * 2 + 1] = Z; } else if(ax >= az){ uv[i * 2] = Z; uv[i * 2 + 1] = Y; } else { uv[i * 2] = X; uv[i * 2 + 1] = Y; } }
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
        const mesh = new T.Mesh(geo, mats[key]); mesh.name = 'hv-' + key; grp.add(mesh);
      }
      return grp;
    } };
  return B;
}

// ---- parts (all take the builder B; wall-local frame: x along the wall, y up, z out of the wall, front face at z = 0) ----
const hvPts = (T, cx, y0, w, h, arch, n = 10) => { const r = w / 2, P = [new T.Vector2(cx - r, y0), new T.Vector2(cx + r, y0)]; if(arch && h > r + .05){ P.push(new T.Vector2(cx + r, y0 + h - r)); for(let i = 1; i < n; i++){ const a = Math.PI * i / n; P.push(new T.Vector2(cx + r * Math.cos(a), y0 + h - r + r * Math.sin(a))); } P.push(new T.Vector2(cx - r, y0 + h - r)); } else P.push(new T.Vector2(cx + r, y0 + h), new T.Vector2(cx - r, y0 + h)); return P; };
function hvOpening(T, B, o){   // window / door / garage door assembled inside its hole
  if(o.mod) return hvModOpening(T, B, o);
  const { x, y, w, h } = o, arch = !o.flat, f = .07, s = o.sur == null ? .13 : o.sur, P = (ww, hh, cx, yy) => hvPts(T, cx == null ? x : cx, yy == null ? y : yy, ww, hh, arch);
  if(s > 0){ const ring = new T.Shape(hvPts(T, x, y - .02, w + 2 * s, h + s + .02, arch)); ring.holes.push(new T.Path(P(w, h))); B.shape('trim', ring, .05, 0, 0, 0); }
  if(o.garage){   // timber panel door under a beam header
    B.box('wood', w - .1, h - .08, .06, x, y + .04, -.2); for(let i = 1; i < 4; i++) B.box('beam', w - .1, .035, .08, x, y + .04 + (h - .08) * i / 4, -.17); B.box('beam', .05, h - .08, .08, x, y + .04, -.17); B.box('beam', w + .5, .22, .22, x, y + h, -.03);
    for(let i = 0; i < 2; i++) B.box('iron', .1, .02, .02, x + (i ? .3 : -.3), y + h * .55, -.14); return;
  }
  const ring2 = new T.Shape(P(w, h)); ring2.holes.push(new T.Path(P(w - 2 * f, h - 2 * f, x, y + f))); B.shape(o.door ? 'wood' : 'bronze', ring2, .06, 0, 0, -.28);
  if(o.door){
    B.shape('wood', new T.Shape(P(w - 2 * f, h - 2 * f, x, y + f)), .05, 0, 0, -.28);
    if(o.lites){ const g = new T.Shape(hvPts(T, x, y + h * .36, w - .5, h * .6, arch, 8)); B.shape('glass', g, .01, 0, 0, -.21); B.box('wood', .07, h - 2 * f, .09, x, y + f, -.23); for(let i = 0; i < 3; i++) B.box('wood', w - .45, .045, .08, x, y + h * (.4 + i * .17), -.23);
      for(let sx = -1; sx <= 1; sx += 2) B.box('wood', (w - .5) / 2 - .12, h * .26, .035, x + sx * (w - .5) / 4, y + .14, -.23); }
    else { B.box('beam', .06, h - .4, .09, x, y + f, -.23); for(let i = 0; i < 4; i++) for(let sx = -1; sx <= 1; sx += 2) B.box('iron', .06, .06, .03, x + sx * (w * .22), y + .5 + i * .45, -.21); B.box('iron', .5, .05, .03, x - w * .25, y + h * .45, -.21); B.box('iron', .5, .05, .03, x + w * .25, y + h * .45, -.21); }
    return;
  }
  B.shape('glass', new T.Shape(P(w - 2 * f + .02, h - 2 * f + .02, x, y + f - .01)), .01, 0, 0, -.25);
  const iw = w - 2 * f, nv = iw > 1.6 ? 2 : 1; for(let i = 1; i <= nv; i++) B.box('bronze', .035, h - 2 * f, .07, x - iw / 2 + iw * i / (nv + 1), y + f, -.25);
  [.3, .52, .74].forEach((q, k) => { if(k === 2 && !(h > 2)) return; B.box('bronze', iw, .035, .07, x, y + h * q, -.25); }); B.box('bronze', .05, .05, .07, x, y + f, -.25);
  B.box('stone', w + .3, .08, .26, x, y - .07, .13);
  if(o.shut){ const sw = .48, n = Math.floor((h - .4) / .17); [-1, 1].forEach(sg => { const X = x + sg * (w / 2 + (s || .13) + sw / 2 + .04); B.box('beam', sw, h - .2, .05, X, y + .1, .03); B.box('wood', .05, h - .2, .06, X - sw / 2 + .03, y + .1, .04); B.box('wood', .05, h - .2, .06, X + sw / 2 - .03, y + .1, .04); for(let k = 0; k < n; k++) B.box('wood', sw - .12, .025, .035, X, y + .22 + k * .17, .06); }); }
  if(o.grille){ const gh = Math.min(h * .72, h - w / 2 + .2); B.box('iron', w - .1, .03, .035, x, y + .12, -.04); B.box('iron', w - .1, .03, .035, x, y + gh * .55, -.04); B.box('iron', w - .1, .03, .035, x, y + gh, -.04); for(let i = 0; i <= 6; i++) B.box('iron', .022, gh - .1, .022, x - (w - .2) / 2 + i * (w - .2) / 6, y + .12, -.04); }
}
function hvWall(T, B, key, W, H, holes, t){   // wall slab with real openings, front face z = 0, extends back t
  const s = new T.Shape([[-W / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]].map(v => new T.Vector2(v[0], v[1])));
  holes.forEach(o => { if(!o.noHole) s.holes.push(new T.Path(hvPts(T, o.x, o.y, o.w, o.h, !o.flat))); });
  B.shape(key, s, t, 0, 0, -t); holes.forEach(o => { if(!o.open) hvOpening(T, B, o); });
}
function hvBlock(T, B, x0, x1, z0, z1, y0, y1, F, key){   // solid stucco core + a wall slab (with openings) on every face present in F
  const t = .3, H = y1 - y0; let a0 = x0, a1 = x1, b0 = z0, b1 = z1; key = key || 'stucco';
  if(F.l) a0 += t; if(F.r) a1 -= t; if(F.f) b1 -= t; if(F.b) b0 += t;
  B.box(key, a1 - a0, H, b1 - b0, (a0 + a1) / 2, y0, (b0 + b1) / 2);
  if(F.f){ B.push((x0 + x1) / 2, y0, z1, 0); hvWall(T, B, key, x1 - x0, H, F.f, t); B.pop(); }
  if(F.b){ B.push((x0 + x1) / 2, y0, z0, Math.PI); hvWall(T, B, key, x1 - x0, H, F.b, t); B.pop(); }
  if(F.l){ B.push(x0, y0, (b0 + b1) / 2, -Math.PI / 2); hvWall(T, B, key, b1 - b0, H, F.l, t); B.pop(); }
  if(F.r){ B.push(x1, y0, (b0 + b1) / 2, Math.PI / 2); hvWall(T, B, key, b1 - b0, H, F.r, t); B.pop(); }
}
function hvPlinth(B, x0, x1, z0, z1, noFront){ const h = .58, o = .06; B.box('stone', x1 - x0 + 2 * o, h, .3, (x0 + x1) / 2, 0, z0 - o + .05); if(!noFront) B.box('stone', x1 - x0 + 2 * o, h, .3, (x0 + x1) / 2, 0, z1 + o - .05); B.box('stone', .3, h, z1 - z0, x0 - o + .05, 0, (z0 + z1) / 2); B.box('stone', .3, h, z1 - z0, x1 + o - .05, 0, (z0 + z1) / 2); B.box('trim', x1 - x0 + 2 * o + .04, .05, .34, (x0 + x1) / 2, h, z0 - o + .05); if(!noFront) B.box('trim', x1 - x0 + 2 * o + .04, .05, .34, (x0 + x1) / 2, h, z1 + o - .05); }
function hvCornice(B, x0, x1, z0, z1, y){   // stepped plaster cornice ring, top face at y; exposed beam ends + corbels under the front and rear eaves
  for(let xx = x0 + .9; xx < x1 - .5; xx += 1.3) [[z1, 1], [z0, -1]].forEach(([zz, sg]) => { B.box('beam', .15, .17, .3, xx, y - .72, zz + sg * .1); B.box('trim', .2, .1, .3, xx, y - .82, zz + sg * .06); });
  [[.12, .22, .16], [.24, .1, .06]].forEach(([o, h, dy]) => { const W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, yy = y - h - dy;
    B.box('trim', W + 2 * o, h, .2 + o, cx, yy, z1 + o / 2 - .05); B.box('trim', W + 2 * o, h, .2 + o, cx, yy, z0 - o / 2 + .05); B.box('trim', .2 + o, h, D, x0 - o / 2 + .05, yy, cz); B.box('trim', .2 + o, h, D, x1 + o / 2 - .05, yy, cz); });
}
function hvRail(B, len, x, y, z, ry, h){   // wrought-iron rail along local +x from the origin, balusters every 13 cm, newel posts
  h = h || .95; B.push(x, y, z, ry); B.box('iron', len, .05, .07, len / 2, h - .05, 0); B.box('iron', len, .04, .05, len / 2, .08, 0);
  const n = Math.max(1, Math.ceil(len / .13)); for(let i = 0; i <= n; i++) B.box('iron', .02, h - .14, .02, len * i / n, .1, 0);
  const k = Math.max(1, Math.ceil(len / 2.4)); for(let i = 0; i <= k; i++){ B.box('iron', .07, h + .05, .07, len * i / k, 0, 0); B.box('iron', .1, .04, .1, len * i / k, h + .05, 0); }
  B.pop();
}
function hvHip(T, B, rw, rd, rh, x, y, z, ov){   // low-pitch tile hip roof over a wall footprint rw x rd, eaves at y, with fascia, soffit, rafter tails, ridge + hip caps
  if(rd > rw){ B.push(x, y, z, Math.PI / 2); hvHip(T, B, rd, rw, rh, 0, 0, 0, ov); B.pop(); return; }
  ov = ov == null ? .55 : ov; const a = rw / 2 + ov, b = rd / 2 + ov, rl = Math.max(0, a - b), ps = [], us = [], sl = Math.hypot(b, rh) / b;
  [[[-a, 0, b], [a, 0, b], [rl, rh, 0], [-rl, rh, 0]], [[a, 0, -b], [-a, 0, -b], [-rl, rh, 0], [rl, rh, 0]], [[a, 0, b], [a, 0, -b], [rl, rh, 0]], [[-a, 0, -b], [-a, 0, b], [-rl, rh, 0]]].forEach((f, k) => {
    const uvf = pt => k < 2 ? [pt[0], Math.hypot((k ? -b : b) - pt[2], pt[1])] : [pt[2] * (k === 2 ? -1 : 1), Math.hypot((k === 2 ? a : -a) - pt[0], pt[1])];
    (f.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]).forEach(i => { ps.push(...f[i]); us.push(...uvf(f[i])); }); });
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(ps, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(us, 2)); geo.computeVertexNormals(); B.add('roof', geo, x, y, z);
  B.push(x, y, z, 0);
  B.box('beam', 2 * a + .06, .2, .07, 0, -.12, b + .01); B.box('beam', 2 * a + .06, .2, .07, 0, -.12, -b - .01); B.box('beam', .07, .2, 2 * b, a + .01, -.12, 0); B.box('beam', .07, .2, 2 * b, -a - .01, -.12, 0); B.box('beam', 2 * a, .03, 2 * b, 0, -.1, 0);
  for(let i = -Math.floor(a / .6); i <= Math.floor(a / .6); i++){ B.box('beam', .09, .11, ov - .02, i * .6, -.23, b - ov / 2); B.box('beam', .09, .11, ov - .02, i * .6, -.23, -b + ov / 2); }
  for(let i = -Math.floor(b / .6); i <= Math.floor(b / .6); i++){ B.box('beam', ov - .02, .11, .09, a - ov / 2, -.23, i * .6); B.box('beam', ov - .02, .11, .09, -a + ov / 2, -.23, i * .6); }
  const V = (p, q, r2) => B.bar('clay', new T.Vector3(...p), new T.Vector3(...q), r2, 6); V([-rl - .1, rh + .03, 0], [rl + .1, rh + .03, 0], .11);
  [[-a, -b], [a, -b], [-a, b], [a, b]].forEach(([cx, cz]) => V([cx, .03, cz], [Math.sign(cx) * rl, rh + .03, 0], .09)); B.pop();
}
function hvShed(T, B, xa, xb, za, ya, zb, yb){   // lean-to tile roof sloping from (za, ya) down to (zb, yb), with fascia
  const L = Math.hypot(zb - za, ya - yb), g = new T.BufferGeometry(), P = [[xa, ya, za], [xb, ya, za], [xb, yb, zb], [xa, yb, zb]], U = [[xa, 0], [xb, 0], [xb, L], [xa, L]];
  g.setAttribute('position', new T.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => P[i]), 3)); g.setAttribute('uv', new T.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(i => U[i]), 2)); g.computeVertexNormals(); B.add('roof', g);
  B.box('beam', xb - xa + .1, .2, .08, (xa + xb) / 2, yb - .17, zb); B.box('beam', .08, .2, Math.abs(zb - za), xa, Math.min(ya, yb) - .1, (za + zb) / 2); B.box('beam', .08, .2, Math.abs(zb - za), xb, Math.min(ya, yb) - .1, (za + zb) / 2);
  B.bar('clay', new T.Vector3(xa - .05, ya + .02, za + .02), new T.Vector3(xb + .05, ya + .02, za + .02), .08, 6);
}
const hvPot = (T, B, x, z, y) => {
  y = y || 0; const pts = [[0, 0], [.17, 0], [.22, .05], [.3, .22], [.31, .42], [.27, .5], [.3, .53], [.3, .58], [.25, .58], [.23, .52], [0, .52]].map(v => new T.Vector2(v[0], v[1])); B.add('clay', new T.LatheGeometry(pts, 12), x, y, z);
  for(let k = 0; k < 9; k++){ const an = k * 2.4, a = new T.Vector3(x, y + .5, z), tp = a.clone().add(new T.Vector3(Math.cos(an) * .42, .5 + (k % 3) * .08, Math.sin(an) * .42)); B.bar('leaf', a, tp, .055, 4); }
};
const hvLantern = (T, B, x, y, z) => { B.box('iron', .1, .5, .05, x, y, z); B.box('iron', .2, .04, .22, x, y + .04, z + .12); B.box('lamp', .16, .28, .16, x, y + .08, z + .12); B.box('iron', .22, .04, .24, x, y + .36, z + .12); B.cyl('iron', 0, .13, .12, 4, x, y + .4, z + .12); };
function hvChimney(T, B, x, y, z, hgt){
  B.box('stucco', .95, hgt, .95, x, y, z); B.box('trim', 1.15, .12, 1.15, x, y + hgt - .5, z); B.box('trim', 1.25, .16, 1.25, x, y + hgt, z); B.box('iron', .7, .02, .7, x, y + hgt + .16, z);
  [-.2, .2].forEach(dx => B.cyl('clay', .13, .15, .5, 8, x + dx, y + hgt + .16, z));
}
const hvSteps = (B, x, z, w, top) => { for(let i = 0; i < 3; i++){ const hh = top * (3 - i) / 3; B.box('stone', w + i * .1, hh, .34, x, 0, z + .17 + i * .34); } };

// ---- Style A: cream stucco 2-story, wavy parapet over a curved barrel-tile roof, arched windows, balcony, curved stair, lantern ----
function hvA(T, B, hd){
  const { st, w, d } = hd, FH = 3.2, H = st * FH, gw = Math.min(w * .35, 65.03 / d), mw = w - gw, mx = -gw / 2, gx = w / 2 - gw / 2, fz = d / 2, gdw = Math.min(3.4, gw - .8), gz = fz - 1.6, GHt = FH - .45, dg = d - 1.6, zc = -.8;   // garage wing set back 1.6 m and lower than the main floor
  const n = 2 * Math.floor((mw - 3) / 6.5) + 1, mid = (n - 1) / 2, cols = Array.from({ length: n }, (_, i) => (i - mid) * (n > 1 ? (mw - 3.6) / (n - 1) : 0)), fr = [], bk = [], lf = [], rt = [];
  cols.forEach((lx, i) => { if(i === mid){ fr.push({ x: lx, y: .5, w: 2, h: 2.35, door: 1, lites: 1, sur: .16 }); if(st > 1) fr.push({ x: lx, y: FH + .05, w: 1.9, h: 2.8, door: 1, lites: 1, sur: .2 }); bk.push({ x: lx, y: .5, w: 2.2, h: 2.6, door: 1, lites: 1, sur: .15 }); if(st > 1) bk.push({ x: lx, y: FH + .5, w: 1.3, h: 2.3 }); }
    else { fr.push({ x: lx, y: .62, w: 1.3, h: 2.3, shut: 1 }); bk.push({ x: lx, y: .62, w: 1.3, h: 2.3 }); if(st > 1){ fr.push({ x: lx, y: FH + .6, w: 1.3, h: 2.2, shut: 1 }); bk.push({ x: lx, y: FH + .6, w: 1.3, h: 2.2 }); } } });
  [-1, 1].forEach(s => { lf.push({ x: s * d * .22, y: .62, w: 1.3, h: 2.3 }); if(st > 1) lf.push({ x: s * d * .22, y: FH + .6, w: 1.3, h: 2.2 }); }); if(st > 1) rt.push({ x: 0, y: FH + .6, w: 1.3, h: 2.2 });
  hvBlock(T, B, -w / 2, w / 2 - gw, -fz, fz, 0, H, { f: fr, b: bk, l: lf, r: st > 1 ? rt : null }); hvBlock(T, B, w / 2 - gw, w / 2, -fz, gz, 0, GHt, { f: [{ x: 0, y: .04, w: gdw, h: 2.3, flat: 1, garage: 1, sur: .1 }], b: [{ x: 0, y: 1.2, w: 1, h: 1.2, flat: 1 }], r: [{ x: 0, y: 1.2, w: 1, h: 1.2, flat: 1 }] });
  hvPlinth(B, -w / 2, w / 2 - gw, -fz, fz); hvPlinth(B, w / 2 - gw, w / 2, -fz, gz, true);
  hvCornice(B, -w / 2, w / 2 - gw, -fz, fz, H); if(st > 1) B.box('trim', mw + .16, .16, d + .16, mx, FH - .1, 0);
  // barrel-tile vault between wavy stucco parapets
  const sag = 1, ch = mw + .5, Rv = (ch * ch / 4 + sag * sag) / (2 * sag), th = 2 * Math.asin(ch / 2 / Rv), vg = new T.CylinderGeometry(Rv, Rv, d + .6, 28, 1, true, -th / 2, th), uv = vg.attributes.uv;
  for(let i = 0; i < uv.count; i++){ const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, v * (d + .6), u * Rv * th); }
  B.add('roof', vg, mx, H + sag - Rv, 0, 0, -Math.PI / 2);
  [fz - .3, -fz].forEach(zz => { const s = new T.Shape(); s.moveTo(-ch / 2, 0); for(let i = 0; i <= 40; i++){ const x = -ch / 2 + ch * i / 40, u = x / (ch / 2); s.lineTo(x, sag * (1 - u * u) + .45 + .22 * Math.cos(x * 2.2)); } s.lineTo(ch / 2, 0); B.shape('stucco', s, .3, mx, H, zz); });
  [-1, 1].forEach(sg => { B.box('stucco', .3, .5, d, mx + sg * (mw / 2 - .15), H, 0); B.box('trim', .38, .05, d + .04, mx + sg * (mw / 2 - .15), H + .5, 0); });
  B.box('stucco', gw + .1, .2, dg + .1, gx, GHt, zc); [[gw + .1, .4, .2, 0, gz], [gw + .1, .4, .2, 0, -fz], [.2, .4, dg, gw / 2, zc], [.2, .4, dg, -gw / 2, zc]].forEach(([bw, bh, bd, dx, z]) => { B.box('stucco', bw, bh, bd, gx + dx, GHt + .2, z); B.box('trim', bw + .06, .05, bd + .06, gx + dx, GHt + .6, z); });
  hvCornice(B, w / 2 - gw, w / 2, -fz, gz, GHt);
  hvSteps(B, mx, fz, 2.9, .5);
  if(st > 1){   // balcony on corbels, iron rail, curved stair wrapping the corner
    B.box('stucco', mw, .22, 1.3, mx, FH - .22, fz + .65); B.box('trim', mw + .1, .06, 1.4, mx, FH, fz + .65); for(let i = 0; i < Math.ceil(mw / 2.4); i++) B.box('stucco', .24, .4, .9, mx - mw / 2 + .6 + i * (mw - 1.2) / Math.max(1, Math.ceil(mw / 2.4) - 1), FH - .62, fz + .45);
    hvRail(B, mw, mx - mw / 2, FH + .06, fz + 1.25, 0); hvRail(B, 1.2, mx + mw / 2, FH + .06, fz + 1.25, Math.PI / 2); hvRail(B, 1.2, mx - mw / 2, FH + .06, fz + 1.25, Math.PI / 2);
    const N = 18, r = 1.4, sw = Math.PI * .9, C = [mx - mw / 2 - r, fz + .65];
    for(let i = 0; i < N; i++){ const an = i / N * sw, hh = FH * (1 - i / N), X = C[0] + r * Math.cos(an), Z = C[1] - r * Math.sin(an); B.box('stucco', 1.1, Math.max(.05, hh - .06), r * sw / N * 1.25, X, 0, Z, an); B.box('wood', 1.14, .06, r * sw / N * 1.3, X, hh - .06, Z, an); }
  }
  if(st > 1) [-1, 1].forEach(sg => { B.box('stucco', .4, FH - .24, 1.3, mx + sg * 1.78, 0, fz + .65); B.box('stone', .46, .5, 1.36, mx + sg * 1.78, 0, fz + .65); B.box('trim', .46, .06, 1.36, mx + sg * 1.78, .5, fz + .65); });   // recessed entry alcove under the balcony
  hvLantern(T, B, mx + 1.4, 1.95 + .6, fz + .04); hvLantern(T, B, mx - 1.4, 1.95 + .6, fz + .04);
  hvPot(T, B, mx - 2.2, fz + .9, 0); hvPot(T, B, mx + 2.2, fz + .9, 0); hvPot(T, B, mx - mw / 2 + .8, fz + .5, 0);
  B.box('paver', gdw + .4, .05, 10.6, gx, 0, gz + 5.3);
  if(st === 1){ const px = s => mx + s * 1.9; [-1, 1].forEach(s => { B.box('stone', .62, .3, .62, px(s), 0, fz + 1.5); B.box('stucco', .5, 2.7, .5, px(s), .3, fz + 1.5); B.box('trim', .66, .14, .66, px(s), 3.0, fz + 1.5); });   // entry portal: columns, beam, tile lean-to
    B.box('beam', 4.5, .24, .28, mx, 3.0, fz + 1.5); for(let x = -2; x <= 2.01; x += .6) B.box('beam', .1, .12, 1.7, mx + x, 3.22, fz + .7); hvShed(T, B, mx - 2.4, mx + 2.4, fz + .02, 3.6, fz + 1.95, 3.3); B.box('paver', 4.4, .06, 1.6, mx, 0, fz + .8); }
  return H + 3;
}

// ---- Style B: villa, hip tile roofs at two levels, chimney, arched French doors, roof terrace with iron rail, timber pergola porch ----
function hvB(T, B, hd){
  const { st, w, d } = hd, FH = 3.2, gw = Math.min(w * .35, 65.03 / d), mw = w - gw, mx = -gw / 2, gx = w / 2 - gw / 2, fz = d / 2, gdw = Math.min(3.4, gw - .8), gz = fz - 1.6, dg = d - 1.6;   // garage wing set back 1.6 m
  const n = 2 * Math.floor((mw - 3) / 6.5) + 1, mid = (n - 1) / 2, cols = Array.from({ length: n }, (_, i) => (i - mid) * (n > 1 ? (mw - 3.6) / (n - 1) : 0)), fr = [], bk = [], lf = [], up = [], ub = [], ul = [];
  const ud = d * .55, tz = fz - d * .45, pw = 4.6, pd = 2.8;
  cols.forEach((lx, i) => { if(i === mid){ fr.push({ x: lx, y: .5, w: 2, h: 2.35, door: 1, lites: 1, sur: .16 }); bk.push({ x: lx, y: .5, w: 2.2, h: 2.4, door: 1, lites: 1, sur: .15 }); up.push({ x: lx, y: .14, w: 2, h: 2.7, door: 1, lites: 1, sur: .16 }); }
    else { const big = i % 2 === 0; fr.push({ x: lx, y: .5, w: big ? 1.9 : 1.3, h: big ? 2.5 : 2.3, door: big, lites: big, sur: .13, shut: !big }); bk.push({ x: lx, y: .62, w: 1.3, h: 2.3 }); up.push({ x: lx, y: .6, w: 1.3, h: 2.2, shut: 1 }); } ub.push({ x: lx, y: .6, w: 1.3, h: 2.2 }); });
  [-1, 1].forEach(s => { lf.push({ x: s * d * .22, y: .62, w: 1.3, h: 2.3 }); ul.push({ x: s * ud * .22, y: .6, w: 1.2, h: 2.2 }); });
  hvBlock(T, B, -w / 2, w / 2 - gw, -fz, fz, 0, FH, { f: fr, b: bk, l: lf, r: null });
  hvBlock(T, B, w / 2 - gw, w / 2, -fz, gz, 0, FH - .6, { f: [{ x: 0, y: .04, w: gdw, h: 2.2, flat: 1, garage: 1, sur: .1 }], b: [{ x: 0, y: 1.2, w: 1, h: 1.2, flat: 1 }], r: [{ x: 0, y: 1.2, w: 1, h: 1.2, flat: 1 }] });
  hvPlinth(B, -w / 2, w / 2 - gw, -fz, fz); hvPlinth(B, w / 2 - gw, w / 2, -fz, gz, true); hvCornice(B, -w / 2, w / 2 - gw, -fz, fz, FH); hvCornice(B, w / 2 - gw, w / 2, -fz, gz, FH - .6);
    let top;
  if(st > 1){
    hvBlock(T, B, -w / 2, w / 2 - gw, -fz, -fz + ud, FH, 2 * FH, { f: up, b: ub, l: ul, r: ul }); hvCornice(B, -w / 2, w / 2 - gw, -fz, -fz + ud, 2 * FH); B.box('trim', mw + .16, .16, ud + .16, mx, FH + .02, -fz + ud / 2);
    const tdz = d - ud; B.box('paver', mw, .14, tdz, mx, FH, fz - tdz / 2); B.box('trim', mw + .3, .3, .26, mx, FH, fz + .05); [-1, 1].forEach(sg => B.box('trim', .26, .3, tdz, mx + sg * (mw / 2 + .02), FH, fz - tdz / 2));
    hvRail(B, mw, mx - mw / 2, FH + .3, fz, 0, .8); [-1, 1].forEach(sg => hvRail(B, tdz, mx + sg * (mw / 2 - .1), FH + .3, fz, sg > 0 ? Math.PI / 2 : Math.PI / 2, .8));
    hvHip(T, B, mw, ud, 1.3, mx, 2 * FH, -fz + ud / 2, .55); hvChimney(T, B, mx - mw / 2 + 1.8, 2 * FH, -fz + ud / 2, 2.4); top = 2 * FH + 4;
    [-1, 1].forEach(sg => hvLantern(T, B, mx + sg * 2.4, FH + 1.9, tz + .04));
  } else { hvHip(T, B, mw, d, 1.5, mx, FH, 0, .55); hvChimney(T, B, mx - mw / 2 + 1.8, FH + .3, 0, 2.2); top = FH + 4; hvLantern(T, B, mx + 2.4, 1.9, fz + .04); hvLantern(T, B, mx - 2.4, 1.9, fz + .04); }
  hvHip(T, B, gw, dg, .8, gx, FH - .6, -.8, .55);
  // raised porch under a timber pergola with a lean-to tile roof
  B.box('stone', pw + .4, .5, pd, mx, 0, fz + pd / 2); hvSteps(B, mx, fz + pd, 2.8, .5);
  [-1, 1].forEach(sx => [.25, pd - .2].forEach(pz => { const px = mx + sx * (pw / 2 - .15); B.box('beam', .22, 2.2, .22, px, .5, fz + pz); B.box('beam', .36, .14, .36, px, 2.55, fz + pz); B.box('stone', .34, .12, .34, px, .5, fz + pz); }));
  B.box('beam', pw, .22, .22, mx, 2.45, fz + pd - .2); for(let x = -pw / 2 + .2; x <= pw / 2; x += .6) B.box('beam', .12, .13, pd + .2, mx + x, 2.62, fz + pd / 2 + .05);
  hvShed(T, B, mx - pw / 2 - .2, mx + pw / 2 + .2, fz, 2.95, fz + pd + .25, 2.72);
  B.box('paver', w + 2, .06, 6, 0, 0, fz + 3); B.box('paver', gdw + .4, .06, 14.6, gx, 0, gz + 7.3);
  hvPot(T, B, mx - 3.2, fz + .9, 0); hvPot(T, B, mx + 3.2, fz + .9, 0);
  return top;
}

// ---- Style C: single-story Spanish ranch, U-plan around a front courtyard, deep arched loggia with vigas, 3-car garage wing, tall chimney ----
function hvC(T, B, hd){
  const { w, d } = hd, fz = d / 2, gz = fz - 1.6, dg = d - 1.6, EY = 3.2, lw = Math.max(4.4, Math.min(7, w * .22)), cgw = Math.min(w * .4, 9.4), cd = Math.max(3.9, Math.min(5.3, d * .3)), ld = 2.5, x0 = -w / 2 + lw, x1 = w / 2 - cgw, cw = x1 - x0, cx = (x0 + x1) / 2, HM = 3.9, zm = fz - cd, zl = zm + ld;
  // left bedroom wing (arched grilled windows): front, court side, rear, outer side
  const arch = (x, y, w2, h) => ({ x, y, w: w2, h, grille: 1 }), cl = fz - cd / 2;
  hvBlock(T, B, -w / 2, x0, -fz, fz, 0, EY, { f: lw > 5.6 ? [arch(-lw / 2 + 1.4, .7, 1.2, 2.3), arch(lw / 2 - 1.4, .7, 1.2, 2.3)] : [arch(0, .7, 1.2, 2.3)], b: [arch(0, .8, 1.2, 2.2)], l: [arch(-d * .22, .8, 1.2, 2.2), arch(d * .22, .8, 1.2, 2.2)], r: [arch(-cl, .7, 1.2, 2.3)] });
  // garage wing: three timber doors under beam headers
  const gn = 3, dw = Math.min(2.6, (cgw - 1.5) / gn), pier = (cgw - gn * dw) / (gn + 1), gh = [];
  for(let i = 0; i < gn; i++) gh.push({ x: -cgw / 2 + pier * (i + 1) + dw * (i + .5), y: .04, w: dw, h: 2.3, flat: 1, garage: 1, sur: .1 });
  hvBlock(T, B, x1, w / 2, -fz, gz, 0, 2.75, { f: gh, b: [{ x: 0, y: 1.2, w: 1.2, h: 1.2, flat: 1 }], l: [arch(cl + .8, .8, 1.1, 2)], r: [{ x: -2, y: 1.2, w: 1, h: 1.2, flat: 1 }, { x: 2, y: 1.2, w: 1, h: 1.2, flat: 1 }] });
  // centre block behind the court: heavy arched door, grilled windows, rear French doors
  const nb = Math.max(1, Math.round(cw / 3)), bay = cw / nb, mf = [{ x: 0, y: .5, w: 2, h: 2.6, door: 1, sur: .3 }], mb = [];
  for(let i = 0; i < nb; i++){ const bx = -cw / 2 + bay * (i + .5); if(Math.abs(bx) > .6) mf.push(arch(bx, .8, 1.3, 2.4)); mb.push({ x: bx, y: .12, w: 1.5, h: 2.7, door: 1, lites: 1, sur: .16 }); }
  hvBlock(T, B, x0, x1, -fz, zm, 0, HM, { f: mf, b: mb });
  hvPlinth(B, -w / 2, x0, -fz, fz); hvPlinth(B, x1, w / 2, -fz, gz, true); hvPlinth(B, x0, x1, -fz, zm, true);
  // loggia: stone floor, arcade wall with arched bays, viga ceiling, lean-to tile roof; entry steps
  const arc = []; for(let i = 0; i < nb; i++) arc.push({ x: -cw / 2 + bay * (i + .5), y: .12, w: bay - .75, h: 2.65, open: 1 });
  B.push(cx, 0, zl, 0); hvWall(T, B, 'stucco', cw, 2.95, arc, .4); B.pop(); B.box('trim', cw + .2, .22, .6, cx, 2.95, zl - .15); B.box('stone', cw, .12, ld, cx, 0, zm + ld / 2);
  for(let vx = x0 + .3; vx < x1 - .1; vx += .6) B.cyl('beam', .085, .085, ld + .25, 8, vx, 3.0, zm, Math.PI / 2);
  B.box('wood', cw, .04, ld, cx, 3.12, zm + ld / 2); hvShed(T, B, x0 - .2, x1 + .2, zm, 3.55, zl + .45, 3.2);
  for(let z = zm + .5; z < fz - .3; z += .65){ B.bar('beam', new T.Vector3(x0 - .05, 2.85, z), new T.Vector3(x0 + .3, 2.85, z), .08, 8); B.bar('beam', new T.Vector3(x1 + .05, 2.7, z), new T.Vector3(x1 - .3, 2.7, z), .08, 8); }
  // court: pavers + apron, clay pots, wall lantern at the door
  const cz = fz - zl + 1.2; B.box('paver', cw, .07, cz, cx, 0, zl + cz / 2); B.box('paver', 5.6, .05, 9, cx, 0, fz + 4.5); B.box('paver', cgw - 1.2, .05, 10.6, w / 2 - cgw / 2, 0, gz + 5.3);
  hvPot(T, B, cx - 1.9, zm + 1.2, .12); hvPot(T, B, cx + 1.9, zm + 1.2, .12); hvPot(T, B, x0 + .8, fz - .7, .07); hvPot(T, B, x1 - .8, fz - .7, .07); hvLantern(T, B, cx + 1.45, 2.1, zm + .02);
  // roofs: centre block tall hip, wings lower hips; chimney
  hvHip(T, B, cw, zm + fz, 1.15, cx, HM, (zm - fz) / 2, .55); hvHip(T, B, lw, d, .9, -w / 2 + lw / 2, EY, 0, .5); hvHip(T, B, cgw, dg, .8, w / 2 - cgw / 2, 2.75, -.8, .5);
  hvChimney(T, B, x0 + 1.4, HM - .1, -fz + 2.6, 3.0); hvCornice(B, x0, x1, -fz, zm, HM);
  return HM + 3.6;
}

// rear covered loggia (stucco columns, beams, tile lean-to) opening onto a paver patio with a plunge pool; sits on the extended rear of the graded pad
function hvRear(T, B, hd, style){
  const { w, d } = hd, z0 = -d / 2, gw = Math.min(w * .35, 65.03 / d); let cx, wr;
  if(style === 'C'){ const lw = Math.max(4.4, Math.min(7, w * .22)), cgw = Math.min(w * .4, 9.4), x0 = -w / 2 + lw, x1 = w / 2 - cgw; cx = (x0 + x1) / 2; wr = (x1 - x0) * .85; } else { cx = -gw / 2; wr = (w - gw) * .7; }
  const nc = Math.max(3, Math.round(wr / 3.2) + 1), ld = 3.2, ya = 3.3, yb = 2.95;
  B.box('paver', wr + 2, .05, ld + .3, cx, 0, z0 - (ld + .3) / 2); B.box('paver', wr + 2, .05, 4.9, cx, 0, z0 - ld - .3 - 2.45);
  for(let i = 0; i < nc; i++){ const x = cx - wr / 2 + wr * i / (nc - 1); B.box('stone', .6, .35, .6, x, .05, z0 - ld + .1); B.box('stucco', .42, 2.5, .42, x, .4, z0 - ld + .1); B.box('trim', .6, .16, .6, x, 2.9, z0 - ld + .1); B.box('beam', .26, .3, .36, x, 2.72, z0 - ld - .15); }
  B.box('beam', wr + .5, .3, .3, cx, 2.9, z0 - ld + .1); for(let x = -wr / 2; x <= wr / 2 + .01; x += .6) B.cyl('beam', .075, .075, ld + .5, 8, cx + x, 2.97, z0 + .1, Math.PI / 2, 0);
  hvShed(T, B, cx - wr / 2 - .3, cx + wr / 2 + .3, z0 - .02, ya, z0 - ld - .4, yb);
  const pz = z0 - ld - .3 - 2.45, pw = Math.min(3.4, wr * .5), pl = 3.6; if(!hd.noPool){ B.box('stone', pw + .5, .1, pl + .5, cx, .05, pz); B.box('pool', pw, .02, pl, cx, .156, pz); B.box('stone', pw + .5, .06, .25, cx, .15, pz - pl / 2 - .12); B.box('stone', pw + .5, .06, .25, cx, .15, pz + pl / 2 + .12); }   // landscape.js draws its own pool when Landscaping is on
  hvPot(T, B, cx - wr / 2 - 1, z0 - ld - 1.5, 0); hvPot(T, B, cx + wr / 2 + 1, z0 - ld - 1.5, 0);
}

// ---- Style M: desert modern. Flat parapets, stucco volumes, a limestone tower with a two-storey window, wood-soffit terrace, bronze canopies ----
function hvModOpening(T, B, o){   // flush bronze frame, thin mullions; mod: 'win' | 'door' | 'garage'
  const { x, y, w, h } = o, f = .06, zf = -.24, fr = (cx, yy, ww, hh) => { B.box('mbronze', ww, f, .1, cx, yy, zf); B.box('mbronze', ww, f, .1, cx, yy + hh - f, zf); [-1, 1].forEach(s => B.box('mbronze', f, hh, .1, cx + s * (ww - f) / 2, yy, zf)); };
  if(o.mod === 'garage'){ B.box('mwood', w, h, .06, x, y, zf); B.box('mbronze', w, .05, .1, x, y + h - .05, zf); [-1, 1].forEach(s => B.box('mbronze', .05, h, .1, x + s * (w - .05) / 2, y, zf)); return; }
  if(o.mod === 'door'){   // wide pivot door on the right, two full-height side lights on the left
    const dw = Math.min(1.3, w * .5), dx = x + w / 2 - dw / 2, sw = w - dw, sx = x - w / 2 + sw / 2; fr(sx, y, sw, h); B.box('mbronze', .05, h, .1, sx, y, zf); B.box('mglass', sw, h, .02, sx, y, zf - .02);
    B.box('mwood', dw - .04, h, .08, dx, y, zf); for(let i = 1; i < 5; i++) B.box('mbronze', .012, h, .01, dx - dw / 2 + dw * i / 5, y, zf + .045); B.box('mbronze', .05, 1.5, .07, dx - dw / 2 + .18, y + .6, zf + .08); return; }
  fr(x, y, w, h); B.box('mglass', w, h, .02, x, y, zf - .02);
  const nc = o.cols || 1, nr = o.rows || 1; for(let i = 1; i < nc; i++) B.box('mbronze', .05, h, .09, x - w / 2 + w * i / nc, y, zf); for(let i = 1; i < nr; i++) B.box('mbronze', w, .05, .09, x, y + h * i / nr, zf);
  if(o.band) B.box('mbronze', w, .34, .12, x, y + o.band, zf);
}
function hvParapet(B, x0, x1, z0, z1, y, key, h){   // upstand ring with a thin metal coping round a flat membrane roof
  h = h || .4; const t = .22, W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; B.box('mroof', W - t, .04, D - t, cx, y, cz);
  [[W, t, cx, z1 - t / 2], [W, t, cx, z0 + t / 2], [t, D - 2 * t, x0 + t / 2, cz], [t, D - 2 * t, x1 - t / 2, cz]].forEach(([bw, bd, X, Z]) => { B.box(key, bw, h, bd, X, y, Z); B.box('mbronze', bw + .05, .035, bd + .05, X, y + h, Z); });
}
function hvCanopy(B, x0, x1, z0, z1, y, h, lights){   // bronze-edged slab with a timber soffit and recessed downlights
  B.box('mbronze', x1 - x0, h, z1 - z0, (x0 + x1) / 2, y, (z0 + z1) / 2); B.box('mwood', x1 - x0 - .16, .03, z1 - z0 - .16, (x0 + x1) / 2, y - .03, (z0 + z1) / 2);
  for(let i = 0; i < (lights || 0); i++) B.cyl('lamp', .06, .06, .02, 10, x0 + (x1 - x0) * (i + .5) / lights, y - .045, (z0 + z1) / 2);
}
function hvBarRail(B, len, x, y, z, ry){   // horizontal-bar rail along local +x
  B.push(x, y, z, ry); const k = Math.max(1, Math.ceil(len / 1.5)); for(let i = 0; i <= k; i++) B.box('mbronze', .05, 1, .05, len * i / k, 0, 0); for(let i = 0; i < 6; i++) B.box('mbronze', len, .022, .022, len / 2, .14 + i * .14, 0); B.box('mbronze', len, .05, .07, len / 2, .98, 0); B.pop();
}
function hvSconce(B, x, y, z){ B.box('mbronze', .12, .5, .08, x, y, z + .04); B.box('lamp', .07, .38, .03, x, y + .06, z + .09); }
function hvLeaves(T, n, size, R, at){   // n small folded leaf cards; at(i) -> [x, y, z, nx, ny, nz]; normals follow the crown so foliage shades as a volume
  const P = new Float32Array(n * 18), N = new Float32Array(n * 18), a = new T.Vector3(), b = new T.Vector3(), nn = new T.Vector3();
  for(let i = 0; i < n; i++){ const [x, y, z, nx, ny, nz] = at(i); a.set(R() - .5, R() - .5, R() - .5).normalize(); b.set(R() - .5, R() - .5, R() - .5).cross(a).normalize(); const L = size * (.7 + R() * .7), W = L * .34; nn.set(nx + (R() - .5) * .5, ny + .25, nz + (R() - .5) * .5).normalize();
    const q = [[-1, 0], [0, -1], [1, 0], [-1, 0], [1, 0], [0, 1]]; for(let k = 0; k < 6; k++){ const u = q[k][0] * L, v = q[k][1] * W, o = i * 18 + k * 3; P[o] = x + a.x * u + b.x * v; P[o + 1] = Math.max(.02, y + a.y * u + b.y * v); P[o + 2] = z + a.z * u + b.z * v; N[o] = nn.x; N[o + 1] = nn.y; N[o + 2] = nn.z; } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 12), 2)); return g;
}
function hvDesert(T, B, items){   // [kind, x, z, size]: agave, barrel, column cactus, boulder, shrub, palo verde tree
  const put = (key, g, x, y, z) => B.add(key, g, x, y, z, 0), R = hvRng(items.length * 97 + 5), V = (x, y, z) => new T.Vector3(x, y, z);
  const crown = (key, n, size, cx, cy, cz, rx, ry) => put(key, hvLeaves(T, n, size, R, () => { const th = R() * 6.2832, u = R() * 2 - 1, q = Math.sqrt(1 - u * u), k = Math.cbrt(.25 + .75 * R()); return [Math.cos(th) * q * rx * k, u * ry * k, Math.sin(th) * q * rx * k, Math.cos(th) * q, u, Math.sin(th) * q]; }), cx, cy, cz);
  const ribbed = (key, rad, h, n, x, z, cap) => { const g = new T.CylinderGeometry(rad, rad, h, n * 4, 1, true), p = g.attributes.position; for(let i = 0; i < p.count; i++){ const a = Math.atan2(p.getZ(i), p.getX(i)), q = 1 + .09 * Math.cos(a * n); p.setX(i, p.getX(i) * q); p.setZ(i, p.getZ(i) * q); } g.computeVertexNormals(); put(key, g, x, h / 2, z); const s = new T.SphereGeometry(rad * 1.02, n * 2, 6, 0, Math.PI * 2, 0, Math.PI / 2); put(key, s, x, h, z); };
  items.forEach(([k, x, z, s]) => {
    if(k === 'agave') for(let i = 0; i < 34; i++){ const an = i * 2.39996, t = i / 34, tl = .12 + t * 1.2, L = s * (.72 + .3 * R()), g = new T.CylinderGeometry(.004, .075 * s, L * .8, 5, 3), p = g.attributes.position; g.translate(0, L * .4 + .12 * L, 0); for(let v = 0; v < p.count; v++){ const y = p.getY(v) / L, w = Math.sin(Math.min(1, y * 1.05) * Math.PI * .72 + .55); p.setX(v, p.getX(v) * (.75 + w * .5)); p.setZ(v, p.getZ(v) * .3 - y * y * .1 * s); } g.rotateX(tl); g.rotateY(an); g.computeVertexNormals(); put('mleaf', g, x, .02, z); }
    else if(k === 'barrel'){ const n = 20, g = new T.SphereGeometry(s, n * 4, 14), p = g.attributes.position; for(let i = 0; i < p.count; i++){ const a = Math.atan2(p.getZ(i), p.getX(i)), q = 1 + .06 * Math.cos(a * n); p.setXYZ(i, p.getX(i) * q, p.getY(i) * .95, p.getZ(i) * q); } g.computeVertexNormals(); put('mcact', g, x, s * .82, z);
      put('mcact', hvLeaves(T, 260, s * .13, R, () => { const th = Math.round(R() * n) / n * 6.2832, u = R() * 1.7 - .7, q = Math.sqrt(Math.max(0, 1 - u * u)); return [Math.cos(th) * q * s * 1.07, u * s * .97, Math.sin(th) * q * s * 1.07, Math.cos(th) * q, u, Math.sin(th) * q]; }), x, s * .82, z); }
    else if(k === 'column') [[0, 0, 1, .15], [.34, .08, .66, .125], [-.3, .16, .5, .12], [.1, -.3, .8, .135], [-.16, -.24, .34, .11]].forEach(([dx, dz, h, r]) => ribbed('mleaf', r, h * s, 9, x + dx, z + dz));
    else if(k === 'rock'){ const g = new T.SphereGeometry(s, 40, 26), p = g.attributes.position, o1 = x * 1.7 + 2, o2 = z * 1.3; for(let i = 0; i < p.count; i++){ const a = p.getX(i) / s, b = p.getY(i) / s, c = p.getZ(i) / s; let q = 1; for(const [m, f] of [[.2, 1.6], [.09, 3.7], [.04, 8.1], [.018, 17]]) q += m * Math.sin(a * f + o1 * f) * Math.cos(b * f * 1.2 + o2) * Math.sin(c * f + o1 + f); const fl = Math.min(1, .62 / Math.max(.001, Math.abs(a * .7 + b * .55 + c * .45))); q *= .55 + .45 * fl; p.setXYZ(i, a * s * q * 1.35, b * s * q * .85, c * s * q); } g.computeVertexNormals(); put('mrock', g, x, s * .42, z); }
    else if(k === 'tree'){   // palo verde: forked trunk, thin limbs, airy crown of several clumps
      const base = V(x, 0, z), tips = []; for(let i = 0; i < 4; i++){ const a = i * 1.7 + .4, m = V(x + Math.cos(a) * s * .13, s * .3, z + Math.sin(a) * s * .13), e = V(x + Math.cos(a) * s * .3, s * (.6 + .08 * i), z + Math.sin(a) * s * .28); B.bar('mfol', base, m, .055, 7); B.bar('mfol', m, e, .035, 6); tips.push(e); for(let j = 0; j < 3; j++){ const b = a + (j - 1) * .9, f = V(e.x + Math.cos(b) * s * .17, e.y + s * (.1 + .08 * R()), e.z + Math.sin(b) * s * .17); B.bar('mfol', e, f, .016, 5); tips.push(f); } }
      tips.forEach(q => crown('mfol', 330, .062, q.x, q.y + .1, q.z, s * .19, s * .13)); }
    else if(k === 'dry') crown('mfol', 420, .05, x, s * .55, z, s, s * .6);
    else { crown('mleaf', 460, .06, x, s * .5, z, s * .85, s * .55); crown('mfol', 160, .05, x, s * .6, z, s * .8, s * .55); }
  });
}
function hvM(T, B, hd){
  const { st, w, d } = hd, up = st > 1, FH = up ? 3.05 : 3.3, FL = .3, fz = d / 2, x0 = -w / 2, gw = Math.min(w * .35, 65.03 / d), xg = w / 2 - gw, M = w - gw, a = x0 + M * .4, b = x0 + M * .62, ez = fz - 1.4, tz = fz + .3, gz = fz - 1.6;
  const win = (x, y, ww, h, cols, rows, o) => Object.assign({ x, y, w: ww, h, flat: 1, mod: 'win', cols, rows }, o || {}), lw = a - x0, ew = b - a, tw = xg - b, H1 = up ? FH : FH + .1, HE = up ? 2 * FH + .2 : 4, HT = up ? 6.9 : 5.3, GH = 2.95,   // tallest coping 7.2 m = 23.7 ft, under the 24 ft cap quoted for Carefree
    bd = 3.5, uz = fz - bd;
  // left wing: wide picture window under a bronze eyebrow, two slot windows
  const pw = Math.min(3, lw * .52), px = -lw / 2 + lw * .1 + pw / 2; hvBlock(T, B, x0, a, -fz, fz, 0, H1, { f: [win(px, .75, pw, 1.95, 2, 1), win(lw / 2 - 1.45, .75, .52, 1.75, 1, 1), win(lw / 2 - .55, .75, .52, 2.2, 1, 2)], l: [win(-d * .2, .9, 1.6, 1.7, 2, 1), win(d * .25, .5, .7, 2.3, 1, 2)], b: [win(0, .14, lw * .7, 2.6, 3, 1)] }, 'mst');
  B.box('mbronze', pw + 1.1, .26, .75, x0 + lw / 2 + px, 2.76, fz + .3);
  // entry volume: recessed glass and walnut pivot door, tall slot window above
  hvBlock(T, B, a, b, -fz, ez, 0, HE, { f: [{ x: 0, y: FL, w: Math.min(2.7, ew - .15), h: 2.6, flat: 1, mod: 'door' }].concat(up ? [win(ew * .12, FH + .6, .95, 2.2, 1, 2)] : []), b: [win(0, .14, ew * .75, 2.6, 2, 1)].concat(up ? [win(0, FH + .9, ew * .55, 1.6, 2, 1)] : []) }, 'mst'); hvParapet(B, a, b, -fz, ez, HE, 'mst');
  // limestone tower with the two-storey window and three small square lights
  const ww = Math.min(3.3, tw * .62), wh = up ? 5.2 : 3.9, sq = up ? HT - .92 : 0, sx = Math.min(1.35, tw * .28);
  hvBlock(T, B, b, xg, -fz, tz, 0, HT, { f: [win(0, .5, ww, wh, 3, up ? 4 : 3, up ? { band: 2.4 } : {})].concat(up ? [win(-sx, sq, .42, .62, 1, 1), win(0, sq, .9, .62, 1, 1), win(sx, sq, .42, .62, 1, 1)] : []), b: [win(0, .14, tw * .75, 2.6, 3, 1)].concat(up ? [win(0, FH + .9, tw * .5, 1.6, 2, 1)] : []) }, 'mstone'); hvParapet(B, b, xg, -fz, tz, HT, 'mstone', .3);
  // garage wing, lower and set back
  const dw = Math.min(2.45, (gw - .75) / 2), dx = dw / 2 + .16; hvBlock(T, B, xg, w / 2, -fz, gz, 0, GH, { f: [-1, 1].map(s => ({ x: s * dx, y: .04, w: dw, h: 2.35, flat: 1, mod: 'garage' })), r: [win(0, 1.5, 1.8, .6, 2, 1)], b: [win(0, 1.4, 1.6, .7, 2, 1)] }, 'mst'); hvParapet(B, xg, w / 2, -fz, gz, GH, 'mst');
  const gx = (xg + w / 2) / 2; B.box('mbronze', gw - .1, .26, .6, gx, 2.5, gz + .3); hvSconce(B, w / 2 - .14, 1.65, gz);
  if(up){
    // terrace over the left wing: glazed bedroom wall, deep flat roof on a timber soffit, bar rail
    hvBlock(T, B, x0 + .25, a, -fz, uz, FH, 2 * FH - .1, { f: [win(.1, .1, lw * .66, 2.35, 3, 1)], l: [win(0, .9, 1.5, 1.6, 2, 1)], b: [win(0, .9, lw * .5, 1.6, 2, 1)] }, 'mst'); B.box('mwood', lw * .13, 2.75, .05, x0 + .25 + lw * .07, FH + .06, uz + .02);
    B.box('mpave', lw - .3, .05, bd - .2, (x0 + a) / 2, FH, fz - bd / 2); [[lw, .22, (x0 + a) / 2, fz - .11], [.22, bd, x0 + .11, fz - bd / 2]].forEach(([bw, bz, X, Z]) => { B.box('mst', bw, .18, bz, X, FH, Z); B.box('mbronze', bw + .05, .035, bz + .05, X, FH + .18, Z); });
    hvBarRail(B, lw - .2, x0 + .1, FH + .2, fz - .11, 0); hvBarRail(B, bd - .1, x0 + .11, FH + .2, fz - .11, Math.PI / 2);
    const cz = fz - .55, cy = 2 * FH - .1; B.box('mst', lw + .1, .5, cz + fz, (x0 + a) / 2, cy, (cz - fz) / 2); B.box('mbronze', lw + .16, .04, cz + fz + .06, (x0 + a) / 2, cy + .5, (cz - fz) / 2); B.box('mwood', lw - .1, .03, cz - uz - .08, (x0 + a) / 2, cy - .03, (cz + uz) / 2); for(let i = 0; i < 6; i++) B.cyl('lamp', .06, .06, .02, 10, x0 + lw * (i % 3 + .5) / 3, cy - .045, uz + (cz - uz) * (i < 3 ? .3 : .72)); B.box('mbronze', .12, cy - FH - .2, .12, x0 + .22, FH + .2, cz - .16);
    B.cyl('mroof', .26, .2, .55, 14, x0 + .85, FH + .05, fz - .75); B.push(x0 + .85, FH + .55, fz - .75, 0); hvDesert(T, B, [['shrub', 0, 0, .55]]); B.pop(); B.box('mroof', 1.9, .34, .75, x0 + lw * .55, FH + .1, fz - 1.5); B.box('mroof', 1.9, .4, .18, x0 + lw * .55, FH + .4, fz - 1.8);
    // upper right volume over the garage
    const ur = xg + gw * .66; hvBlock(T, B, xg, ur, -fz, fz - 3.4, GH, 2 * FH + .3, { f: [win(0, 1, gw * .4, 2, 2, 1)], r: [win(0, 1.1, 1.8, 1.5, 2, 1)], b: [win(0, 1.1, gw * .36, 1.5, 2, 1)] }, 'mst'); hvParapet(B, xg, ur, -fz, fz - 3.4, 2 * FH + .3, 'mst', .3);
  } else hvParapet(B, x0, a, -fz, fz, H1, 'mst');
  // entry canopy wrapping onto the tower, stone landing and two broad steps
  hvCanopy(B, a - .25, b + (tw - ww) / 2 - .12, ez - .02, fz + 1.35, 2.93, .32, 3); B.box('mpave', ew, FL, 1.4, (a + b) / 2, 0, ez + .7); [[.6, FL], [1.05, FL / 2]].forEach(([k, h]) => B.box('mpave', ew + .5 * k, h, k, (a + b) / 2, 0, fz + k / 2));
  // motor court, planting beds and desert planting framing it
  B.box('mpave', w / 2 - a + .2, .05, 6.2, (a - .2 + w / 2) / 2, 0, fz + 3.1); B.box('mpave', gw, .05, 6.2 + fz - gz, gx, .005, (gz + fz + 6.2) / 2);
  B.box('mgrav', a - x0 + .8, .06, 6.2, (x0 - .8 + a - .2) / 2, 0, fz + 3.1); B.box('mgrav', xg - b, .07, .75, (b + xg) / 2, 0, tz + .37);
  const L = lw - .9; hvDesert(T, B, [['tree', x0 - .7, fz + 3.4, 4.8], ['agave', x0 + L * .22, fz + 2.5, .95], ['agave', x0 + L * .05, fz + 1.1, .7], ['agave', x0 + L * .1, fz + 5.3, .75], ['rock', x0 + L * .42, fz + 4.1, .52], ['rock', x0 + L * .15, fz + 3.5, .24], ['rock', x0 + L * .93, fz + 1.5, .3], ['rock', b + tw * .87, tz + .42, .22], ['rock', x0 + L * .78, fz + 5.2, .24], ['barrel', x0 + L * .74, fz + 4.3, .33], ['barrel', x0 + L * .95, fz + 3.6, .22], ['barrel', x0 + L * .84, fz + 1.6, .25], ['barrel', x0 + L * 1.02, fz + 2.5, .17], ['column', x0 + L * 1.0, fz + .75, 2.2], ['dry', x0 + L * .5, fz + 2.3, .65], ['dry', x0 + L * .3, fz + 1.2, .5], ['shrub', x0 + L * .66, fz + 1, .45], ['shrub', x0 + L * .78, fz + 2.7, .4], ['dry', x0 + L * .98, fz + 4.6, .3], ['shrub', x0 + L * .62, fz + 5.5, .36], ['agave', b + tw * .5, tz + .42, .4], ['shrub', b + tw * .28, tz + .42, .3], ['shrub', b + tw * .68, tz + .42, .28], ['dry', b + tw * .12, tz + .45, .26]]);
  // rear: flat covered patio on slim posts, plunge pool
  const rw = M * .8, rx = x0 + M / 2, z0 = -fz, ld = 3.2; hvCanopy(B, rx - rw / 2, rx + rw / 2, z0 - ld, z0 + .02, 3, .28, 5); for(let i = 0; i < 4; i++) B.box('mbronze', .16, 3, .16, rx - rw / 2 + .2 + (rw - .4) * i / 3, 0, z0 - ld + .2);
  B.box('mpave', rw + 1.5, .05, ld + 5.2, rx, 0, z0 - (ld + 5.2) / 2); if(!hd.noPool){ const pz = z0 - ld - 2.75, pl = Math.min(8, rw * .8); B.box('mstone', pl + .5, .1, 3.5, rx, .05, pz); B.box('pool', pl, .02, 3, rx, .156, pz); [-1, 1].forEach(s => B.box('mpave', pl + .5, .06, .25, rx, .15, pz + s * 1.62)); }
  return Math.max(HT, 6.4) + .5;
}

// contact-shadow decal (blurred dark rect, drawn once, shared), placed on the pad
function hvDecal(T, w, d){
  let t = HV2.tex.get(HV2); if(!t){ const c = hvCv(128, 128), x = c.getContext('2d'); x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 16; x.shadowOffsetX = 1000; x.fillStyle = '#000'; x.fillRect(24 - 1000, 24, 80, 80); t = new T.CanvasTexture(c); HV2.tex.set(HV2, t); }
  const m = new T.Mesh(new T.PlaneGeometry(w + 4, d + 4), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: .55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  m.rotation.x = -Math.PI / 2; m.position.y = .03; m.renderOrder = 1; Object.defineProperty(m, 'castShadow', { get: () => false, set(){} }); Object.defineProperty(m, 'receiveShadow', { get: () => false, set(){} }); return m;
}
function buildHouseV2(T, style, hd){
  const B = hvBuilder(T, houseMaterials(T)), top = (style === 'M' ? hvM : style === 'C' ? hvC : style === 'B' ? hvB : hvA)(T, B, hd); if(style !== 'M') hvRear(T, B, hd, style); const g = B.finish();
  g.add(hvDecal(T, hd.w, hd.d)); g.userData.top = top; return g;
}

// ---- studio look: ACES tone mapping, sky dome + generated environment map (house materials only), distance fog ----
function applyStudioLook(T, renderer, scene){
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.4; renderer.shadowMap.type = T.PCFSoftShadowMap; HV2.mats = null; HV2.env = null;
  try{ // generated sky/ground gradient with a warm sun spot, prefiltered once per renderer; assigned per house material (not scene.environment, so the ground and landscape keep their own lighting)
    const es = new T.Scene(), sg = new T.SphereGeometry(10, 32, 16), p = sg.attributes.position, col = [], c = new T.Color(), sunD = new T.Vector3(.5, .7, .45).normalize(), v = new T.Vector3();
    for(let i = 0; i < p.count; i++){ v.fromBufferAttribute(p, i).normalize(); const y = v.y; if(y > 0) c.set('#e8eef4').lerp(new T.Color('#5f93d3'), Math.pow(y, .55)); else c.set('#e8eef4').lerp(new T.Color('#a8977c'), Math.min(1, -y * 2.2)); const s = Math.pow(Math.max(0, v.dot(sunD)), 24) * 6; c.r += s; c.g += s * .85; c.b += s * .6; col.push(c.r, c.g, c.b); }
    sg.setAttribute('color', new T.Float32BufferAttribute(col, 3)); es.add(new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    const pm = new T.PMREMGenerator(renderer); HV2.env = pm.fromScene(es, .03).texture; pm.dispose(); sg.dispose();
  }catch(e){ console.warn('env map', e); }
  // sky dome: tints follow scene.background (the sun slider recolours it), so dusk stays consistent
  const dg = new T.SphereGeometry(4000, 24, 12), dp = dg.attributes.position, dc = []; for(let i = 0; i < dp.count; i++){ const y = dp.getY(i) / 4000, k = y > 0 ? 1 - y * .16 : 1 + y * .08; dc.push(k * (y > 0 ? 1 - y * .08 : 1), k, k * (y > 0 ? 1 + y * .02 : 1) * (y > 0 ? 1 : .98)); }
  dg.setAttribute('color', new T.Float32BufferAttribute(dc, 3)); const dm = new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false }), dome = new T.Mesh(dg, dm);
  dome.renderOrder = -1000; dome.frustumCulled = false; scene.fog = new T.Fog(scene.background && scene.background.isColor ? scene.background.clone() : new T.Color('#eef2f6'), 1e9, 2e9);
  dome.onBeforeRender = (r, s, cam) => { dome.position.copy(cam.position); if(s.background && s.background.isColor){ dm.color.copy(s.background); s.fog.color.copy(s.background); } };
  scene.add(dome); scene.userData.studio = { dome };
}
function tuneStudioLights(sun, hemi, sr){   // shadow quality for the house region; hemisphere gets a cool sky / warm bounce split
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches; sun.shadow.mapSize.set(coarse ? 2048 : 4096, coarse ? 2048 : 4096); sun.shadow.normalBias = .04; sun.shadow.bias = -.0003; sun.shadow.radius = 3;
  hemi.color.set('#e4ecff'); hemi.groundColor.set('#c9b594');
  const sc = hemi.parent; if(sc && sc.fog){ sc.fog.near = sr * 1.2; sc.fog.far = sr * 9; }
}

// ---- photo render for Style M: when the camera rests, average many frames with the sun moved across its disc, a shadow-casting sky light from a new direction each frame and sub-pixel camera shifts.
// Result: soft sun shadows, true contact shading from the sky and clean edges, with core three.js only. lights = { sun, hemi, sky, center, dist }.
function hvPhoto(T, renderer, scene, cam, L){
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', tri = new T.PlaneGeometry(2, 2), oc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), mk = (fs, u, o) => new T.ShaderMaterial(Object.assign({ vertexShader: vs, fragmentShader: 'varying vec2 vUv;' + fs, uniforms: u, depthTest: false, depthWrite: false }, o || {}));
  const addM = mk('uniform sampler2D a, s; void main(){ vec3 c = texture2D(s, vUv).rgb; c = (c.r >= 0. && c.r < 1e4) ? min(c, vec3(6.)) : vec3(0.); gl_FragColor = vec4(texture2D(a, vUv).rgb + c, 1.); }', { a: { value: null }, s: { value: null } }, { toneMapped: false });
  const outM = mk('uniform sampler2D a; uniform float n; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } void main(){ gl_FragColor = vec4(texture2D(a, vUv).rgb / n, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\ngl_FragColor.rgb += (h(gl_FragCoord.xy) - .5) / 255.; }', { a: { value: null }, n: { value: 1 } });
  const q = new T.Mesh(tri, addM), qs = new T.Scene(); q.frustumCulled = false; qs.add(q); let rt = null, i = 0, W = 0, H = 0; const v = new T.Vector3(), t1 = new T.Vector3(), t2 = new T.Vector3();
  const pass = (m, target) => { q.material = m; renderer.setRenderTarget(target); renderer.render(qs, oc); };
  const free = () => { if(rt) rt.forEach(r => r.dispose()); rt = null; };
  const size = (w, h) => { if(rt && w === W && h === H) return; free(); W = w; H = h; const o = { type: T.HalfFloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: false }; rt = [new T.WebGLRenderTarget(w, h, Object.assign({}, o, { depthBuffer: true })), new T.WebGLRenderTarget(w, h, o), new T.WebGLRenderTarget(w, h, o)]; };
  return {
    get n(){ return i; }, free,
    begin(w, h){ size(w, h); i = 0; const c = renderer.getClearColor(new T.Color()), al = renderer.getClearAlpha(); renderer.setClearColor(0, 1); [1, 2].forEach(k => { renderer.setRenderTarget(rt[k]); renderer.clear(); }); renderer.setClearColor(c, al); renderer.setRenderTarget(null); },
    step(){   // one more frame into the average
      const { sun, hemi, sky } = L, p0 = sun.position.clone(), hi = hemi.intensity, D = sun.position.distanceTo(sun.target.position), f = k => (.5 + (i + 1) * k) % 1, a1 = f(.7548776662) * 6.2832, r1 = Math.sqrt(f(.5698402910)) * .011;
      v.copy(sun.position).sub(sun.target.position).normalize(); t1.set(-v.z, 0, v.x).normalize(); t2.crossVectors(v, t1); sun.position.addScaledVector(t1, Math.cos(a1) * r1 * D).addScaledVector(t2, Math.sin(a1) * r1 * D);
      const cy = .06 + .94 * f(.8191725134), th = f(.6710436067) * 6.2832, sr = Math.sqrt(1 - cy * cy); sky.position.copy(sky.target.position).add(v.set(Math.cos(th) * sr, cy, Math.sin(th) * sr).multiplyScalar(L.dist)); sky.shadow.needsUpdate = true;
      const day = hi / L.hemi0; sky.intensity = L.sky0 * day; hemi.intensity = hi * .42; cam.setViewOffset(W, H, f(.4142135624) - .5, f(.7320508076) - .5, W, H);
      renderer.setRenderTarget(rt[0]); renderer.render(scene, cam); cam.clearViewOffset(); sun.position.copy(p0); hemi.intensity = hi; sky.intensity = 0;
      addM.uniforms.a.value = rt[1].texture; addM.uniforms.s.value = rt[0].texture; pass(addM, rt[2]); [rt[1], rt[2]] = [rt[2], rt[1]]; i++; renderer.setRenderTarget(null);
    },
    show(){ outM.uniforms.a.value = rt[1].texture; outM.uniforms.n.value = i; pass(outM, null); },
    dispose(){ free(); tri.dispose(); addM.dispose(); outM.dispose(); } };
}
// golden-hour set for Style M: warm low sun from the front left of the house, cool sky fill, blue-to-peach sky, desert floor to a hazy mountain line (shown only for near-level views, so the lot slab stays visible from above)
function hvGoldenSet(T, scene, o){   // o = { center, front, right, ground, span }
  const g = new T.Group(), st = scene.userData.studio, dome = st && st.dome; if(dome){ const p = dome.geometry.attributes.position, c = new T.Color(), ca = [], hor = new T.Color('#ffe6c4'), low = new T.Color('#d3e4f2'), zen = new T.Color('#4a8fe0'); for(let i = 0; i < p.count; i++){ const y = Math.max(0, p.getY(i) / 4000); c.copy(hor).lerp(low, Math.min(1, y / .16)); if(y > .1) c.lerp(zen, Math.min(1, (y - .1) / .5)); ca.push(c.r, c.g, c.b); } dome.geometry.setAttribute('color', new T.Float32BufferAttribute(ca, 3)); dome.material.toneMapped = true; dome.material.needsUpdate = true; }
  const t = hvTextures(T), gt = t.grav.clone(); gt.needsUpdate = true; gt.repeat.set(1000, 1000); const fl = new T.Mesh(new T.CircleGeometry(2000, 72), new T.MeshStandardMaterial({ color: '#ded2c0', map: gt, roughness: 1 })); fl.geometry.attributes.uv.needsUpdate = true; fl.rotation.x = -Math.PI / 2; fl.position.set(o.center.x, o.ground, o.center.z); fl.receiveShadow = true; g.add(fl);
  const ps = [], cs = [], c1 = new T.Color('#9d97a6'), c2 = new T.Color('#ece2d6'); for(let k = 0; k < 2; k++){ const Rr = 1700 - k * 250, hh = k ? 60 : 130, f = a => hh * (.45 + .3 * Math.sin(a * 5 + k * 2) + .2 * Math.sin(a * 13 + 1 + k) + .1 * Math.sin(a * 37 + k)); for(let i = 0; i < 240; i++){ const a = i / 240 * 6.28318, b = (i + 1) / 240 * 6.28318, P = (q, y) => [o.center.x + Math.cos(q) * Rr, o.ground + y, o.center.z + Math.sin(q) * Rr], A = P(a, 0), B2 = P(b, 0), C = P(b, Math.max(4, f(b))), D = P(a, Math.max(4, f(a))); [[A, 0], [B2, 0], [C, 1], [A, 0], [C, 1], [D, 1]].forEach(([q, w]) => { ps.push(...q); const m = (w ? c1 : c2).clone().lerp(c2, k * .25); cs.push(m.r, m.g, m.b); }); } }
  const mg = new T.BufferGeometry(); mg.setAttribute('position', new T.Float32BufferAttribute(ps, 3)); mg.setAttribute('color', new T.Float32BufferAttribute(cs, 3)); g.add(new T.Mesh(mg, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false })));
  // low desert scrub scattered over the floor
  const R = hvRng(77), sg = hvLeaves(T, 260, .09, R, () => { const th = R() * 6.2832, u = R() * 2 - 1, q = Math.sqrt(1 - u * u), k = Math.cbrt(R()); return [Math.cos(th) * q * k * .8, .45 + u * k * .45, Math.sin(th) * q * k * .8, Math.cos(th) * q, u, Math.sin(th) * q]; }), n = 900, im = new T.InstancedMesh(sg, new T.MeshStandardMaterial({ color: '#7f8650', roughness: .9, side: T.DoubleSide }), n), d = new T.Object3D(), r0 = o.span * .75 + 6; for(let i = 0; i < n; i++){ const a = R() * 6.2832, q = r0 + Math.pow(R(), 1.7) * 330; d.position.set(o.center.x + Math.cos(a) * q, o.ground, o.center.z + Math.sin(a) * q); d.rotation.y = R() * 6; d.scale.setScalar(.7 + R() * 1.5); d.updateMatrix(); im.setMatrixAt(i, d.matrix); } im.frustumCulled = false; g.add(im);
  scene.add(g); return g;
}
