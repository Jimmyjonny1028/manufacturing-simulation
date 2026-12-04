import * as THREE from "three"
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js"
import {
  createBoxMesh,
  createCylinderMesh,
  createStandardMaterial,
  type Vec3Tuple,
} from "lib/scene/primitives"
import { formatDb, type Termination } from "./model"

export type FixtureView = "Cutaway" | "Exterior" | "Exploded"

export interface BenchView {
  termination: Termination
  thickness: number
  mode: FixtureView
  marker: number
  trace: number[]
}
type Point = Vec3Tuple

function solid(color: number, metalness = 0, roughness = 0.65) {
  return createStandardMaterial({ color, metalness, roughness })
}

// A partial annulus leaves the front/top quadrant open for inspection.
// Extrusion along local Z becomes the horizontal axis of the air line.
function annulus(
  outer: number,
  inner: number,
  depth: number,
  section: boolean,
) {
  const shape = new THREE.Shape()
  if (section) {
    const start = Math.PI * 0.95,
      end = Math.PI * 2.15
    shape.absarc(0, 0, outer, start, end, false)
    shape.absarc(0, 0, inner, end, start, true)
    shape.closePath()
  } else {
    shape.absarc(0, 0, outer, 0, Math.PI * 2, false)
    const hole = new THREE.Path()
    hole.absarc(0, 0, inner, 0, Math.PI * 2, true)
    shape.holes.push(hole)
  }
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 36,
  })
  geometry.rotateY(Math.PI / 2)
  return geometry
}

function foamMaterial(color: number) {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = "#dadada"
  ctx.fillRect(0, 0, 128, 128)
  let seed = 7
  function rand() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let i = 0; i < 1600; i++) {
    const l = Math.round(65 + rand() * 180)
    ctx.fillStyle = `rgb(${l},${l},${l})`
    ctx.beginPath()
    ctx.arc(rand() * 128, rand() * 128, 0.4 + rand() * 1.6, 0, 2 * Math.PI)
    ctx.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(0.09, 0.09)
  return new THREE.MeshStandardMaterial({
    color,
    map: texture,
    bumpMap: texture,
    bumpScale: 0.18,
    roughness: 1,
  })
}

export function createBench(host: HTMLDivElement, labels: HTMLSpanElement[]) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  host.prepend(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xe9e9df)
  scene.fog = new THREE.FogExp2(0xe9e9df, 0.0006)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = pmrem.fromScene(room)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.65
  room.dispose()
  pmrem.dispose()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1450)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.minZoom = 0.65
  controls.maxZoom = 3.5
  controls.maxPolarAngle = Math.PI * 0.485
  controls.minPolarAngle = 0.12
  controls.zoomSpeed = 0.7
  const target = new THREE.Vector3(-4, 10, 0)
  function reset() {
    controls.target.copy(target)
    camera.position.copy(target).add(new THREE.Vector3(68, 166, 207))
    camera.zoom = 1
    camera.updateProjectionMatrix()
    controls.update()
  }
  const steel = solid(0xa4b0ad, 0.83, 0.31),
    dark = solid(0x202b2b),
    brass = solid(0xd7a54d, 0.8, 0.28)
  const black = solid(0x182123),
    ivory = solid(0xdfdfd2)
  const ground = createBoxMesh({
    size: [1400, 3, 1400],
    material: solid(0xe4e5da),
    position: [0, -2, 0],
  })
  scene.add(ground)
  const grid = new THREE.GridHelper(1200, 120, 0xc3c6ba, 0xd3d5c9)
  grid.position.y = -0.45
  scene.add(grid)
  scene.add(new THREE.HemisphereLight(0xfffbec, 0x9aadaa, 1.5))
  const key = new THREE.DirectionalLight(0xfff3df, 2.4)
  key.position.set(-110, 190, 110)
  key.castShadow = true
  Object.assign(key.shadow.camera, {
    left: -190,
    right: 190,
    top: 155,
    bottom: -155,
    near: 1,
    far: 480,
  })
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.15
  scene.add(key)
  function box(
    parent: THREE.Object3D,
    pos: Point,
    size: Point,
    mat: THREE.Material,
    radius = 0,
  ) {
    const mesh = radius
      ? new THREE.Mesh(new RoundedBoxGeometry(...size, 3, radius), mat)
      : createBoxMesh({ size, material: mat })
    mesh.position.set(...pos)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  function cylinder(
    parent: THREE.Object3D,
    pos: Point,
    r: number,
    length: number,
    mat: THREE.Material,
    sides = 48,
  ) {
    const mesh = createCylinderMesh({
      radiusTopM: r,
      radiusBottomM: r,
      heightM: length,
      material: mat,
      position: pos,
      radialSegments: sides,
    })
    mesh.rotation.z = -Math.PI / 2
    parent.add(mesh)
    return mesh
  }
  function face(
    parent: THREE.Object3D,
    pos: Point,
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ) {
    const canvas = document.createElement("canvas")
    canvas.width = 800
    canvas.height = 480
    const ctx = canvas.getContext("2d")!
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        toneMapped: false,
      }),
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(...pos)
    parent.add(mesh)
    draw(ctx)
    return { ctx, texture }
  }

  const meter = new THREE.Group()
  meter.position.set(-66, 0, 12)
  scene.add(meter)
  box(meter, [0, 5, 0], [100, 10, 61], black, 3.5)
  box(meter, [0, 10.3, 0], [98, 2.2, 59], dark, 2)
  for (const x of [-45, 45])
    for (const z of [-25, 25]) {
      const screw = cylinder(meter, [x, 11.75, z], 1.4, 0.6, steel)
      screw.rotation.z = 0
      box(meter, [x, 12.08, z], [1.5, 0.1, 0.3], dark)
    }
  box(meter, [0, 11.6, 1], [74, 1.2, 44], black, 1.8)
  const lcd = face(meter, [0, 12.23, 1], 71, 41, (ctx) =>
    ctx.clearRect(0, 0, 800, 480),
  )
  face(meter, [0, 11.55, -25], 72, 6, (ctx) => {
    ctx.fillStyle = "#efefde"
    ctx.font = "bold 164px sans-serif"
    ctx.fillText("NanoVNA", 35, 330, 700)
  })
  face(meter, [-43, 11.65, -2], 9, 32, (ctx) => {
    ctx.fillStyle = "#dddccf"
    ctx.font = "bold 127px monospace"
    ctx.fillText("CH0", 85, 100)
    ctx.fillText("CH1", 85, 455)
  })
  for (const z of [-15, 16]) {
    cylinder(meter, [-51, 6, z], 4.4, 4, brass, 6)
    cylinder(meter, [-55, 6, z], 3.1, 5.5, brass)
    cylinder(meter, [-58, 6, z], 2.05, 0.5, ivory)
    cylinder(meter, [-58.4, 6, z], 0.6, 0.6, brass)
  }
  cylinder(meter, [-60, 6, -15], 4.5, 8, brass, 6)
  cylinder(meter, [-66, 6, -15], 3, 6, black)
  const axisY = 25,
    axisZ = -16,
    planeX = 24
  const path = new THREE.CatmullRomCurve3(
    [
      [-134, 6, -3],
      [-141, 5, -5],
      [-146, 3, -18],
      [-138, 2, -34],
      [-108, 2, -40],
      [-67, 2, -39],
      [-44, 4, -29],
      [-31, 16, -18],
      [-26, 25, -16],
      [-13, 25, -16],
    ].map((p) => new THREE.Vector3(...(p as Point))),
  )
  const cable = new THREE.Mesh(
    new THREE.TubeGeometry(path, 100, 1.6, 12, false),
    black,
  )
  cable.castShadow = true
  scene.add(cable)
  // Adapter stays in place when swapping standards and the removable holder.
  box(scene, [8, 2, axisZ], [32, 4, 48], dark, 1.5)
  box(scene, [9, 10, axisZ], [13, 15, 22], steel, 1)
  cylinder(scene, [-11, axisY, axisZ], 4.1, 9, brass, 6)
  cylinder(scene, [-2, axisY, axisZ], 7.5, 10, steel)
  cylinder(scene, [9, axisY, axisZ], 13, 13, steel)
  cylinder(scene, [19, axisY, axisZ], 21.5, 10, steel)
  cylinder(scene, [planeX + 0.12, axisY, axisZ], 19.5, 0.24, ivory)
  cylinder(scene, [planeX + 0.4, axisY, axisZ], 8.5, 0.65, brass)
  const carriage = new THREE.Group()
  scene.add(carriage)
  const holder = new THREE.Group()
  carriage.add(holder)
  function sleeve(
    r: number,
    bore: number,
    material: THREE.Material,
    section: boolean,
  ) {
    const mesh = new THREE.Mesh(annulus(r, bore, 1, section), material)
    mesh.position.set(planeX, axisY, axisZ)
    mesh.castShadow = true
    mesh.receiveShadow = true
    holder.add(mesh)
    return mesh
  }
  const sleeves = [
    sleeve(21.5, 19.5, steel, true),
    sleeve(21.5, 19.5, steel, false),
  ]
  const plainFoam = foamMaterial(0xddcdb5),
    graphiteFoam = foamMaterial(0x424b4b)
  const rings = [
    sleeve(19.5, 8.5, graphiteFoam, true),
    sleeve(19.5, 8.5, graphiteFoam, false),
  ]
  const rod = cylinder(carriage, [0, axisY, axisZ], 8.5, 1, brass)
  const cap = cylinder(carriage, [0, axisY, axisZ], 22.3, 3.8, steel)
  const rear = cylinder(carriage, [0, axisY, axisZ], 16.3, 2, steel)
  const standard = new THREE.Group()
  scene.add(standard)
  const standardBody = cylinder(
    standard,
    [planeX + 4.5, axisY, axisZ],
    21.5,
    9,
    brass,
    12,
  )
  const standardEnd = cylinder(
    standard,
    [planeX + 10.5, axisY, axisZ],
    12,
    5,
    dark,
  )

  // An uncompressed spare cut from the same foam illustrates the annular specimen.
  const spare = new THREE.Mesh(annulus(19.5, 8.5, 8, false), graphiteFoam)
  spare.rotation.z = Math.PI / 2
  spare.position.set(55, 0, 36)
  spare.castShadow = true
  spare.receiveShadow = true
  scene.add(spare)
  const anchors = [
    new THREE.Vector3(-124, 8, -2),
    new THREE.Vector3(24, 46, -16),
    new THREE.Vector3(55, 9, 36),
    new THREE.Vector3(),
  ]
  let last: BenchView | undefined
  let separation = 0
  let frame = 0
  function drawScreen(view: BenchView) {
    const ctx = lcd.ctx
    ctx.fillStyle = "#0d1c20"
    ctx.fillRect(0, 0, 800, 480)
    ctx.fillStyle = "#efe454"
    ctx.font = "bold 37px monospace"
    ctx.fillText("CH0  S11  LOGMAG", 20, 48)
    ctx.fillStyle = "#c4dad6"
    ctx.font = "28px monospace"
    ctx.fillText(
      view.marker + " MHz    " + formatDb(view.trace[view.marker - 30]) + " dB",
      20,
      92,
    )
    const top = 128,
      bottom = 403
    ctx.strokeStyle = "#365054"
    ctx.lineWidth = 2
    for (let i = 0; i <= 8; i++) {
      const x = 25 + i * 94
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x, bottom)
      ctx.stroke()
    }
    for (let i = 0; i <= 5; i++) {
      const y = top + i * 55
      ctx.beginPath()
      ctx.moveTo(25, y)
      ctx.lineTo(778, y)
      ctx.stroke()
    }
    const floor = Math.min(-0.01, ...view.trace.filter(Number.isFinite)) * 1.15
    ctx.strokeStyle = "#f4da47"
    ctx.lineWidth = 6
    ctx.beginPath()
    view.trace.forEach((db, i) => {
      const y = Number.isFinite(db)
        ? top + 5 + ((bottom - top - 10) * db) / floor
        : bottom
      if (i === 0) ctx.moveTo(25, y)
      else ctx.lineTo(25 + (750 * i) / 120, y)
    })
    ctx.stroke()
    ctx.fillStyle = "#c4dad6"
    ctx.font = "28px monospace"
    ctx.fillText("30 MHz", 22, 453)
    ctx.fillText("150 MHz", 640, 453)
    lcd.texture.needsUpdate = true
  }
  function render() {
    renderer.render(scene, camera)
    for (const [i, element] of labels.entries()) {
      const projected = anchors[i].clone().project(camera)
      const x = (projected.x * 0.5 + 0.5) * host.clientWidth,
        y = (0.5 - projected.y * 0.5) * host.clientHeight
      element.style.left = x + "px"
      element.style.top = y + "px"
      element.style.visibility =
        x < 45 ||
        x > host.clientWidth - 45 ||
        y < 35 ||
        y > host.clientHeight - 20
          ? "hidden"
          : "visible"
    }
  }
  function update(view: BenchView) {
    const calibration = ["open", "short", "load"].includes(view.termination)
    const sample = ["plain", "graphiteA", "graphiteB"].includes(
      view.termination,
    )
    carriage.visible = !calibration
    standard.visible = calibration && view.termination !== "open"
    standardBody.material = view.termination === "short" ? brass : steel
    standardEnd.material = view.termination === "load" ? black : brass
    for (let i = 0; i < 2; i++) {
      const show = i === (view.mode === "Exterior" ? 1 : 0)
      sleeves[i].visible = show
      sleeves[i].scale.x = view.thickness
      rings[i].visible = sample && i === (view.mode === "Cutaway" ? 0 : 1)
      if (last?.thickness !== view.thickness) {
        rings[i].geometry.dispose()
        rings[i].geometry = annulus(19.5, 8.5, view.thickness, i === 0)
      }
      rings[i].material =
        view.termination === "plain" ? plainFoam : graphiteFoam
    }
    // CylinderGeometry's local Y becomes world X after rotation.
    rod.scale.y = view.thickness
    rod.position.x = planeX + view.thickness / 2
    const end = view.mode === "Exploded" && !calibration ? 1 : 0
    const animate =
      last &&
      last.mode !== view.mode &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const start = separation
    const startTime = performance.now()
    cancelAnimationFrame(frame)
    function positionParts(now: number) {
      const t = animate ? Math.min(1, (now - startTime) / 320) : 1
      separation = start + (end - start) * (t * t * (3 - 2 * t))
      // Clear the end of the rod before the ring and cap are fully separated.
      const shift = separation * (view.thickness + 8)
      for (const ring of rings) ring.position.x = planeX + shift
      cap.position.x = planeX + view.thickness + 1.9 + shift + separation * 18
      rear.position.x = cap.position.x + 2.9
      anchors[3].set(cap.position.x + 2, axisY + 20, axisZ)
      if (view.mode === "Exploded" && sample)
        anchors[2].set(planeX + shift + view.thickness / 2, axisY + 19.5, axisZ)
      else anchors[2].set(55, 9, 36)
      render()
      if (t < 1) frame = requestAnimationFrame(positionParts)
    }
    drawScreen(view)
    const reframe =
      last?.thickness !== view.thickness || last?.mode !== view.mode
    last = view
    if (reframe) resize()
    positionParts(startTime)
  }
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    const aspect = w / h
    const allowance =
      last?.mode === "Exploded" ? Math.max(0, last.thickness - 28) * 2.5 : 0
    const width = Math.max(306 + allowance, 139 * aspect)
    camera.left = -width / 2
    camera.right = width / 2
    camera.top = width / aspect / 2
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    render()
  }
  controls.addEventListener("change", render)
  reset()
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  return {
    update,
    reset: () => {
      reset()
      if (last) render()
    },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      const mats = new Set<THREE.Material>([
        steel,
        dark,
        brass,
        black,
        ivory,
        plainFoam,
        graphiteFoam,
      ])
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose()
          for (const m of [obj.material].flat()) mats.add(m)
        }
      })
      const textures = new Set<THREE.Texture>()
      for (const m of mats) {
        for (const value of Object.values(m))
          if (value instanceof THREE.Texture) textures.add(value)
        m.dispose()
      }
      for (const t of textures) t.dispose()
      environment.dispose()
      key.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
