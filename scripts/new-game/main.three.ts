// {{NAME}}: three.js starter. Steer with the mouse or a finger across the floor, collect the orbs.
import * as THREE from 'three';

const ACCENT = '{{ACCENT}}';
const scoreEl = document.getElementById('score')!;
const host = document.getElementById('game')!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
host.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('{{BG}}');
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
camera.position.set(0, 18, 14);
camera.lookAt(0, 0, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(5, 10, 4);
scene.add(sun);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x2a2f3a }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

const player = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: ACCENT }));
player.position.y = 0.5;
const orb = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0x664400 }));
scene.add(player, orb);

const target = new THREE.Vector3();
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
host.addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(floor)[0];
  if (hit) target.set(hit.point.x, 0.5, hit.point.z);
});

let score = 0;
const moveOrb = () => orb.position.set((Math.random() - 0.5) * 24, 0.6, (Math.random() - 0.5) * 24);
moveOrb();

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.1, clock.getDelta());
  player.position.lerp(target.setY(0.5), Math.min(1, dt * 6));
  player.rotation.y += dt;
  orb.position.y = 0.6 + Math.sin(clock.elapsedTime * 4) * 0.15;
  if (player.position.distanceTo(orb.position) < 1) {
    score++; scoreEl.textContent = String(score); moveOrb();
  }
  renderer.render(scene, camera);
});
