import { BatchedMesh, Color, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type BufferGeometry, type Object3D } from 'three';

type Look = MeshStandardMaterial | MeshBasicMaterial;
interface Part { mesh: Mesh; batch: BatchedMesh; id: number; shown: boolean }

/** What two parts must share to be drawn together. Color is not among them: each part brings its own. */
function kind(m: Mesh): string | null {
  const l = m.material;
  if (Array.isArray(l) || l.transparent || !(l instanceof MeshStandardMaterial || l instanceof MeshBasicMaterial) || l.map) return null;
  const shine = l instanceof MeshStandardMaterial ? [l.roughness, l.metalness, l.emissive.getHex(), l.emissiveIntensity, l.flatShading] : ['flat', l.toneMapped];
  return [...shine, l.side, m.castShadow, m.receiveShadow].join();
}
const sameShape = (g: BufferGeometry) => ('parameters' in g ? g.type + JSON.stringify(g.parameters) : g.uuid);

/**
 * Draws hundreds of small solid parts in a handful of goes, which is where most of the time in a film would
 * be spent. The parts stay where they are and are moved as before. Call the result before drawing each frame.
 */
export function fuse(scene: Object3D): () => void {
  const kinds = new Map<string, Mesh[]>();
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || 'isInstancedMesh' in o || o.geometry.morphAttributes.position) return;
    const k = kind(o);
    if (k) kinds.set(k, [...kinds.get(k) ?? [], o]);
  });
  const parts: Part[] = [];
  for (const meshes of kinds.values()) {
    if (meshes.length < 3) continue;
    const shapes = new Map(meshes.map((m) => [sameShape(m.geometry), m.geometry as BufferGeometry]));
    const all = [...shapes.values()];
    // One list of corners for all of them, so either every shape has an index or none.
    if (all.some((g) => !g.index)) all.forEach((g, i) => { if (g.index) { const flat = g.toNonIndexed(); all[i] = flat; } });
    const look = (meshes[0]!.material as Look).clone();
    look.color.set('#ffffff');
    const batch = new BatchedMesh(meshes.length, all.reduce((n, g) => n + g.attributes.position!.count, 0), all.reduce((n, g) => n + (g.index?.count ?? 0), 0) || undefined, look);
    batch.frustumCulled = batch.perObjectFrustumCulled = batch.sortObjects = false;
    batch.castShadow = meshes[0]!.castShadow;
    batch.receiveShadow = meshes[0]!.receiveShadow;
    const ids = new Map([...shapes.keys()].map((k, i) => [k, batch.addGeometry(all[i]!)]));
    for (const mesh of meshes) {
      const id = batch.addInstance(ids.get(sameShape(mesh.geometry))!);
      batch.setColorAt(id, (mesh.material as Look).color as Color);
      mesh.layers.mask = 0; // Still moves with its owner, but is not drawn by itself.
      parts.push({ mesh, batch, id, shown: true });
    }
    scene.add(batch);
  }
  scene.matrixWorldAutoUpdate = false;
  const last = new Map(parts.map((p) => [p, new Matrix4()]));
  return () => {
    scene.updateMatrixWorld();
    for (const p of parts) {
      let o: Object3D | null = p.mesh;
      while (o && o !== scene && o.visible) o = o.parent;
      const shown = o === scene;
      if (shown !== p.shown) p.batch.setVisibleAt(p.id, p.shown = shown);
      const before = last.get(p)!;
      if (shown && !before.equals(p.mesh.matrixWorld)) p.batch.setMatrixAt(p.id, before.copy(p.mesh.matrixWorld));
    }
  };
}
