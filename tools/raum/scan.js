// Echte, gescannte Vorlagen (CC0, Poly Haven – geladen mit holen.py): Oberflächen und Modelle für die Räume. Nur zum Rechnen der Bilder, nie im Spiel.
import * as THREE from "/site/vendor/three/three.min.js";
const bilder = new Map(), modelle = new Map();
const bild = url => { if (!bilder.has(url)) bilder.set(url, (async () => { const b = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }), c = document.createElement("canvas"); c.width = b.width; c.height = b.height; c.getContext("2d").drawImage(b, 0, 0); return c; })()); return bilder.get(url); };
const tex = (image, x = 1, y = x) => ({ image, repeat: { x, y }, offset: { x: 0, y: 0 } });
export const scanBild = (id, art = "farbe") => bild(`/__ph/t/${id}/${art}.jpg`);
// Oberfläche: x, y = Wiederholungen; o.color tönt, o.u = Zusätze für den Tracer (grime, wet, nk, rk …)
export async function scan(id, x = 1, y = x, o = {}) {
  const { u = {}, color = 0xffffff, ...rest } = o, [f, n, a] = await Promise.all(["farbe", "normal", "arm"].map(k => scanBild(id, k))), m = new THREE.MeshPhysicalMaterial({ color, roughness: 1, ...rest });
  m.map = tex(f, x, y); m.userData = { nmap: tex(n), arm: tex(a), ...u }; return m;
}
export const maske = (canvas, x = 1, y = x) => tex(canvas, x, y);
// Modell: liefert eine frische Gruppe. o.s Maßstab (Einheiten je Meter), o.only/o.skip Teile nach Namen, o.mat(name, material) zum Ändern, o.wall: Rückseite auf z = 0, o.mid: um den Mittelpunkt
export async function modell(id, o = {}) {
  if (!modelle.has(id)) modelle.set(id, (async () => {
    const base = `/__ph/m/${id}/`, G = await (await fetch(base + "modell.gltf")).json(), buf = await Promise.all(G.buffers.map(b => fetch(base + b.uri).then(r => r.arrayBuffer())));
    const acc = i => { const a = G.accessors[i], v = G.bufferViews[a.bufferView], T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], off = (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride || n * T.BYTES_PER_ELEMENT;
      if (st === n * T.BYTES_PER_ELEMENT) return new T(buf[v.buffer].slice(off, off + a.count * st)); const out = new T(a.count * n); for (let k = 0; k < a.count; k++) out.set(new T(buf[v.buffer].slice(off + k * st, off + k * st + n * T.BYTES_PER_ELEMENT)), k * n); return out; };
    const img = async t => t ? tex(await bild(base + G.images[G.textures[t.index].source].uri)) : null;
    const mats = await Promise.all(G.materials.map(async m => { const p = m.pbrMetallicRoughness || {}, c = p.baseColorFactor || [1, 1, 1, 1], tr = m.extensions?.KHR_materials_transmission, r = new THREE.MeshPhysicalMaterial({ roughness: p.roughnessFactor ?? 1, metalness: p.metallicFactor ?? 1 });
      r.name = m.name; r.color.setRGB(c[0], c[1], c[2]); r.map = await img(p.baseColorTexture); const n = await img(m.normalTexture), a = await img(p.metallicRoughnessTexture); r.userData = { ...(n ? { nmap: n, nk: m.normalTexture.scale ?? 1 } : {}), ...(a ? { arm: a } : {}), ...(tr ? { glass: 1 } : {}) };
      if (m.alphaMode && m.alphaMode !== "OPAQUE" && !tr) { r.transparent = true; r.opacity = c[3]; } return r; }));
    const meshes = G.meshes.map(m => m.primitives.map(p => { const g = new THREE.BufferGeometry(), uv = p.attributes.TEXCOORD_0 !== undefined ? acc(p.attributes.TEXCOORD_0) : null; g.setAttribute("position", new THREE.BufferAttribute(acc(p.attributes.POSITION), 3)); g.setAttribute("normal", new THREE.BufferAttribute(acc(p.attributes.NORMAL), 3));
      if (uv) { for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i]; g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); } if (p.indices !== undefined) g.setIndex(new THREE.BufferAttribute(acc(p.indices), 1)); return { g, m: mats[p.material] }; }));
    return { G, meshes };
  })());
  const { G, meshes } = await modelle.get(id), out = new THREE.Group(), inner = new THREE.Group(), kids = new Set(G.nodes.flatMap(n => n.children || [])); inner.scale.setScalar(o.s || 1); out.add(inner);
  const eigen = new Map(), mat = m => { if (!o.mat) return m; if (!eigen.has(m)) { const c = m.clone(); c.map = m.map; c.userData = { ...m.userData }; eigen.set(m, o.mat(m.name, c) || c); } return eigen.get(m); };
  const bau = (i, parent) => { const n = G.nodes[i], g = new THREE.Group(); if (n.translation) g.position.set(...n.translation); if (n.rotation) g.quaternion.set(...n.rotation); if (n.scale) g.scale.set(...n.scale); parent.add(g);
    if (n.mesh !== undefined && (!o.only || o.only.test(n.name)) && !(o.skip && o.skip.test(n.name))) for (const { g: q, m } of meshes[n.mesh]) g.add(new THREE.Mesh(q, mat(m))); for (const k of n.children || []) bau(k, g); };
  G.nodes.forEach((n, i) => { if (!kids.has(i)) bau(i, inner); }); out.updateMatrixWorld(true);
  if (!o.raw) { const b = new THREE.Box3().setFromObject(inner); inner.position.set(-(b.min.x + b.max.x) / 2, o.wall || o.mid ? -(b.min.y + b.max.y) / 2 : -b.min.y, o.wall ? -b.min.z : -(b.min.z + b.max.z) / 2); out.userData.size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; }
  return out;
}
