import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Language } from '../../shared/types';
import { pickText } from '../lib/i18n';

interface JubileeMedallion3DProps {
  lang: Language;
}

// Reusable scratch math objects at module scope (zero per-frame GC)
const _dummyMatrix = new THREE.Matrix4();
const _dummyQuat = new THREE.Quaternion();
const _dummyPos = new THREE.Vector3();
const _dummyScale = new THREE.Vector3(1, 1, 1);
const _upAxis = new THREE.Vector3(0, 0, 1);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function createReverseSealTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(512, 512, 60, 512, 512, 500);
  grad.addColorStop(0, '#6B1D1D');
  grad.addColorStop(0.72, '#5C1616');
  grad.addColorStop(1, '#3A0B0B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  ctx.strokeStyle = '#D4A24C';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(512, 512, 466, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(512, 512, 428, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(512, 512);
  ctx.strokeStyle = 'rgba(212, 162, 76, 0.25)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 24; i++) {
    ctx.rotate((Math.PI * 2) / 24);
    ctx.beginPath();
    ctx.moveTo(0, 180);
    ctx.lineTo(0, 390);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = '#F5E4BE';
  ctx.textAlign = 'center';
  ctx.font = 'bold 124px "Noto Serif Ethiopic", Georgia, serif';
  ctx.fillText('፶ ኛ', 512, 420);

  ctx.fillStyle = '#D4A24C';
  ctx.font = 'bold 54px "Noto Sans Ethiopic", sans-serif';
  ctx.fillText('ወርቃማ ኢዮቤልዩ', 512, 505);

  ctx.fillStyle = '#FAF6EE';
  ctx.font = 'bold 46px "Noto Sans Ethiopic", sans-serif';
  ctx.fillText('ከ1969 - 2019 ዓ.ም', 512, 585);

  ctx.fillStyle = '#E6C98F';
  ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BETE ABREHAM · DESSIE', 512, 665);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(61, 35, 20, 0.45)');
  grad.addColorStop(0.5, 'rgba(61, 35, 20, 0.16)');
  grad.addColorStop(1, 'rgba(61, 35, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

function createEthiopianCrossShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.07, 0);
  s.lineTo(0.07, 0);
  s.lineTo(0.05, 0.14);
  s.lineTo(0.18, 0.14);
  s.lineTo(0.22, 0.09);
  s.lineTo(0.22, 0.25);
  s.lineTo(0.18, 0.2);
  s.lineTo(0.06, 0.2);
  s.lineTo(0.06, 0.34);
  s.lineTo(0.11, 0.38);
  s.lineTo(0, 0.48);
  s.lineTo(-0.11, 0.38);
  s.lineTo(-0.06, 0.34);
  s.lineTo(-0.06, 0.2);
  s.lineTo(-0.18, 0.2);
  s.lineTo(-0.22, 0.25);
  s.lineTo(-0.22, 0.09);
  s.lineTo(-0.18, 0.14);
  s.lineTo(-0.05, 0.14);
  s.closePath();
  return s;
}

export function JubileeMedallion3D({ lang }: JubileeMedallion3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = container.clientWidth || 480;
    const height = container.clientHeight || 460;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F4ECE0');
    scene.fog = new THREE.FogExp2('#F4ECE0', 0.045);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0.35, 0.35, 4.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = false; // Keep page scrolling smooth without getting trapped
    controls.minPolarAngle = Math.PI * 0.28;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 0.1, 0);

    // 3-point Warm/Cool Studio Rig
    const hemi = new THREE.HemisphereLight('#FFF8EC', '#6D4422', 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF3DC', 2.1);
    keyLight.position.set(3.2, 4.5, 4.0);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -2.2;
      keyLight.shadow.camera.right = 2.2;
      keyLight.shadow.camera.top = 2.2;
      keyLight.shadow.camera.bottom = -2.2;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#D4A24C', 1.25);
    rimLight.position.set(-3.5, 2.2, -3.5);
    scene.add(rimLight);

    const burnishedGoldMat = new THREE.MeshPhysicalMaterial({
      color: '#D4A24C',
      metalness: 0.92,
      roughness: 0.18,
      clearcoat: 0.4,
      clearcoatRoughness: 0.2,
    });

    const deepBurgundyMat = new THREE.MeshStandardMaterial({
      color: '#5C1616',
      metalness: 0.2,
      roughness: 0.45,
    });

    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: '#3D2314',
      metalness: 0.08,
      roughness: 0.68,
    });

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const texLoader = new THREE.TextureLoader();
    const crestTexture = texLoader.load('/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg');
    crestTexture.colorSpace = THREE.SRGBColorSpace;
    crestTexture.anisotropy = maxAniso;

    const reverseTexture = createReverseSealTexture();
    reverseTexture.anisotropy = maxAniso;

    const frontFaceMat = new THREE.MeshStandardMaterial({
      map: crestTexture,
      roughness: 0.28,
      metalness: 0.05,
    });

    const reverseFaceMat = new THREE.MeshStandardMaterial({
      map: reverseTexture,
      roughness: 0.25,
      metalness: 0.15,
    });

    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);

    // 1. Stepped Lathe Pedestal Base
    const basePoints = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1.02, 0),
      new THREE.Vector2(1.02, 0.09),
      new THREE.Vector2(0.88, 0.14),
      new THREE.Vector2(0.84, 0.22),
      new THREE.Vector2(0.68, 0.26),
      new THREE.Vector2(0.56, 0.34),
      new THREE.Vector2(0, 0.34),
    ];
    const baseGeo = new THREE.LatheGeometry(basePoints, 48);
    const pedestalBase = new THREE.Mesh(baseGeo, darkWoodMat);
    pedestalBase.position.y = -1.25;
    pedestalBase.castShadow = !isSoftwareGl;
    pedestalBase.receiveShadow = !isSoftwareGl;
    assemblyGroup.add(pedestalBase);

    // 2. Gold Collar Trim
    const collarGeo = new THREE.TorusGeometry(0.68, 0.028, 16, 48);
    const collarMesh = new THREE.Mesh(collarGeo, burnishedGoldMat);
    collarMesh.rotation.x = Math.PI / 2;
    collarMesh.position.y = -0.99;
    assemblyGroup.add(collarMesh);

    // 3. Cradle Yoke Arms
    const yokeGeo = new THREE.TorusGeometry(1.16, 0.045, 16, 64, Math.PI * 0.92);
    const yokeMesh = new THREE.Mesh(yokeGeo, burnishedGoldMat);
    yokeMesh.rotation.z = Math.PI * 1.04;
    yokeMesh.position.y = 0.2;
    yokeMesh.castShadow = !isSoftwareGl;
    assemblyGroup.add(yokeMesh);

    // 4. Medallion Turntable Sub-Group
    const medallionGroup = new THREE.Group();
    medallionGroup.position.y = 0.2;
    assemblyGroup.add(medallionGroup);

    // 5. Burgundy Enamel Core
    const coreGeo = new THREE.CylinderGeometry(1.04, 1.04, 0.13, 64);
    const coreMesh = new THREE.Mesh(coreGeo, deepBurgundyMat);
    coreMesh.rotation.x = Math.PI / 2;
    coreMesh.castShadow = !isSoftwareGl;
    medallionGroup.add(coreMesh);

    // 6. Outer Burnished Gold Rim
    const rimGeo = new THREE.TorusGeometry(1.04, 0.075, 24, 64);
    const rimMesh = new THREE.Mesh(rimGeo, burnishedGoldMat);
    rimMesh.castShadow = !isSoftwareGl;
    medallionGroup.add(rimMesh);

    // 7. Front Crest Plaque
    const frontGeo = new THREE.CircleGeometry(0.98, 64);
    const frontMesh = new THREE.Mesh(frontGeo, frontFaceMat);
    frontMesh.position.z = 0.068;
    medallionGroup.add(frontMesh);

    // 8. Reverse Jubilee Plaque
    const backGeo = new THREE.CircleGeometry(0.98, 64);
    const backMesh = new THREE.Mesh(backGeo, reverseFaceMat);
    backMesh.position.z = -0.068;
    backMesh.rotation.y = Math.PI;
    medallionGroup.add(backMesh);

    // 9. Instanced Radial Filigree Studs
    const studGeo = new THREE.SphereGeometry(0.032, 12, 12);
    const studCount = 24;
    const studInstanced = new THREE.InstancedMesh(studGeo, burnishedGoldMat, studCount);
    for (let i = 0; i < studCount; i++) {
      const angle = (i / studCount) * Math.PI * 2;
      _dummyPos.set(Math.cos(angle) * 1.06, Math.sin(angle) * 1.06, 0);
      _dummyQuat.setFromAxisAngle(_upAxis, angle);
      _dummyScale.set(1, 1, 1.4);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      studInstanced.setMatrixAt(i, _dummyMatrix);
    }
    studInstanced.instanceMatrix.needsUpdate = true;
    studInstanced.computeBoundingSphere();
    medallionGroup.add(studInstanced);

    // 10. Extruded Ethiopian Orthodox Cross Finial
    const crossShape = createEthiopianCrossShape();
    const crossGeo = new THREE.ExtrudeGeometry(crossShape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 3,
    });
    crossGeo.center();
    const crossFinial = new THREE.Mesh(crossGeo, burnishedGoldMat);
    crossFinial.position.y = 1.33;
    crossFinial.castShadow = !isSoftwareGl;
    medallionGroup.add(crossFinial);

    // 11. Floating Golden Dust Motes
    const moteGeo = new THREE.OctahedronGeometry(0.018, 0);
    const moteCount = 28;
    const moteMesh = new THREE.InstancedMesh(moteGeo, burnishedGoldMat, moteCount);
    const moteSeeds = Array.from({ length: moteCount }, (_, i) => ({
      angle: (i / moteCount) * Math.PI * 2,
      radius: 1.4 + (i % 5) * 0.24,
      baseY: -0.9 + (i % 7) * 0.34,
      speed: 0.4 + (i % 4) * 0.15,
    }));
    moteMesh.frustumCulled = false;
    scene.add(moteMesh);

    // 12. Soft Contact Shadow Plane
    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(3.1, 3.1);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.255;
    scene.add(shadowPlane);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, entry.contentRect.width);
        const h = Math.max(300, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;

      // Always rotate smoothly by itself (unless user prefers reduced motion)
      if (!prefersReducedMotion) {
        medallionGroup.rotation.y += delta * 0.48;
      }

      for (let i = 0; i < moteCount; i++) {
        const m = moteSeeds[i];
        const a = m.angle + elapsed * 0.14 * m.speed;
        const y = m.baseY + Math.sin(elapsed * m.speed + i) * 0.12;
        _dummyPos.set(Math.cos(a) * m.radius, y, Math.sin(a) * m.radius * 0.7);
        _dummyQuat.setFromAxisAngle(_upAxis, elapsed * 0.5 + i);
        _dummyScale.setScalar(0.85 + 0.3 * Math.sin(elapsed * 1.4 + i));
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        moteMesh.setMatrixAt(i, _dummyMatrix);
      }
      moteMesh.instanceMatrix.needsUpdate = true;

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      envTex.dispose();
      crestTexture.dispose();
      reverseTexture.dispose();
      shadowTex.dispose();
      baseGeo.dispose();
      collarGeo.dispose();
      yokeGeo.dispose();
      coreGeo.dispose();
      rimGeo.dispose();
      frontGeo.dispose();
      backGeo.dispose();
      studGeo.dispose();
      crossGeo.dispose();
      moteGeo.dispose();
      shadowPlaneGeo.dispose();
      burnishedGoldMat.dispose();
      deepBurgundyMat.dispose();
      darkWoodMat.dispose();
      frontFaceMat.dispose();
      reverseFaceMat.dispose();
      shadowPlaneMat.dispose();
      renderer.dispose();
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div className="relative rounded-2xl bg-[#F4ECE0] p-6 flex flex-col items-center justify-center min-h-[420px]">
        <img
          src="/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg"
          alt="50th Golden Jubilee Crest"
          referrerPolicy="no-referrer"
          className="w-72 h-72 object-contain rounded-full border-2 border-[#C5933A] bg-white p-2"
        />
      </div>
    );
  }

  return (
    <div className="relative w-full h-[430px] sm:h-[490px] rounded-2xl overflow-hidden bg-[#F4ECE0]">
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label={pickText(
          lang,
          'በራሱ የሚሽከረከር የ50ኛ ዓመት ኢዮቤልዩ ባለ 3D ዓርማ',
          'Self-rotating 3D 50th Golden Jubilee Medallion'
        )}
      />
    </div>
  );
}
