import React, { memo, useEffect, useRef, useState } from 'react';
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ClampToEdgeWrapping,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  VideoTexture,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clamp } from '../../config/constants';

function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext
        && (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function createRoundedRectShape(width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  const hw = width / 2;
  const hh = height / 2;
  const shape = new Shape();

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  return shape;
}

function createNormalizedRoundedPlane(width, height, radius, segments = 24) {
  const shape = createRoundedRectShape(width, height, radius);
  const geom = new ShapeGeometry(shape, segments);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, (x + width / 2) / width, (y + height / 2) / height);
  }
  uv.needsUpdate = true;
  return geom;
}

function applyCoverUV(texture, videoWidth, videoHeight, screenW, screenH) {
  if (!texture) return;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;

  if (!videoWidth || !videoHeight) {
    texture.repeat.set(1, 1);
    texture.offset.set(0, 0);
    texture.needsUpdate = true;
    return;
  }

  const videoAspect = videoWidth / videoHeight;
  const screenAspect = screenW / screenH;

  if (videoAspect > screenAspect) {
    const scaleX = screenAspect / videoAspect;
    texture.repeat.set(scaleX, 1);
    texture.offset.set((1 - scaleX) / 2, 0);
  } else {
    const scaleY = videoAspect / screenAspect;
    texture.repeat.set(1, scaleY);
    texture.offset.set(0, (1 - scaleY) / 2);
  }
  texture.needsUpdate = true;
}

function createShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(15, 10, 35, 0.24)');
    grad.addColorStop(0.48, 'rgba(15, 10, 35, 0.10)');
    grad.addColorStop(1, 'rgba(15, 10, 35, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

const TabletMockup3D = memo(function TabletMockup3D({
  videos = [],
  activeIndex = 0,
  orientation = 'landscape',
  scrollProgress = null,
  showShadow = true,
  isDark = false,
  className = '',
  style = {},
}) {
  const containerRef = useRef(null);
  const [webglReady, setWebglReady] = useState(isWebGLAvailable);
  const [isDragging, setIsDragging] = useState(false);

  const activeIdxRef = useRef(activeIndex);
  const scrollProgressRef = useRef(scrollProgress);
  const interactionRef = useRef({
    hoverX: 0,
    hoverY: 0,
    dragRotX: 0,
    dragRotY: 0,
    isDragging: false,
    lastClientX: 0,
    lastClientY: 0,
  });
  const mediaRef = useRef({
    videos: [],
    textures: [],
    activeIndex: 0,
    baseMat: null,
    topMat: null,
    topScreen: null,
    transitionAlpha: 0,
    stepPulse: 0,
    screenW: 1,
    screenH: 1,
    inView: true,
  });

  useEffect(() => {
    scrollProgressRef.current = scrollProgress;
  }, [scrollProgress]);

  const videosSignature = videos.map((v) => v.webm || v.mp4 || v.src || '').join('|');

  useEffect(() => {
    if (!webglReady || !containerRef.current || videos.length === 0) return;

    const container = containerRef.current;
    const isLandscape = orientation !== 'portrait';
    const bodyW = isLandscape ? 5.4 : 3.25;
    const bodyH = isLandscape ? 3.55 : 4.45;
    const bodyDepth = isLandscape ? 0.15 : 0.14;
    const cornerRadius = 0.28;
    const bezel = isLandscape ? 0.17 : 0.16;
    const screenW = bodyW - bezel * 2;
    const screenH = bodyH - bezel * 2;
    const screenR = Math.max(0.08, cornerRadius - bezel * 0.55);

    let renderer;
    let pmrem;
    let envTarget;

    try {
      renderer = new WebGLRenderer({
        antialias: true,
        alpha: true,
        stencil: false,
        powerPreference: 'high-performance',
      });
    } catch {
      queueMicrotask(() => setWebglReady(false));
      return;
    }

    const disposables = [];
    const track = (item) => {
      disposables.push(item);
      return item;
    };

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const maxAnisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy?.() || 4);

    const domCanvas = renderer.domElement;
    domCanvas.style.width = '100%';
    domCanvas.style.height = '100%';
    domCanvas.style.display = 'block';
    container.appendChild(domCanvas);

    const handleContextLost = (e) => {
      e.preventDefault();
      setWebglReady(false);
    };
    domCanvas.addEventListener('webglcontextlost', handleContextLost, false);

    const scene = new Scene();
    const camera = new PerspectiveCamera(34, 1, 0.1, 100);

    pmrem = new PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    envTarget = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = envTarget.texture;

    // Studio Lighting + subtle Voxa rim highlights
    const ambient = new AmbientLight(0xffffff, 0.6);
    const keyLight = new DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(4.5, 6.5, 7);
    const fillLight = new DirectionalLight(0xf3f0ff, 0.55);
    fillLight.position.set(-5, -2, 5);
    const violetRim = new PointLight(0x7c3aed, 2.2, 16);
    violetRim.position.set(-4.5, 1.8, -2.5);
    const pinkRim = new PointLight(0xdb2777, 1.8, 16);
    pinkRim.position.set(4.5, -1.6, -2.5);
    scene.add(ambient, keyLight, fillLight, violetRim, pinkRim);

    const tabletGroup = new Group();
    scene.add(tabletGroup);

    // 1. Machined Extruded Aluminum Chassis
    const bevelThick = 0.025;
    const innerExtrudeDepth = Math.max(0.02, bodyDepth - bevelThick * 2);
    const bodyShape = createRoundedRectShape(bodyW - bevelThick * 2, bodyH - bevelThick * 2, cornerRadius - bevelThick);
    const bodyGeom = track(new ExtrudeGeometry(bodyShape, {
      depth: innerExtrudeDepth,
      bevelEnabled: true,
      bevelThickness: bevelThick,
      bevelSize: bevelThick,
      bevelSegments: 4,
      curveSegments: 20,
    }));
    bodyGeom.translate(0, 0, -innerExtrudeDepth / 2);

    const chassisMat = track(new MeshStandardMaterial({
      color: 0xd5d9e2,
      metalness: 0.88,
      roughness: 0.22,
      envMapIntensity: 1.2,
    }));
    const bodyMesh = new Mesh(bodyGeom, chassisMat);
    tabletGroup.add(bodyMesh);

    const frontZ = bodyDepth / 2;

    // 2. Glossy Obsidian Glass Front Bezel
    const bezelShape = createRoundedRectShape(bodyW - 0.08, bodyH - 0.08, cornerRadius - 0.04);
    const bezelGeom = track(new ShapeGeometry(bezelShape, 12));
    const bezelMat = track(new MeshStandardMaterial({
      color: 0x090a10,
      roughness: 0.14,
      metalness: 0.15,
      envMapIntensity: 1.15,
    }));
    const bezelMesh = new Mesh(bezelGeom, bezelMat);
    bezelMesh.position.z = frontZ + 0.002;
    tabletGroup.add(bezelMesh);

    // 3. Hardware Details: Top-bezel camera + Side buttons
    const camHousingGeom = track(new CircleGeometry(0.042, 16));
    const camHousingMat = track(new MeshStandardMaterial({
      color: 0x161822,
      roughness: 0.35,
      metalness: 0.5,
    }));
    const camHousing = new Mesh(camHousingGeom, camHousingMat);
    camHousing.position.set(0, bodyH / 2 - bezel * 0.52, frontZ + 0.004);
    tabletGroup.add(camHousing);

    const camLensGeom = track(new CircleGeometry(0.021, 14));
    const camLensMat = track(new MeshStandardMaterial({
      color: 0x1e3a8a,
      roughness: 0.08,
      metalness: 0.45,
      envMapIntensity: 1.4,
    }));
    const camLens = new Mesh(camLensGeom, camLensMat);
    camLens.position.set(0, bodyH / 2 - bezel * 0.52, frontZ + 0.005);
    tabletGroup.add(camLens);

    const buttonMat = track(new MeshStandardMaterial({
      color: 0xc2c7d4,
      metalness: 0.9,
      roughness: 0.25,
    }));
    const powerBtnGeom = track(new BoxGeometry(0.24, 0.035, 0.055));
    const powerBtn = new Mesh(powerBtnGeom, buttonMat);
    powerBtn.position.set(bodyW / 2 - 0.65, bodyH / 2 + 0.012, 0);
    tabletGroup.add(powerBtn);

    const volGeom = track(new BoxGeometry(0.035, 0.22, 0.055));
    const volUp = new Mesh(volGeom, buttonMat);
    volUp.position.set(bodyW / 2 + 0.012, bodyH / 2 - 0.65, 0);
    const volDown = new Mesh(volGeom, buttonMat);
    volDown.position.set(bodyW / 2 + 0.012, bodyH / 2 - 0.96, 0);
    tabletGroup.add(volUp, volDown);

    // 4. Crisp Rounded Video Screen + Crossfade Overlay + Glass Specular Layer
    const screenGeom = track(createNormalizedRoundedPlane(screenW, screenH, screenR, 24));
    const videoElements = [];
    const videoTextures = [];
    const videoListeners = [];

    const initIdx = clamp(activeIdxRef.current, 0, Math.max(0, videos.length - 1));

    videos.forEach((item, idx) => {
      const vid = document.createElement('video');
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = idx === initIdx ? 'auto' : 'metadata';
      vid.crossOrigin = 'anonymous';

      // Prefer sharper H.264 MP4 (hardware-decoded on mobile/desktop) with WebM fallback
      if (item.mp4) {
        const mp4Source = document.createElement('source');
        mp4Source.src = item.mp4;
        mp4Source.type = 'video/mp4';
        vid.appendChild(mp4Source);
      }
      if (item.webm) {
        const webmSource = document.createElement('source');
        webmSource.src = item.webm;
        webmSource.type = 'video/webm';
        vid.appendChild(webmSource);
      }
      if (!item.webm && !item.mp4 && item.src) {
        vid.src = item.src;
      }

      const tex = track(new VideoTexture(vid));
      tex.colorSpace = SRGBColorSpace;
      tex.minFilter = LinearFilter;
      tex.magFilter = LinearFilter;
      tex.anisotropy = maxAnisotropy;
      tex.generateMipmaps = false;
      tex.wrapS = ClampToEdgeWrapping;
      tex.wrapT = ClampToEdgeWrapping;

      const onMeta = () => {
        applyCoverUV(tex, vid.videoWidth, vid.videoHeight, screenW, screenH);
      };
      vid.addEventListener('loadedmetadata', onMeta);
      vid.addEventListener('resize', onMeta);

      videoElements.push(vid);
      videoTextures.push(tex);
      videoListeners.push({ vid, onMeta });
    });

    const baseMat = track(new MeshBasicMaterial({
      map: videoTextures[initIdx] || null,
      toneMapped: false,
    }));
    const baseScreen = new Mesh(screenGeom, baseMat);
    baseScreen.position.z = frontZ + 0.005;
    tabletGroup.add(baseScreen);

    const topMat = track(new MeshBasicMaterial({
      map: videoTextures[initIdx] || null,
      transparent: true,
      opacity: 0,
      toneMapped: false,
      depthWrite: false,
    }));
    const topScreen = new Mesh(screenGeom, topMat);
    topScreen.position.z = frontZ + 0.0065;
    topScreen.visible = false;
    tabletGroup.add(topScreen);

    const glassGeom = track(createNormalizedRoundedPlane(screenW, screenH, screenR, 24));
    const glassMat = track(new MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.032,
      roughness: 0.06,
      metalness: 0.08,
      envMapIntensity: 0.85,
      depthWrite: false,
    }));
    const glassOverlay = new Mesh(glassGeom, glassMat);
    glassOverlay.position.z = frontZ + 0.0085;
    tabletGroup.add(glassOverlay);

    // 5. Soft Ground Shadow (enabled by default for How It Works; disabled in Hero when requested)
    let shadowMesh = null;
    let shadowMat = null;
    if (showShadow) {
      const shadowTex = track(createShadowTexture());
      const shadowGeom = track(new PlaneGeometry(bodyW * 1.35, bodyW * 0.65));
      shadowMat = track(new MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: DoubleSide,
      }));
      shadowMesh = new Mesh(shadowGeom, shadowMat);
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.y = -bodyH / 2 - 0.36;
      scene.add(shadowMesh);
    }

    const m = mediaRef.current;
    m.videos = videoElements;
    m.textures = videoTextures;
    m.activeIndex = initIdx;
    m.baseMat = baseMat;
    m.topMat = topMat;
    m.topScreen = topScreen;
    m.transitionAlpha = 0;
    m.stepPulse = 0;
    m.screenW = screenW;
    m.screenH = screenH;

    if (videoElements[initIdx]) {
      videoElements[initIdx].play().catch(() => {});
    }

    // Resize & frustum auto-fit
    const resize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      const aspect = w / h;
      camera.aspect = aspect;
      const halfFovRad = (34 * Math.PI) / 360;
      const distV = (bodyH * 0.64) / Math.tan(halfFovRad);
      const distH = (bodyW * 0.64) / (Math.tan(halfFovRad) * Math.max(aspect, 0.5));
      camera.position.set(0, 0, Math.max(distV, distH));
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Pause GPU loop & video decode when offscreen or tab hidden
    let rafId = null;
    let disposed = false;
    let prewarmedAll = false;
    let lastTime = performance.now();

    const syncVideoPlayback = () => {
      const shouldPlay = m.inView && !document.hidden;
      if (shouldPlay && !prewarmedAll) {
        prewarmedAll = true;
        m.videos.forEach((vid, idx) => {
          if (idx !== m.activeIndex && vid.preload !== 'auto') {
            vid.preload = 'auto';
          }
        });
      }
      m.videos.forEach((vid, idx) => {
        if (shouldPlay && idx === m.activeIndex) {
          vid.play().catch(() => {});
        } else {
          vid.pause();
        }
      });
    };

    const tick = (now) => {
      if (disposed || !m.inView || document.hidden) {
        rafId = null;
        return;
      }

      const elapsedMs = now - lastTime;
      if (elapsedMs < 15.5) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min(0.05, elapsedMs / 1000);
      lastTime = now;
      const elapsed = now * 0.001;

      const sp = scrollProgressRef.current ? scrollProgressRef.current.get() : 0.5;

      let baseRotX;
      let baseRotY;
      let baseRotZ;
      let baseScale;

      if (isLandscape) {
        const introT = clamp(sp / 0.34, 0, 1);
        const smoothIntro = introT * introT * (3 - 2 * introT);
        baseRotX = 0.42 * (1 - smoothIntro) + 0.02 * smoothIntro;
        baseRotY = -0.14 * (1 - smoothIntro);
        baseRotZ = 0;
        const zoomT = clamp((sp - 0.36) / 0.49, 0, 1);
        baseScale = 0.92 + smoothIntro * 0.08 + zoomT * 0.04;
      } else {
        const p = clamp(sp, 0, 1);
        const arcCos = Math.cos(p * Math.PI);
        const arcSin = Math.sin(p * Math.PI);
        baseRotY = -0.18 * arcCos;
        baseRotX = 0.045 - 0.06 * arcSin;
        baseRotZ = -0.012 * arcCos;
        baseScale = 0.99 + arcSin * 0.055;

        keyLight.position.x = 4.5 * Math.cos(p * Math.PI * 0.85);
        violetRim.position.y = 1.8 - p * 2.4;
        pinkRim.position.y = -1.6 + p * 2.4;
      }

      const inter = interactionRef.current;
      const targetRotX = baseRotX - inter.hoverY * 0.12 + inter.dragRotX;
      const targetRotY = baseRotY + inter.hoverX * 0.16 + inter.dragRotY;
      const targetRotZ = baseRotZ;

      // Smooth exponential damping
      const lerpAmt = 1 - Math.exp(-8 * dt);
      tabletGroup.rotation.x += (targetRotX - tabletGroup.rotation.x) * lerpAmt;
      tabletGroup.rotation.y += (targetRotY - tabletGroup.rotation.y) * lerpAmt;
      tabletGroup.rotation.z += (targetRotZ - tabletGroup.rotation.z) * lerpAmt;
      m.stepPulse *= Math.exp(-5.5 * dt);
      const pulseScale = 1 - Math.sin(m.stepPulse * Math.PI) * 0.018;

      if (!inter.isDragging) {
        inter.dragRotX *= Math.exp(-5 * dt);
        inter.dragRotY *= Math.exp(-5 * dt);
      }

      const floatY = isLandscape
        ? Math.sin(elapsed * 1.45) * 0.055
        : Math.sin(elapsed * 1.05) * 0.018;
      tabletGroup.position.x = 0;
      tabletGroup.position.y = floatY;
      tabletGroup.position.z = 0;
      tabletGroup.scale.setScalar(baseScale * pulseScale);
      glassMat.opacity = 0.032 + Math.sin(m.stepPulse * Math.PI) * 0.05;

      // Update ground shadow depth & opacity from floating height
      if (shadowMesh && shadowMat) {
        const shadowScale = 1 - floatY * 0.35;
        shadowMesh.scale.set(shadowScale, shadowScale, 1);
        shadowMat.opacity = clamp(0.72 - floatY * 0.8, 0.35, 0.85);
      }

      // Crossfade previous video overlay smoothly with smoothstep easing
      if (m.transitionAlpha > 0.005) {
        m.transitionAlpha = Math.max(0, m.transitionAlpha - dt * 2.8);
        const easedAlpha = m.transitionAlpha * m.transitionAlpha * (3 - 2 * m.transitionAlpha);
        m.topMat.opacity = easedAlpha;
        if (m.topScreen) m.topScreen.visible = m.transitionAlpha > 0.01;
      } else if (m.topScreen && m.topScreen.visible) {
        m.topMat.opacity = 0;
        m.topScreen.visible = false;
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!disposed && m.inView && !document.hidden && rafId === null) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        m.inView = Boolean(entry?.isIntersecting);
        syncVideoPlayback();
        if (m.inView) {
          startLoop();
        } else if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      },
      { threshold: 0.01, rootMargin: '40px 0px' }
    );
    io.observe(container);

    const handleVisibility = () => {
      syncVideoPlayback();
      if (!document.hidden) {
        startLoop();
      } else if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    syncVideoPlayback();
    startLoop();

    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      domCanvas.removeEventListener('webglcontextlost', handleContextLost);

      videoListeners.forEach(({ vid, onMeta }) => {
        vid.removeEventListener('loadedmetadata', onMeta);
        vid.removeEventListener('resize', onMeta);
        vid.pause();
        while (vid.firstChild) vid.removeChild(vid.firstChild);
        vid.removeAttribute('src');
        vid.load();
      });

      disposables.forEach((d) => {
        if (d && typeof d.dispose === 'function') d.dispose();
      });
      if (envTarget) envTarget.dispose();
      if (pmrem) pmrem.dispose();
      renderer.dispose();
      if (domCanvas.parentNode === container) {
        container.removeChild(domCanvas);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orientation, showShadow, videosSignature, webglReady]);

  // Smooth crossfade & active decode switching when activeIndex changes
  useEffect(() => {
    activeIdxRef.current = activeIndex;
    const m = mediaRef.current;
    if (!m.textures.length || !m.baseMat || !m.topMat) return;

    const nextIdx = clamp(activeIndex, 0, m.textures.length - 1);
    if (nextIdx === m.activeIndex) return;

    const prevIdx = m.activeIndex;
    const prevTex = m.textures[prevIdx];
    const nextTex = m.textures[nextIdx];
    const nextVid = m.videos[nextIdx];

    if (prevTex) {
      m.topMat.map = prevTex;
      m.topMat.opacity = 1;
      if (m.topScreen) m.topScreen.visible = true;
      m.topMat.needsUpdate = true;
      m.transitionAlpha = 1;
    }

    m.baseMat.map = nextTex;
    m.baseMat.needsUpdate = true;
    m.stepPulse = 1;
    m.activeIndex = nextIdx;

    if (nextVid) {
      applyCoverUV(nextTex, nextVid.videoWidth, nextVid.videoHeight, m.screenW, m.screenH);
    }

    m.videos.forEach((vid, idx) => {
      if (idx === nextIdx && m.inView && !document.hidden) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    });
  }, [activeIndex]);

  const handlePointerMove = (e) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    const inter = interactionRef.current;
    inter.hoverX = clamp(nx, -1, 1);
    inter.hoverY = clamp(-ny, -1, 1);

    if (inter.isDragging) {
      const dx = (e.clientX - inter.lastClientX) * 0.0055;
      const dy = (e.clientY - inter.lastClientY) * 0.0045;
      inter.dragRotY = clamp(inter.dragRotY + dx, -0.38, 0.38);
      inter.dragRotX = clamp(inter.dragRotX + dy, -0.25, 0.25);
      inter.lastClientX = e.clientX;
      inter.lastClientY = e.clientY;
    }
  };

  const handlePointerDown = (e) => {
    const inter = interactionRef.current;
    inter.isDragging = true;
    inter.lastClientX = e.clientX;
    inter.lastClientY = e.clientY;
    setIsDragging(true);
  };

  const endDrag = () => {
    if (interactionRef.current.isDragging) {
      interactionRef.current.isDragging = false;
      setIsDragging(false);
    }
  };

  const handlePointerLeave = () => {
    interactionRef.current.hoverX = 0;
    interactionRef.current.hoverY = 0;
    endDrag();
  };

  if (!webglReady) {
    const activeVideo = videos[clamp(activeIndex, 0, Math.max(0, videos.length - 1))];
    const fallbackRatio = orientation === 'portrait' ? '3/4' : '16/10';
    return (
      <div
        className={className}
        style={{
          width: '100%',
          aspectRatio: fallbackRatio,
          background: isDark
            ? 'linear-gradient(180deg, #1f2230 0%, #11131c 100%)'
            : 'linear-gradient(180deg, #e5e7eb 0%, #cbd5e1 100%)',
          borderRadius: 32,
          padding: 12,
          boxShadow: showShadow ? '0 32px 70px -20px rgba(0,0,0,0.18)' : 'none',
          ...style,
        }}
      >
        <div style={{ width: '100%', height: '100%', background: '#090a10', borderRadius: 22, overflow: 'hidden', padding: 6 }}>
          {activeVideo && (
            <video
              key={activeVideo.webm || activeVideo.mp4 || activeVideo.src}
              preload="metadata"
              autoPlay
              loop
              muted
              playsInline
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 16 }}
            >
              {activeVideo.mp4 && <source src={activeVideo.mp4} type="video/mp4" />}
              {activeVideo.webm && <source src={activeVideo.webm} type="video/webm" />}
              {!activeVideo.webm && !activeVideo.mp4 && activeVideo.src && (
                <source src={activeVideo.src} type="video/mp4" />
              )}
            </video>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={className}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={handlePointerLeave}
      aria-label="Interactive 3D Voxa tablet preview"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        cursor: isDragging ? 'grabbing' : 'grab',
        touchAction: 'pan-y',
        userSelect: 'none',
        ...style,
      }}
    />
  );
});

export default TabletMockup3D;
