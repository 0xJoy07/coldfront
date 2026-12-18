import { useEffect, useRef } from 'react'
import { DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera, RepeatWrapping, Scene, TextureLoader, WebGLRenderer } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { useReducedMotion, type MotionValue } from 'framer-motion'

export default function BlanketStack({ progress }: { progress: MotionValue<number> }) {
  const reduce = useReducedMotion()
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current!
    if (!el.getContext('webgl2', { alpha: true, antialias: true })) {
      el.style.background = 'url(/models/wool.jpg) center/cover'
      el.style.borderRadius = '2rem'
      el.style.cursor = 'default'
      return
    }
    const renderer = new WebGLRenderer({ canvas: el, alpha: true, antialias: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    const scene = new Scene()
    const camera = new OrthographicCamera(-2.35, 2.35, 1.76, -1.76, .1, 30)
    camera.position.set(4, 4, 7)
    camera.lookAt(0,0,0)
    const stack = new Group()
    scene.add(stack)
    const light = new DirectionalLight(0xfffaff, 2.1)
    light.position.set(-4,6,3)
    scene.add(light, new HemisphereLight(0xf4faff, 0x969ebd, 1.85))
    const draw = () => renderer.render(scene, camera)
    const resize = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientHeight, false)
      draw()
    })
    resize.observe(el)

    let disposed = false
    // Wool Boucle, Poly Haven (CC0) https://polyhaven.com/a/wool_boucle
    const wool = new TextureLoader().load('/models/wool.jpg', () => {
      if (disposed) return
      draw()

    })
    wool.wrapS = wool.wrapT = RepeatWrapping
    wool.repeat.set(.72, .5)
    wool.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    const fold = new RoundedBoxGeometry(3.2, .18, 2.2, 5, .09)
    const positions = fold.attributes.position
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), z = positions.getZ(i)
      positions.setY(i, positions.getY(i) + .025*Math.sin(4*x+z) + .014*Math.cos(7*z-x))
    }
    fold.computeVertexNormals()
    const materials = [0x385992, 0xeee5d3, 0x93bde0].map((color, index) => {
      const material = new MeshStandardMaterial({ color, map: wool, bumpMap: wool, bumpScale: .16, roughness: 1 })
      const blanket = new Group()
      blanket.rotation.y = [-.08,.13,-.17][index]

      for (let layer = -1; layer <= 1; layer++) {
        const sheet = new Mesh(fold, material)
        sheet.position.set(layer*.018, layer*.174, layer === 0 ? .045 : 0)
        blanket.add(sheet)
      }
      stack.add(blanket)
      return material
    })
    function position(value: number) {
      const t = reduce ? 0 : value - .5
      stack.rotation.y = t * .85
      stack.position.y = t * .24
      stack.children.forEach((blanket, index) => {
        blanket.position.x = (index - 1) * t * .34
        blanket.position.y = (index - 1) * (.536 + .16 * Math.cos(t * Math.PI))
      })
      draw()
    }
    position(progress.get())
    const unsubscribe = reduce ? undefined : progress.on("change", position)
    return () => {
      disposed = true
      resize.disconnect()
      unsubscribe?.()
      fold.dispose()
      materials.forEach(m => m.dispose())
      wool.dispose()
      renderer.dispose()
    }
  }, [progress, reduce])
  return <div className="relative">
    <div className="absolute inset-x-[16%] bottom-[14%] h-[16%] rounded-[50%] bg-blue-950/25 blur-xl" />
    <canvas ref={canvas} aria-hidden className="relative aspect-4/3 w-full pointer-events-none"/>
    
  </div>
}


