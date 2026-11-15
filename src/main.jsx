import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useLoader } from '@react-three/fiber'
import { ContactShadows, Environment, Float, Lightformer, RoundedBox, Text, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import './styles.css'

// ---------------------------------------------------------------------------
// Global iOS/Safari audio unlocking
// ---------------------------------------------------------------------------
// iOS WebKit only lets you wake the AudioContext from the execution call stack
// of a *trusted* user gesture. Creating/resuming it lazily inside the synth
// call (which can run after a React state change, or from a gesture the
// browser no longer treats as trusted) drops notes intermittently.
//
// So we create one shared context and unlock it once, globally, on the very
// first real user interaction. After that the context stays running and the
// synth can safely schedule oscillators from any call site.
const AudioCtor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)
const sharedAudio = { ctx: AudioCtor ? new AudioCtor() : null, resumePromise: null }

function unlockAudio() {
  const ctx = sharedAudio.ctx
  if (!ctx) return Promise.resolve()
  // Coalesce concurrent unlocks so rapid taps don't stack resume() calls.
  if (ctx.state === 'running') return Promise.resolve()
  if (!sharedAudio.resumePromise) {
    sharedAudio.resumePromise = Promise.resolve(ctx.resume()).catch(() => {}).finally(() => {
      sharedAudio.resumePromise = null
    })
  }
  return sharedAudio.resumePromise
}

if (typeof window !== 'undefined' && sharedAudio.ctx) {
  // Unlock on the first interaction of any kind, in capture phase so we run
  // inside the trusted gesture frame before anything can stopPropagation().
  const onFirstGesture = () => { unlockAudio() }
  window.addEventListener('pointerdown', onFirstGesture, { passive: true, capture: true })
  window.addEventListener('touchstart', onFirstGesture, { passive: true, capture: true })
  window.addEventListener('keydown', onFirstGesture, { capture: true })
  // Safari suspends the context when the page is backgrounded; re-unlock on
  // the next interaction once we come back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && sharedAudio.ctx?.state === 'suspended') {
      unlockAudio()
    }
  })
}

const CV_SCRIBBLES = [
  [[-0.4, 0.12], [-0.29, 0.17], [-0.17, 0.08], [-0.04, 0.14], [0.09, 0.09], [0.23, 0.16], [0.39, 0.11]],
  [[-0.4, -0.05], [-0.32, -0.01], [-0.21, -0.08], [-0.07, -0.02], [0.05, -0.07], [0.2, 0], [0.36, -0.05]],
  [[-0.4, -0.22], [-0.31, -0.17], [-0.19, -0.25], [-0.03, -0.18], [0.12, -0.24], [0.25, -0.17], [0.37, -0.22]],
  [[-0.4, -0.39], [-0.34, -0.35], [-0.24, -0.43], [-0.1, -0.35], [0.03, -0.41], [0.17, -0.34], [0.38, -0.39]],
  [[-0.4, -0.56], [-0.29, -0.51], [-0.13, -0.59], [0.01, -0.52], [0.16, -0.58], [0.28, -0.51], [0.38, -0.56]],
].map((points) => new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0.061)), false, 'centripetal'))
const PROJECTS = [
  {
    title: 'Veronitech',
    type: 'Digital product',
    year: '2025',
    color: '#2A2864',
    note: 'Built a responsive landing page for a hospitality-tech startup, and improved the product dashboard experience.',
    details: 'As a Software Engineer at Veronitech from January to September 2026, I built the company’s responsive landing page from scratch with React, Vite, and Tailwind CSS, then deployed it on Netlify. I also redesigned and enhanced the dashboard, improving the interface, user experience, and its connection to backend systems.',
    website: 'https://veronitech.co',
    websiteLabel: 'veronitech.co',
    shape: 'orbit',
    favicon: '/favicon/veronitech-favicon.png',
    role: ' Software Engineer - Veronitech',
    media: [
      { type: 'video', src: '/project-images/veronitech-animation.mp4' },
      { type: 'image', src: '/project-images/veronitech-dashboard.webp', alt: 'Veronitech product dashboard' },
      { type: 'image', src: '/project-images/veronitech-tasks.webp', alt: 'Veronitech task management' },
    ],
    brief: {
      brief: 'Veronitech - a hospitality-tech startup - needed a responsive landing page and a clearer, better-connected product dashboard.',
      problem: 'The company had no public-facing landing page, and the existing dashboard was hard to navigate: the interface, the user experience, and its connection to backend systems all needed work.',
      outcome: 'I built the responsive landing page from scratch with React, Vite and Tailwind CSS and deployed it on Netlify, then redesigned and enhanced the dashboard - improving the interface, the user experience, and how it connected to backend systems.',
    },
  },
  {
    title: 'UniMatch',
    type: 'Platform design',
    year: '2025',
    color: '#8846B4',
    note: 'Co-developed a social app for Hong Kong university students with more than 2,500 active users.',
    details: ' Helped develop a social networking app for university students in Hong Kong, growing it to more than 2,500 active users. I built the frontend with React Native, Expo, and TypeScript, and worked with a Supabase and PostgreSQL backend. The product also included email-verification flows and JWT authentication.',
    website: 'https://unimatch.online',
    websiteLabel: 'unimatch.online',
    shape: 'tiles',
    favicon: '/favicon/unimatch-favicon.png',
    role: ' Mobile App Developer - Unimatch',
    media: [
      { type: 'video', src: '/project-images/unimatch-animation.mp4' },
    ],
    brief: {
      brief: 'UniMatch - a social app for Hong Kong university students - needed to grow a small, early-stage product into a network students would actually use.',
      problem: 'A new social app has no value until it reaches a critical mass of users, and building trust with students required dependable onboarding: verified accounts, secure sign-in, and a frontend that felt fast and native on the devices they already carried.',
      outcome: 'I co-developed the app from the ground up, building the frontend with React Native, Expo and TypeScript against a Supabase and PostgreSQL backend, and shipping email-verification flows and JWT authentication. UniMatch grew to more than 2,500 active users.',
    },
  },
  { title: 'CV', type: 'Curriculum vitae', year: '2026', color: '#2A2864', note: 'An overview of my projects, work experience, and technical skills.', shape: 'cv', pdf: '/cv/Kei%20CV.pdf', preview: '/cv/KeiCV.png', favicon: '/favicon/inverted-default.png' },
  {
    title: "Mariner's Markets",
    type: 'E-commerce development',
    year: '2026',
    color: '#031834',
    modelColor: '#8bbeee',
    note: 'Built and deployed a fully customised e-commerce platform from scratch for an international sailing-products distributor.',
    details: 'Contracted As a Web Developer from February to May 2026. I independently developed and deployed an e-commerce platform for an international sailing products distributor using Next.js, Medusa 2.0, and TypeScript. I built key storefront functionality including product customisation, bulk ordering, and Google OAuth authentication, and integrated Resend, Stripe, and MinIO on Railway.',
    website: 'https://marinersmarkets.com',
    websiteLabel: 'marinersmarkets.com',
    shape: 'market',
    favicon: '/favicon/marinersmarkets-favicon.webp',
    role: ' Web Developer - Mariner\u2019s Markets',
    media: [
      { type: 'video', src: '/project-images/mm-animation.mp4' },
      { type: 'image', src: '/project-images/mm-catalogue.png', alt: 'Mariner\u2019s Markets product catalogue' },
      { type: 'image', src: '/project-images/mm-checkout.png', alt: 'Mariner\u2019s Markets checkout' },
    ],
    brief: {
      brief: 'Mariner\u2019s Markets - an international sailing-products distributor - needed a fully customised e-commerce platform built from scratch.',
      problem: 'Pre-configured storefronts struggled with the client\u2019s needs: products required customisation options, the ability to place bulk orders, and the business wanted full ownership of the storefront rather than paying monthly for third-party tooling.',
      outcome: 'I built the platform using Medusa 2.0 and a Next.js storefront. I independently developed and deployed it, providing product customisation, bulk ordering and Google OAuth authentication, and integrating Resend, Stripe and MinIO on Railway. The client gained a storefront they fully own and can build upon.',
    },
  },
  { title: 'GitHub', type: 'Open source', year: 'Ongoing', color: '#2f343a', note: 'Find my projects here!', shape: 'github', href: 'https://github.com/oh-kei', favicon: '/favicon/github-favicon.png' },
]
// Land on the CV, which sits in the middle of the five dots.
const INITIAL_INDEX = PROJECTS.findIndex((p) => p.shape === 'cv')

function useModelMotion(group, spinSpeed, active, hovered, rotation, activeScale, idleScale, boost = 0) {
  const hoverStartedAt = useRef(null)
  const wasActive = useRef(active)
  const faceOnTarget = useRef(null)
  useFrame((state, delta) => {
    if (!group.current) return
    if (active && !wasActive.current) {
      const turn = Math.PI * 2
      const current = group.current.rotation.y
      const nextFaceOn = Math.ceil(current / turn) * turn
      faceOnTarget.current = nextFaceOn - current < 0.7 ? nextFaceOn + turn : nextFaceOn
      spinSpeed.current = 0
    }
    wasActive.current = active
    if (hovered && active && hoverStartedAt.current === null) hoverStartedAt.current = state.clock.elapsedTime
    if (!hovered || !active) hoverStartedAt.current = null
    const hoverProgress = hoverStartedAt.current === null ? 0 : THREE.MathUtils.clamp((state.clock.elapsedTime - hoverStartedAt.current) / 1.5, 0, 1)
    // `hovered` = desktop pointer-hover; `boost` = signed mobile swipe impulse (magnitude = speed).
    const hoverSpeed = active ? (hovered ? THREE.MathUtils.lerp(1.8, 5.5, hoverProgress) : 0.42) : 0.07
    const targetSpeed = rotation ? (boost ? boost : hoverSpeed) : 0
    if (faceOnTarget.current !== null) {
      group.current.rotation.y = THREE.MathUtils.damp(group.current.rotation.y, faceOnTarget.current, 11, delta)
      if (Math.abs(group.current.rotation.y - faceOnTarget.current) < 0.01) {
        group.current.rotation.y = faceOnTarget.current
        faceOnTarget.current = null
      }
    } else {
      spinSpeed.current = THREE.MathUtils.damp(spinSpeed.current, targetSpeed, boost ? 8 : hovered ? 5 : 4.5, delta)
      group.current.rotation.y += delta * spinSpeed.current
    }
    group.current.rotation.x = THREE.MathUtils.lerp(group.current.rotation.x, active ? Math.sin(state.clock.elapsedTime * 0.7) * 0.05 : 0, 0.06)
    group.current.scale.setScalar(THREE.MathUtils.damp(group.current.scale.x, active ? activeScale : idleScale, 5, delta))
  })
}

function useObjModel(objectPath, color) {
  const source = useLoader(OBJLoader, objectPath)
  return useMemo(() => {
    const model = source.clone(true)
    model.traverse((child) => {
      if (!child.isMesh) return
      child.material = new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0.08 })
    })
    const bounds = new THREE.Box3().setFromObject(model)
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    model.position.sub(center)
    model.scale.setScalar(1.8 / Math.max(size.x, size.y, size.z))
    return model
  }, [source, color])
}

function PlaceholderObject({ project, active, hovered, boost, movement, rotation }) {
  const group = useRef()
  const cursor = useRef()
  const spinSpeed = useRef(0)
  useModelMotion(group, spinSpeed, active, hovered, rotation, 1.08, 0.82, boost)
  useFrame((state) => {
    if (cursor.current) cursor.current.visible = Math.floor(state.clock.elapsedTime * 2) % 2 === 0
  })
  const accent = new THREE.Color(project.color)
  const pale = accent.clone().lerp(new THREE.Color('#ffffff'), 0.58)
  return <Float speed={movement ? (active ? 1.4 : 0.6) : 0} rotationIntensity={movement ? 0.06 : 0} floatIntensity={movement ? (active ? 0.24 : 0.08) : 0}>
    <group ref={group} scale={0.82}>
      {project.shape === 'orbit' && <>
        <mesh><torusGeometry args={[1.05, 0.2, 22, 64]} /><meshStandardMaterial color={project.color} roughness={0.23} metalness={0.2} /></mesh>
        <mesh rotation={[Math.PI / 2.1, 0, 0]}><torusGeometry args={[0.56, 0.12, 18, 48]} /><meshStandardMaterial color={pale} roughness={0.27} /></mesh>
        <mesh position={[0.98, 0.1, 0]}><sphereGeometry args={[0.18, 32, 32]} /><meshStandardMaterial color="#fffaf0" roughness={0.28} /></mesh>
      </>}
      {project.shape === 'tiles' && <group rotation={[0.18, -0.4, 0.08]}>
        {[[-0.55, 0.25, '#eff2f5'], [0.42, 0.22, project.color], [-0.15, -0.5, '#203247']].map(([x,y,c], i) => <RoundedBox key={i} args={[0.93, 1.15, 0.14]} radius={0.08} smoothness={4} position={[x,y,i * 0.12]}><meshStandardMaterial color={c} roughness={0.3} /></RoundedBox>)}
      </group>}
      {project.shape === 'market' && <>
        <mesh rotation={[0.22, 0.45, 0]}><cylinderGeometry args={[0.67, 0.82, 1.05, 32]} /><meshStandardMaterial color={project.color} roughness={0.34} /></mesh>
        <mesh position={[0, 0.62, 0]} rotation={[0.22, 0.45, 0]}><torusGeometry args={[0.52, 0.1, 16, 32]} /><meshStandardMaterial color="#f6e2af" roughness={0.35} /></mesh>
        <mesh position={[0.45, 0.82, 0.05]}><sphereGeometry args={[0.18, 24, 24]} /><meshStandardMaterial color="#f7d47a" /></mesh>
      </>}
      {project.shape === 'github' && <group rotation={[0.08, 0.28, 0.03]}><RoundedBox args={[1.5, 1.04, 0.22]} radius={0.09} smoothness={4}><meshStandardMaterial color="#272b31" roughness={0.3} metalness={0.18} /></RoundedBox><mesh position={[0, 0, 0.116]}><planeGeometry args={[1.32, 0.86]} /><meshBasicMaterial color="#111316" /></mesh><mesh position={[0, 0.3, 0.123]}><boxGeometry args={[1.32, 0.11, 0.01]} /><meshBasicMaterial color="#1d2228" /></mesh><mesh position={[-0.53, 0.3, 0.13]}><sphereGeometry args={[0.026, 12, 12]} /><meshBasicMaterial color="#db704e" /></mesh><mesh position={[-0.44, 0.3, 0.13]}><sphereGeometry args={[0.026, 12, 12]} /><meshBasicMaterial color="#d49d3d" /></mesh><mesh position={[-0.35, 0.3, 0.13]}><sphereGeometry args={[0.026, 12, 12]} /><meshBasicMaterial color="#7c9d70" /></mesh><Text position={[-0.5, 0.03, 0.13]} fontSize={0.2} color="#d9e3d6" anchorX="left" anchorY="middle">&gt;</Text><mesh ref={cursor} position={[-0.29, 0.03, 0.13]}><boxGeometry args={[0.045, 0.16, 0.01]} /><meshBasicMaterial color="#d9e3d6" /></mesh><mesh position={[-0.19, -0.23, 0.13]}><boxGeometry args={[0.62, 0.035, 0.01]} /><meshBasicMaterial color="#59616a" /></mesh><mesh position={[-0.28, -0.36, 0.13]}><boxGeometry args={[0.44, 0.035, 0.01]} /><meshBasicMaterial color="#3f464e" /></mesh></group>}      {project.shape === 'cv' && <group rotation={[0.08, -0.22, 0.05]}><RoundedBox args={[1.2, 1.55, 0.08]} position={[-0.12, -0.08, -0.14]} rotation={[0, 0, -0.08]} radius={0.05} smoothness={4}><meshStandardMaterial color="#e8e6e1" roughness={0.72} /></RoundedBox><RoundedBox args={[1.2, 1.55, 0.08]} position={[0.1, 0.06, -0.07]} rotation={[0, 0, 0.05]} radius={0.05} smoothness={4}><meshStandardMaterial color="#f0eee9" roughness={0.68} /></RoundedBox><RoundedBox args={[1.2, 1.55, 0.08]} radius={0.05} smoothness={4}><meshStandardMaterial color="#fffefb" roughness={0.62} /></RoundedBox><Text position={[0, 0.43, 0.061]} fontSize={0.3} fontWeight={700} color={project.color} anchorX="center" anchorY="middle">CV</Text>{CV_SCRIBBLES.map((curve, i) => <mesh key={i}><tubeGeometry args={[curve, 40, 0.012, 6, false]} /><meshBasicMaterial color="#252525" /></mesh>)}</group>}
    </group>
  </Float>
}

function VeronitechModel({ active, hovered, boost, color, movement, rotation }) {
  const group = useRef()
  const spinSpeed = useRef(0)
  const { scene } = useGLTF('/models/veronitech/veronitech-reduced.glb')
  const model = useMemo(() => {
    const clone = scene.clone(true)
    clone.traverse((child) => {
      if (!child.isMesh || !child.material?.color) return
      const material = child.material.clone()
      material.color.set(color)
      material.side = THREE.DoubleSide
      child.material = material
    })
    return clone
  }, [scene, color])

  useModelMotion(group, spinSpeed, active, hovered, rotation, 1.89, 1.44, boost)

  return <Float speed={movement ? (active ? 1.4 : 0.6) : 0} rotationIntensity={movement ? 0.06 : 0} floatIntensity={movement ? (active ? 0.24 : 0.08) : 0}>
    <group ref={group} scale={1.44}>
      <primitive object={model} rotation={[0, Math.PI / 2, 0]} />
    </group>
  </Float>
}

function UniMatchModel({ active, hovered, boost, color, movement, rotation }) {
  const group = useRef()
  const spinSpeed = useRef(0)
  const model = useObjModel('/models/unimatch/unimatch-model2.obj', color)
  useModelMotion(group, spinSpeed, active, hovered, rotation, 1.13, 0.86, boost)

  return <Float speed={movement ? (active ? 1.4 : 0.6) : 0} rotationIntensity={movement ? 0.06 : 0} floatIntensity={movement ? (active ? 0.24 : 0.08) : 0}>
    <group ref={group} scale={0.86}>
      <primitive object={model} position={[0, -0.12, 0]} />
    </group>
  </Float>
}

function MarinersMarketsModel({ active, hovered, boost, color, movement, rotation }) {
  const group = useRef()
  const spinSpeed = useRef(0)
  const { scene } = useGLTF('/models/marinersmarkets/marinersmarkets-model2-compressed.glb')
  const model = useMemo(() => {
    const clone = scene.clone(true)
    clone.traverse((child) => {
      if (!child.isMesh) return
      child.material = new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0.08 })
    })
    const bounds = new THREE.Box3().setFromObject(clone)
    const size = bounds.getSize(new THREE.Vector3())
    clone.position.sub(bounds.getCenter(new THREE.Vector3()))
    clone.scale.setScalar(1.8 / Math.max(size.x, size.y, size.z))
    return clone
  }, [scene, color])
  useModelMotion(group, spinSpeed, active, hovered, rotation, 1.2, 0.92, boost)

  return <Float speed={movement ? (active ? 1.4 : 0.6) : 0} rotationIntensity={movement ? 0.06 : 0} floatIntensity={movement ? (active ? 0.24 : 0.08) : 0}>
    <group ref={group} scale={0.92}>
      <primitive object={model} />
    </group>
  </Float>
}

useGLTF.preload('/models/veronitech/veronitech-reduced.glb')
useGLTF.preload('/models/marinersmarkets/marinersmarkets-model2-compressed.glb')



function CarouselItem({ project, offset, selected, hovered, boosted, onIconPointerDown, select, setHovered, settings }) {
  const item = useRef()
  const previousOffset = useRef(offset)
  useEffect(() => {
    if (!item.current || Math.abs(previousOffset.current - offset) <= 2) {
      previousOffset.current = offset
      return
    }
    item.current.position.set(offset * 2.8, 0, -0.8 * offset * offset)
    item.current.rotation.y = -offset * 0.34
    previousOffset.current = offset
  }, [offset])
  useFrame((_, delta) => {
    if (!item.current) return
    item.current.position.x = THREE.MathUtils.damp(item.current.position.x, offset * 2.8, 3.8, delta)
    item.current.position.z = THREE.MathUtils.damp(item.current.position.z, -0.8 * offset * offset, 3.8, delta)
    item.current.rotation.y = THREE.MathUtils.damp(item.current.rotation.y, -offset * 0.34, 3.8, delta)
    item.current.scale.setScalar(THREE.MathUtils.damp(item.current.scale.x, 1, 3.8, delta))
  })

  const modelProps = { active: selected, hovered: !!hovered, boost: selected ? boosted : 0, color: project.modelColor ?? project.color, movement: true, rotation: settings.rotation }
  const model = project.shape === 'orbit' ? <VeronitechModel {...modelProps} /> : project.shape === 'tiles' ? <UniMatchModel {...modelProps} /> : project.shape === 'market' ? <MarinersMarketsModel {...modelProps} /> : <PlaceholderObject project={project} {...modelProps} />
  return <group ref={item} onClick={() => select(selected)} onPointerDown={() => onIconPointerDown?.()} onPointerOver={e => { e.stopPropagation(); setHovered(true); document.body.style.cursor = 'pointer' }} onPointerOut={() => { setHovered(false); document.body.style.cursor = 'auto' }}>
    {model}
  </group>
}

function SceneReady({ onReady }) {
  const frames = useRef(0)
  const reported = useRef(false)
  useFrame(() => {
    frames.current += 1
    if (frames.current >= 2 && !reported.current) {
      reported.current = true
      onReady()
    }
  })
  return null
}


function CarouselScene({ index, select, onReady, settings, boosted, onIconPointerDown }) {
  const [hoveredIndex, setHoveredIndex] = useState(null)
  return <Canvas camera={{ position: [0, 0.2, 7.8], fov: 42 }} dpr={[1, 1.7]} gl={{ antialias: true }} onCreated={onReady}>
    <color attach="background" args={[settings.colour]} />
    <ambientLight intensity={1.15} />
    <directionalLight position={[-3, 3, 6]} intensity={3.4} />
    <directionalLight position={[3, 3, 6]} intensity={3.4} />
    <directionalLight position={[-4, 3, 6]} intensity={2.4} />
    <directionalLight position={[-3, 2, 6]} intensity={2.1} color="#dce9ff" />
    <pointLight position={[-4, -1, 3]} intensity={0.7} color="#f4d8c9" />
    <Suspense fallback={null}>
      <group position={[0, 0.78, 0]}>
        {PROJECTS.map((project, i) => {
          let offset = i - index
          if (offset > 2) offset -= PROJECTS.length
          if (offset < -2) offset += PROJECTS.length
          return <CarouselItem key={project.title} project={project} offset={offset} selected={offset === 0} hovered={hoveredIndex === i} boosted={boosted} onIconPointerDown={onIconPointerDown} setHovered={(isHovered) => setHoveredIndex(isHovered ? i : null)} select={(selected) => select(i, selected)} settings={settings} />
        })}
      </group>
      <ContactShadows position={[0, -1.48, 0]} opacity={0.42} scale={16} blur={2.5} far={7} color="#776f65" />
      {/* Locally-built environment — no HDR / network request. The drei `city`
          preset fetches an .hdr from raw.githubusercontent.com, which fails to
          resolve on some mobile networks and throws inside the Canvas. */}
      <Environment resolution={64}>
        <color attach="background" args={['#e9edf2']} />
        <Lightformer intensity={2.2} position={[0, 4, 2]} scale={[10, 4, 1]} />
        <Lightformer intensity={1.4} position={[-4, 2, 3]} scale={[6, 6, 1]} color="#dce9ff" />
        <Lightformer intensity={1.4} position={[4, 2, 3]} scale={[6, 6, 1]} color="#fff0e0" />
      </Environment>
      <SceneReady onReady={onReady} />
    </Suspense>
  </Canvas>
}

// A lightweight media gallery. A single video (or more, cycling via the
// overlaid arrows) that plays through exactly once: it autoplays on open, and
// the play control replays it from the start. It never loops and the control
// only ever says "play" — there's no pause state to toggle.
function MediaCarousel({ items }) {
  const [active, setActive] = useState(0)
  const [playing, setPlaying] = useState(false)
  const videoRef = useRef(null)
  const item = items[active]

  // Autoplay the active video once when the gallery mounts / the slide changes.
  useEffect(() => {
    const el = videoRef.current
    if (!el) return
    el.currentTime = 0
    el.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }, [active])

  // Replaying is only ever a full start from the beginning.
  const playOnce = () => {
    const el = videoRef.current
    if (!el) return
    el.currentTime = 0
    el.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }
  const step = (dir) => setActive((i) => (i + dir + items.length) % items.length)
  // Arrows are only truly needed with multiple items, but we always render
  // them so the controls read consistently; with a single item they're greyed out.
  const canStep = items.length > 1
  const atStart = active === 0
  const atEnd = active === items.length - 1

  return <div className="media-gallery">
    {item.type === 'video'
      ? <video key={item.src} ref={videoRef} className="media-el" src={item.src} playsInline muted preload="auto" onClick={playOnce} onEnded={() => setPlaying(false)} />
      : <img className="media-el" src={item.src} alt={item.alt || ''} />}
    <div className="media-controls">
      {items.length > 1 && <div className="media-dots">{items.map((_, i) => <button key={i} className={i === active ? 'active' : ''} aria-label={`Show media ${i + 1}`} onClick={() => setActive(i)} />)}</div>}
      <div className="media-nav">
        <button className="media-arrow prev" aria-label="Previous media" disabled={!canStep || atStart} onClick={() => canStep && !atStart && step(-1)}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5 8 12l7 7" /></svg>
        </button>
        <button className="media-arrow next" aria-label="Next media" disabled={!canStep || atEnd} onClick={() => canStep && !atEnd && step(1)}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
      {item.type === 'video' && !playing && <button className="media-play" aria-label="Play video" onClick={playOnce}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 5v14l12-7z" /></svg>
      </button>}
    </div>
  </div>
}

function CaseStudyModal({ project, onClose }) {
  const blocks = project.brief
  const block = (label) => <div className="case-block">
    <h3>{label}</h3>
    <p>{blocks[label.toLowerCase()]}</p>
  </div>
  return <div className="overlay case-overlay" role="dialog" aria-modal="true" aria-label={`${project.title} case study`} onMouseDown={onClose}>
    <article className="case-modal" onMouseDown={(e) => e.stopPropagation()}>
      <button className="close" onClick={onClose} aria-label="Close">×</button>
      {/* top-left: title + link + Brief */}
      <div className="case-cell case-intro">
        <div className="case-intro-head">
          <h2>{project.role}</h2>
          {project.website && <a className="visit" href={project.website} target="_blank" rel="noreferrer">{project.websiteLabel || project.website} ↗</a>}
        </div>
        <div className="case-intro-body">{block('Brief')}</div>
      </div>
      {/* top-right: media player */}
      <div className="case-cell case-media">
        <MediaCarousel items={project.media} />
      </div>
      {/* breakline across both columns */}
      <hr className="case-divider" />
      {/* below the line: Problem (left) + Outcome (right) */}
      <div className="case-cell case-problem">{block('Problem')}</div>
      <div className="case-cell case-outcome">{block('Outcome')}</div>
    </article>
  </div>
}

function App() {
  const [index, setIndex] = useState(INITIAL_INDEX)
  const [open, setOpen] = useState(false)
  const [sceneReady, setSceneReady] = useState(false)
  const [hideLoader, setHideLoader] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [fastSwitching, setFastSwitching] = useState(false)
  const [settings, setSettings] = useState({ sound: true, colour: '#f7f6f2', rotation: 1 })
  const [spinBoost, setSpinBoost] = useState(0)
  const [zoomCompact, setZoomCompact] = useState(false)
  
  const [zoomMobile, setZoomMobile] = useState(false)
  const [movedOnce, setMovedOnce] = useState(false)
  const [spunOnce, setSpunOnce] = useState(false)

  const settingsWrap = useRef(null)
  const galleryWrap = useRef(null)
  const switchTimes = useRef([])
  const speedCheck = useRef(null)
  const touch = useRef({ x: 0, y: 0, startX: 0, startY: 0, time: 0, active: false, handled: false, onIcon: false })
  const iconTouch = useRef(false)
  const boostTimeout = useRef(null)
  // Timestamp of the last nav triggered from a touch handler. iOS fires a
  // synthesized `click` ~after touchend; if that click lands on a dot/icon it
  // would navigate a second time, so we swallow clicks immediately after a
  // touch-driven action.
  const lastTouchAction = useRef(0)
  const project = PROJECTS[index]
  const finishLoading = useCallback(() => {
    window.setTimeout(() => setSceneReady(true), 420)
    window.setTimeout(() => setHideLoader(true), 1750)
  }, [])
  const sound = useCallback(() => {
    if (!settings.sound) return
    // Use the single globally-unlocked context rather than creating a new one
    // (and racing resume()) on every tap.
    const ctx = sharedAudio.ctx
    if (!ctx) return
    // Only schedule the oscillators once the context is actually running — on
    // iOS a suspended context silently drops anything scheduled during
    // resume(). unlockAudio() coalesces concurrent resume() calls, so rapid
    // taps share one in-flight resume instead of stacking them.
    const emit = () => {
      if (sharedAudio.ctx?.state !== 'running') return
      try {
        const now = ctx.currentTime
        const low = ctx.createOscillator()
        const tap = ctx.createOscillator()
        const master = ctx.createGain()
        const gain = ctx.createGain()
        const tapGain = ctx.createGain()
        low.type = 'sine'
        tap.type = 'triangle'
        low.frequency.setValueAtTime(118, now)
        low.frequency.exponentialRampToValueAtTime(64, now + 0.15)
        tap.frequency.setValueAtTime(205, now)
        tap.frequency.exponentialRampToValueAtTime(92, now + 0.09)
        master.gain.setValueAtTime(0.5, now)
        gain.gain.setValueAtTime(0.32, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17)
        tapGain.gain.setValueAtTime(0.1, now)
        tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
        master.connect(ctx.destination)
        low.connect(gain).connect(master)
        tap.connect(tapGain).connect(master)
        low.start(now)
        tap.start(now)
        low.stop(now + 0.18)
        tap.stop(now + 0.11)
      } catch {}
    }
    if (ctx.state === 'running') emit()
    else unlockAudio().then(emit)
  }, [settings.sound])
  const checkSwitchSpeed = useCallback(() => {
    const now = performance.now()
    switchTimes.current = switchTimes.current.filter(time => now - time < 700)
    setFastSwitching(switchTimes.current.length >= 5)
    if (speedCheck.current) window.clearTimeout(speedCheck.current)
    if (switchTimes.current.length) {
      const fifthMostRecent = switchTimes.current[Math.max(0, switchTimes.current.length - 5)]
      speedCheck.current = window.setTimeout(checkSwitchSpeed, Math.max(1, fifthMostRecent + 701 - now))
    }
  }, [])
  const move = useCallback((step) => {
    switchTimes.current.push(performance.now())
    checkSwitchSpeed()
    setIndex(i => (i + step + PROJECTS.length) % PROJECTS.length)
    setMovedOnce(true)
    sound()
  }, [checkSwitchSpeed, sound])
  // iOS dispatches a synthetic `click` a few ms after `touchend`. When the
  // navigation already handled the tap in the touch handler, that click would
  // fire a second action (extra sound / second page change), so call sites
  // that also run on click check this first.
  const clickFromTouch = useCallback(() => performance.now() - lastTouchAction.current < 500, [])
  // A swipe on the active icon spins it: distance sets the magnitude, direction sets the sign.
  // Repeated swipes in the same direction accumulate, so the spin keeps getting faster up to a top speed.
  const SPIN_TOP_SPEED = 30
  const spinUp = useCallback((impulse) => {
    const magnitude = THREE.MathUtils.clamp(Math.abs(impulse), 0.6, SPIN_TOP_SPEED)
    const sign = Math.sign(impulse || 1)
    setSpinBoost((prev) => {
      // Same direction → add to the existing speed (accumulate); opposite direction → start fresh.
      const accumulated = Math.sign(prev) === sign ? Math.abs(prev) + magnitude : magnitude
      return sign * Math.min(accumulated, SPIN_TOP_SPEED)
    })
    setSpunOnce(true)
    if (boostTimeout.current) window.clearTimeout(boostTimeout.current)
    boostTimeout.current = window.setTimeout(() => setSpinBoost(0), 1200)
  }, [])
  useEffect(() => { const key = e => { if (e.key === 'ArrowLeft') move(-1); if (e.key === 'ArrowRight') move(1); if (e.key === 'Enter') setOpen(true); if (e.key === 'Escape') setOpen(false) }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key) }, [move])
  // Touch gestures:
  //  · tap an icon        → open it (handled by the icon's own click)
  //  · swipe across icon  → spin it; distance = speed, direction = spin direction
  //  · tap left/right half (no swipe) → navigate back / forward
  //  · swipe elsewhere    → does nothing
  useEffect(() => {
    const node = galleryWrap.current
    if (!node) return
    const onTouchStart = (event) => {
      const t = event.touches[0]
      // Touches that begin on any interactive/control element shouldn't navigate.
      const onControl = !!event.target?.closest?.('button, a, .settings, .dots, .mobile-nav, .project-info, .learn, .visit, .cv-download')
      touch.current = { x: t.clientX, y: t.clientY, startX: t.clientX, startY: t.clientY, time: performance.now(), active: true, handled: onControl, onIcon: iconTouch.current && !onControl, dragged: false }
    }
    const onTouchMove = (event) => {
      if (!touch.current.active) return
      const t = event.touches[0]
      const dx = t.clientX - touch.current.startX
      const dy = t.clientY - touch.current.startY
      // Any meaningful drag counts as a swipe, so it won't be treated as a tap later.
      if (Math.abs(dx) > 12 || Math.abs(dy) > 12) touch.current.dragged = true
      if (touch.current.onIcon && Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy)) {
        // Swiping across the icon nudges its spin proportionally to how far you dragged.
        touch.current.handled = true
        spinUp(dx * 0.03)
      }
    }
    const onTouchEnd = (event) => {
      if (!touch.current.active) return
      const wasOnIcon = touch.current.onIcon
      const handled = touch.current.handled
      const dragged = touch.current.dragged
      touch.current.active = false
      iconTouch.current = false
      // Only a plain tap (no drag) outside an icon navigates: left half back, right half forward.
      if (!handled && !dragged && !wasOnIcon) {
        const t = event.changedTouches?.[0]
        const x = t ? t.clientX : touch.current.startX
        lastTouchAction.current = performance.now()
        move(x < window.innerWidth / 2 ? -1 : 1)
      }
    }
    node.addEventListener('touchstart', onTouchStart, { passive: true })
    node.addEventListener('touchmove', onTouchMove, { passive: true })
    node.addEventListener('touchend', onTouchEnd, { passive: true })
    node.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      node.removeEventListener('touchstart', onTouchStart)
      node.removeEventListener('touchmove', onTouchMove)
      node.removeEventListener('touchend', onTouchEnd)
      node.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [move, spinUp])
  // At ~200%+ browser zoom, add a class that shrinks type and controls so the layout stays usable.
  // Below 200% nothing changes. We read zoom from outerWidth/innerWidth (reliable across browsers).
  useEffect(() => {
    const evaluate = () => {
      const outerW = window.outerWidth || window.innerWidth
      const innerW = window.innerWidth || 1
      const zoom = outerW / innerW
      setZoomCompact(zoom >= 1.9)
      // Past ~150% zoom the desktop case-study layout gets cramped, so we drop
      // it to the single-column mobile layout instead of fighting the scale.
      setZoomMobile(zoom >= 1.5)
    }
    evaluate()
    window.addEventListener('resize', evaluate)
    window.visualViewport?.addEventListener('resize', evaluate)
    return () => {
      window.removeEventListener('resize', evaluate)
      window.visualViewport?.removeEventListener('resize', evaluate)
    }
  }, [])
  useEffect(() => {
    const favicon = document.querySelector('link[rel="icon"]')
    if (!favicon) return
    favicon.href = project.favicon
    favicon.type = project.favicon.endsWith('.png') ? 'image/png' : 'image/webp'
  }, [project])
  useEffect(() => () => { if (speedCheck.current) window.clearTimeout(speedCheck.current); if (boostTimeout.current) window.clearTimeout(boostTimeout.current) }, [])
  useEffect(() => {
    if (!settingsOpen) return
    const closeOnOutsideClick = event => {
      if (!settingsWrap.current?.contains(event.target)) setSettingsOpen(false)
    }
    window.addEventListener('pointerdown', closeOnOutsideClick)
    return () => window.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [settingsOpen])

  return <><main className={[zoomCompact && 'zoom-compact', zoomMobile && 'zoom-mobile'].filter(Boolean).join(' ')} style={{ '--page-colour': settings.colour }}>
    <header><a className="wordmark" href="/" aria-label="Kei — home" onClick={e => { e.preventDefault(); setIndex(INITIAL_INDEX) }}><img src="/k-logo.svg" alt="" /></a><div className="header-right"><a className="tutoring-link" href="/tutoring"><span className="tutoring-long">Maths tutoring &amp; predicted papers</span><span className="tutoring-short">Tutoring</span> →</a><div className="settings-wrap" ref={settingsWrap}><button className="menu" aria-label="Open settings" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(v => !v)}>•••</button>{settingsOpen && <section className="settings" aria-label="Display settings"><div className="setting-row"><span>Sound</span><button className={settings.sound ? 'switch on' : 'switch'} aria-pressed={settings.sound} onClick={() => setSettings(s => ({ ...s, sound: !s.sound }))}><i /></button></div><div className="setting-row"><span>Colour</span><div className="swatches">{['#f7f6f2', '#edf2f5', '#f1ece5'].map((colour, i) => <button key={colour} className={settings.colour === colour ? 'swatch selected' : 'swatch'} style={{ background: colour }} aria-label={['Warm', 'Cool', 'Blush'][i]} onClick={() => setSettings(s => ({ ...s, colour }))} />)}</div></div><div className="setting-row"><span>Rotation</span><button className={settings.rotation ? 'switch on' : 'switch'} aria-pressed={!!settings.rotation} onClick={() => setSettings(s => ({ ...s, rotation: s.rotation ? 0 : 1 }))}><i /></button></div></section>}</div></div></header>
    <section className="gallery" aria-label="Project carousel" ref={galleryWrap}>
      <div className="canvas-wrap"><CarouselScene index={index} select={(i, selected) => { if (clickFromTouch()) return; if (selected) setOpen(true); else setIndex(i); sound() }} onReady={finishLoading} settings={settings} boosted={spinBoost} onIconPointerDown={() => { iconTouch.current = true }} /></div>
      <div className="project-info">{fastSwitching ? <h1>Whoa... slow down!</h1> : <><h1>{project.title}</h1><p>{project.note}</p>{project.href ? <a className="learn" href={project.href} target="_blank" rel="noreferrer">Visit GitHub </a> : <button className="learn" onClick={() => setOpen(true)}>{project.pdf ? 'View CV' : 'Explore project'} </button>}</>}</div>
      <div className="dots">{PROJECTS.map((p, i) => <button key={p.title} onClick={() => { if (clickFromTouch()) return; setIndex(i); sound() }} className={i === index ? 'active' : ''} aria-label={`View ${p.title}`} />)}</div>
      {!movedOnce && <div className="mobile-nav" aria-hidden={movedOnce}><button className="mobile-arrow prev" aria-label="Previous project" onClick={() => move(-1)}><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5 8 12l7 7" /></svg></button><button className="mobile-arrow next" aria-label="Next project" onClick={() => move(1)}><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg></button></div>}
      {!spunOnce && <div className="spin-hint" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><polyline points="21 3 21 9 15 9" /></svg></div>}
    </section>
    {open && (project.brief
      ? <CaseStudyModal project={project} onClose={() => setOpen(false)} />
      : <div className="overlay" role="dialog" aria-modal="true" aria-label={`${project.title} details`} onMouseDown={() => setOpen(false)}><article className={project.pdf ? 'cv-modal' : ''} onMouseDown={e => e.stopPropagation()}><>{project.pdf && <a className="cv-download" href={project.pdf} download aria-label="Download Kei CV">↓</a>}<button className="close" onClick={() => setOpen(false)}>Close ×</button></>{project.pdf ? <><h2>{project.title}</h2><img className="cv-preview" src={project.preview} alt="Kei CV" /></> : <><h2>{project.title}</h2><p>{project.details || `${project.note}`}{project.website && <> <a href={project.website} target="_blank" rel="noreferrer">{project.websiteLabel || 'veronitech.co'}</a></>}</p>{project.href && <a className="visit" href={project.href} target="_blank" rel="noreferrer">Visit GitHub ↗</a>}</>}</article></div>)}
  </main>{!hideLoader && <div className={sceneReady ? 'loader leaving' : 'loader'} style={{ background: settings.colour }} role="status" aria-live="polite"><div className="loader-mark" aria-label="Kei" /></div>}</>
}

createRoot(document.getElementById('root')).render(<App />)
