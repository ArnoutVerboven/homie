/**
 * The interactive 3D twin: rooms as transparent "waymarker" volumes with edges, electrical
 * components as solid, colour-coded markers, circuits as dashed schematic routes from the panel,
 * fault pins. Clicking selects a component; in report mode a click on a room drops a pin.
 */
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { Edges, Html, Line, OrbitControls } from '@react-three/drei'
import { useMemo, useRef, type ComponentRef, type RefObject } from 'react'
import * as THREE from 'three'
import { useApp } from '@/app/store'
import { absolute, circuitHealth, indexSite, schematicRoute } from '@/domain/topology'
import type { Component, ComponentKind, Health, Room, Vec3 } from '@/domain/model'

type OrbitControlsImpl = ComponentRef<typeof OrbitControls>

/** Plan (x, y, z-up) → three.js (x, y-up, z). */
const T = (p: Vec3): [number, number, number] => [p.x, p.z, p.y]

const HEALTH_COLOR: Record<Health, string> = { ok: '#3ddc97', warning: '#ffb020', fault: '#ff4d4f', unknown: '#8a94a6' }

const KIND_COLOR: Partial<Record<ComponentKind, string>> = {
  panel: '#f97316',
  main_switch: '#f97316',
  rcd: '#fb923c',
  breaker: '#fdba74',
  rcbo: '#fdba74',
  surge_protector: '#fdba74',
  meter: '#22d3ee',
  grid_connection: '#22d3ee',
  earth_electrode: '#a3e635',
  socket: '#60a5fa',
  switch: '#e5e7eb',
  light: '#fde047',
  fixed_appliance: '#c084fc',
  pv_inverter: '#34d399',
  ev_charger: '#34d399',
  battery: '#34d399',
  heat_pump: '#34d399',
}

const ROOM_TINT: Partial<Record<Room['kind'], string>> = { bathroom: '#38bdf8', toilet: '#38bdf8', kitchen: '#f472b6', technical: '#f97316' }

function RoomVolume({ room, elevation, height, onPick }: { room: Room; elevation: number; height: number; onPick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape(room.polygon.map(([x, y]) => new THREE.Vector2(x, -y)))
    const g = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    return g
  }, [room.polygon, height])
  const tint = ROOM_TINT[room.kind] ?? '#94a3b8'
  const [cx, cy] = room.polygon.reduce(([a, b], [x, y]) => [a + x / room.polygon.length, b + y / room.polygon.length], [0, 0])
  return (
    <group position={[0, elevation, 0]}>
      <mesh geometry={geometry} onClick={onPick}>
        <meshStandardMaterial color={tint} transparent opacity={0.05} depthWrite={false} side={THREE.DoubleSide} />
        <Edges color={tint} transparent opacity={0.45} />
      </mesh>
      <Html position={[cx, 0.02, cy]} center style={{ pointerEvents: 'none' }}>
        <span className="room-label">{room.name}</span>
      </Html>
    </group>
  )
}

function Marker({ c, pos, selected, focused }: { c: Component; pos: [number, number, number]; selected: boolean; focused: boolean }) {
  const select = useApp((s) => s.select)
  const ref = useRef<THREE.Mesh>(null)
  const issue = c.health === 'warning' || c.health === 'fault'
  useFrame(({ clock }) => {
    if (ref.current && (issue || focused)) ref.current.scale.setScalar(1 + 0.25 * Math.sin(clock.elapsedTime * 4) ** 2)
  })
  const color = issue ? HEALTH_COLOR[c.health] : (KIND_COLOR[c.kind] ?? '#cbd5e1')
  const size = c.kind === 'panel' ? [0.5, 0.75, 0.14] : c.kind === 'fixed_appliance' || c.kind === 'pv_inverter' ? [0.35, 0.35, 0.35] : null
  return (
    <group position={pos}>
      <mesh
        ref={ref}
        onClick={(e) => {
          e.stopPropagation()
          select(c.id)
        }}
      >
        {size ? <boxGeometry args={size as [number, number, number]} /> : <sphereGeometry args={[c.kind === 'breaker' || c.kind === 'rcd' ? 0.035 : 0.07, 16, 16]} />}
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={selected || focused ? 1.2 : issue ? 0.8 : 0.35}
          transparent={c.kind === 'panel'}
          opacity={c.kind === 'panel' ? 0.55 : 1}
        />
      </mesh>
      {(selected || focused) && (
        <Html position={[0, 0.18, 0]} center style={{ pointerEvents: 'none' }}>
          <span className="marker-label">{c.label}</span>
        </Html>
      )}
    </group>
  )
}

function CameraRig({ controls, target }: { controls: RefObject<OrbitControlsImpl | null>; target: THREE.Vector3 | null }) {
  useFrame(() => {
    if (controls.current && target) {
      controls.current.target.lerp(target, 0.08)
      controls.current.update()
    }
  })
  return null
}

export function SiteViewer() {
  const { site, selectedId, focus, hiddenLevels, showCircuits, faults, mode, draftPin, setDraftPin, select, placing, moving, tapPlan } = useApp()
  const idx = useMemo(() => indexSite(site), [site])
  const controls = useRef<OrbitControlsImpl>(null)
  const visible = (levelId: string) => !hiddenLevels.includes(levelId)
  const selected = selectedId ? idx.byId.get(selectedId) : undefined
  const activeCircuit = selected?.circuitId ?? (selectedId && idx.circuitById.has(selectedId) ? selectedId : undefined)

  const focusTarget = useMemo(() => {
    const ids = focus?.ids ?? (selectedId ? [selectedId] : [])
    const pts = ids.map((id) => idx.byId.get(id)).filter((c): c is Component => !!c).map((c) => T(absolute(c, idx)))
    if (!pts.length) return null
    const v = new THREE.Vector3()
    pts.forEach((p) => v.add(new THREE.Vector3(...p)))
    return v.divideScalar(pts.length)
  }, [focus, selectedId, idx])

  const pick = (levelId: string, elevation: number) => (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8) return // that was an orbit drag, not a tap
    if (mode === 'edit' && (placing || moving)) {
      e.stopPropagation()
      tapPlan(levelId, { x: e.point.x, y: e.point.z })
      return
    }
    if (mode !== 'report') return
    e.stopPropagation()
    setDraftPin({ x: e.point.x, y: e.point.z, z: Math.max(0, e.point.y - elevation), levelId })
  }

  const levelElevation = (id: string) => idx.levelElevation.get(id) ?? 0

  return (
    <Canvas
      camera={{ position: [12, 11, 16], fov: 45 }}
      onPointerMissed={() => !placing && !moving && select(null)}
      style={{ cursor: placing || moving ? 'crosshair' : undefined }}
    >
      <color attach="background" args={['#0b1220']} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[10, 20, 10]} intensity={0.8} />
      <gridHelper args={[30, 30, '#1e293b', '#111a2e']} position={[3, -0.01, 5]} />

      {site.levels.filter((l) => visible(l.id)).map((l) =>
        site.rooms
          .filter((r) => r.levelId === l.id)
          .map((r) => <RoomVolume key={r.id} room={r} elevation={l.elevation} height={l.height} onPick={pick(l.id, l.elevation)} />),
      )}

      {site.components
        .filter((c) => visible(c.levelId))
        .map((c) => (
          <Marker key={c.id} c={c} pos={T(absolute(c, idx))} selected={c.id === selectedId} focused={!!focus?.ids.includes(c.id)} />
        ))}

      {showCircuits &&
        site.circuits.map((k, i) => {
          const health = circuitHealth(site, k, idx)
          const active = k.id === activeCircuit
          const color = health === 'warning' || health === 'fault' ? HEALTH_COLOR[health] : `hsl(${(i * 47) % 360} 70% 60%)`
          return schematicRoute(site, k, idx)
            .filter((leg) => leg.every((p) => site.levels.some((l) => visible(l.id) && p.z >= l.elevation - 0.5)))
            .map((leg, j) => (
              <Line
                key={`${k.id}-${j}`}
                points={leg.map(T)}
                color={color}
                lineWidth={active ? 3 : 1}
                dashed={k.routeConfidence === 'inferred'}
                dashSize={0.15}
                gapSize={0.1}
                transparent
                opacity={activeCircuit && !active ? 0.15 : 0.8}
              />
            ))
        })}

      {[...faults.flatMap((f) => (f.position ? [{ id: f.id, p: f.position }] : [])), ...(draftPin ? [{ id: 'draft', p: draftPin }] : [])].map(({ id, p }) => (
        <mesh key={id} position={T({ ...p, z: p.z + levelElevation(p.levelId) + 0.35 })} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.12, 0.4, 16]} />
          <meshStandardMaterial color="#ff4d4f" emissive="#ff4d4f" emissiveIntensity={0.8} />
        </mesh>
      ))}

      <OrbitControls ref={controls} makeDefault target={[3, 2, 5]} maxPolarAngle={Math.PI / 2.05} />
      <CameraRig controls={controls} target={focusTarget} />
    </Canvas>
  )
}
