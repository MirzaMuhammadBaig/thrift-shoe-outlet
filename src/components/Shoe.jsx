import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { finishes } from '../content'
import { useShoe } from '../shoe/model'

// The real shoe model. Origin sits on the ground under the middle of the shoe, toe toward +x.
export function Shoe({ finish = 'street', castShadow = true, ...props }) {
  const shoe = useShoe()
  return (
    <group {...props}>
      {shoe.parts.map((part, i) => (
        <mesh key={i} geometry={part.geometry} material={part.materials[finish] || part.materials.street} castShadow={castShadow} />
      ))}
    </group>
  )
}

function StockBatch({ geometry, material, items, scale }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const mesh = ref.current
    const dummy = new THREE.Object3D()
    items.forEach((it, i) => {
      dummy.position.set(it.p[0], it.p[1], it.p[2])
      dummy.rotation.set(0, it.r, 0)
      dummy.scale.setScalar(scale)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [items, scale])
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} />
}

// Shelf stock: the same model, instanced once per finish.
export function ShoeStock({ items, scale }) {
  const shoe = useShoe()
  const groups = useMemo(() => {
    const out = finishes.map((f) => ({ id: f.id, items: [] }))
    items.forEach((it, i) => out[(i * 5 + (i >> 2)) % out.length].items.push(it))
    return out.filter((g) => g.items.length)
  }, [items])
  // Shelf pairs sit deep in the room, so unlike the hero shoe they take scene fog.
  const materials = useMemo(() => {
    const map = {}
    for (const part of shoe.parts) for (const f of finishes) (map[f.id] ||= []).push(Object.assign(part.materials[f.id].clone(), { fog: true }))
    return map
  }, [shoe])
  return (
    <group>
      {groups.map((g) =>
        shoe.parts.map((part, i) => (
          <StockBatch key={`${g.id}-${i}`} geometry={part.geometry} material={materials[g.id][i]} items={g.items} scale={scale} />
        )),
      )}
    </group>
  )
}
