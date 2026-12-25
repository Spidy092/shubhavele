import {
  AmbientLight, type BufferGeometry, CylinderGeometry, DirectionalLight, Group, LatheGeometry, Mesh, MeshStandardMaterial,
  PerspectiveCamera, Scene, SphereGeometry, TorusGeometry, Vector2, WebGLRenderer,
} from 'three';

export function buildLantern(host: HTMLElement, kind: 'lantern' | 'bell' | 'diya' = 'lantern') {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return;

  const renderer = new WebGLRenderer({ canvas, context, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, .1, 30);
  camera.position.set(3.4, 2.2, 5.4);
  camera.lookAt(0, .12, 0);
  scene.add(new AmbientLight('#ffe3ac', 2));
  const key = new DirectionalLight('#ffeac6', 3);
  key.position.set(3, 5, 4);
  scene.add(key);

  const lantern = new Group();
  const brass = new MeshStandardMaterial({ color: '#c88936', roughness: .38, metalness: .53 });
  const gold = new MeshStandardMaterial({ color: '#f1b953', roughness: .48 });
  const flame = new MeshStandardMaterial({ color: '#ffeea6', emissive: '#ff7c21', emissiveIntensity: 1.6 });
  const geometries: BufferGeometry[] = [
    new CylinderGeometry(.76, .87, .18, 8), new CylinderGeometry(.36, .79, .3, 8),
    new CylinderGeometry(.038, .042, 1.08, 9), new SphereGeometry(.14, 16, 12),
    new TorusGeometry(.18, .04, 8, 18), new SphereGeometry(.065, 10, 8),
  ];
  function lathe(points: [number, number][]) {
    return geometries.push(new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 40)) - 1;
  }
  function piece(index: number, material: MeshStandardMaterial, x: number, y: number, z: number) {
    const mesh = new Mesh(geometries[index], material);
    mesh.position.set(x, y, z);
    lantern.add(mesh);
    return mesh;
  }
  if (kind === 'bell') {
    const bell = lathe([[.02, .57], [.27, .53], [.34, .4], [.39, .15], [.56, -.2], [.75, -.42], [.77, -.49],
      [.65, -.5], [.61, -.43], [.47, -.22], [.32, .14], [.28, .36], [.18, .45], [.02, .48]]);
    piece(bell, brass, 0, 0, 0);
    piece(4, gold, 0, .74, 0);
    piece(3, gold, 0, -.54, 0);
    const edge = piece(4, gold, 0, -.44, 0);
    edge.scale.set(3.65, 3.65, 1);
    edge.rotation.x = Math.PI / 2;
  } else if (kind === 'diya') {
    const dish = lathe([[.03, -.27], [.37, -.29], [.59, -.21], [.81, -.07], [.86, .02],
      [.82, .05], [.65, -.06], [.35, -.15], [.03, -.15]]);
    piece(dish, brass, 0, 0, 0);
    const tip = piece(3, gold, .69, -.04, 0);
    tip.scale.set(1.9, .53, .66);
    const light = piece(3, flame, .67, .2, 0);
    light.scale.set(.51, 1.9, .48);
    light.rotation.z = -.16;
    const ring = piece(4, gold, 0, -.23, 0);
    ring.rotation.x = Math.PI / 2;
    ring.scale.setScalar(2);
  } else {
    piece(0, brass, 0, -.6, 0);
    piece(1, brass, 0, .64, 0);
    piece(4, gold, 0, .98, 0);
    const light = piece(3, flame, 0, -.16, 0);
    light.scale.y = 2.7;
    for (let index = 0; index < 8; index += 1) {
      const angle = index * Math.PI / 4;
      const x = Math.cos(angle) * .69;
      const z = Math.sin(angle) * .69;
      piece(2, brass, x, 0, z);
      piece(5, gold, x, .35, z);
    }
  }
  scene.add(lantern);
  host.append(canvas);
  let disposed = false;
  function render() {
    if (disposed || !host.clientWidth || !host.clientHeight) return;
    const { clientWidth: width, clientHeight: height } = host;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(render);
  observer.observe(host);
  function dispose(lost = false) {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    for (const geometry of geometries) geometry.dispose();
    for (const material of [brass, gold, flame]) material.dispose();
    renderer.dispose();
    if (!lost) renderer.forceContextLoss();
    canvas.remove();
  }
  canvas.addEventListener('webglcontextlost', () => dispose(true), { once: true });
  render();
  return {
    turn(angle: number) {
      if (kind === 'bell') lantern.rotation.z = Math.sin(angle) * .38;
      else lantern.rotation.y = angle;
      if (!disposed) renderer.render(scene, camera);
    },
    dispose,
  };
}
