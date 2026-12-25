import {
  Color, DynamicDrawUsage, InstancedMesh, MeshBasicMaterial, Object3D,
  OrthographicCamera, Scene, SphereGeometry, WebGLRenderer,
} from 'three';

export function showerPetals(layer: HTMLElement) {
  const width = layer.clientWidth;
  const height = layer.clientHeight;
  if (!width || !height) return;

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) return;

  const renderer = new WebGLRenderer({ canvas, context, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(width, height, false);
  const scene = new Scene();
  const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, .1, 200);
  camera.position.z = 90;
  const geometry = new SphereGeometry(1, 8, 5);
  const material = new MeshBasicMaterial({ transparent: true, depthWrite: false });
  const colors = ['#a93556', '#e4773b', '#ec9cb6', '#da9d28', '#b54e59'];
  const petals = Array.from({ length: 46 }, () => ({
    vx: (Math.random() * 2 - 1) * Math.min(width * .54, 480),
    vy: height * (.85 + Math.random() * .55),
    phase: Math.random() * Math.PI * 2,
    z: (Math.random() - .5) * 46,
    size: 3 + Math.random() * 6,
    spin: (Math.random() * 2 - 1) * 5,
  }));

  const mesh = new InstancedMesh(geometry, material, petals.length);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  petals.forEach((_, index) => mesh.setColorAt(index, new Color(colors[index % colors.length])));
  scene.add(mesh);

  const transform = new Object3D();
  const start = performance.now();
  let frame = 0;
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    mesh.dispose();
    material.dispose();
    geometry.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }
  function draw(now: number) {
    const age = (now - start) / 1000;
    if (age >= 1.65) {
      dispose();
      return;
    }
    material.opacity = Math.min(1, (1.65 - age) / .45);
    petals.forEach((petal, index) => {
      const lift = petal.vy * age - height * age * age * .82;
      transform.position.set(petal.vx * age / (1 + age * .72), -height * .2 + lift, petal.z);
      transform.rotation.set(age * petal.spin + index, age * 3 + petal.phase, age * (petal.spin + 1));
      transform.scale.set(petal.size, petal.size * .56, .36);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  }

  layer.append(canvas);
  canvas.addEventListener('webglcontextlost', dispose, { once: true });
  frame = requestAnimationFrame(draw);
  return dispose;
}
