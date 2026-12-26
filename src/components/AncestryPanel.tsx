import { useEffect, useRef, useState } from 'react'
import type { FamilyGraph } from '../shared/messages.ts'

// Keep one node per ID, even when two branches share an ancestor.
// The button list below gives the same relationships to keyboard and screen-reader users.
function FamilyDiagram({ graph, open }: { graph: FamilyGraph; open: (id: number) => void }) {
  const layers = Array.from({ length: 5 }, (_, depth) => graph.nodes.filter(n => n.level === depth))
    .filter(layer => layer.length)
  const width = Math.max(274, ...layers.map(layer => layer.length * 72))
  const height = layers.length * 58
  const points = new Map<number, { x: number; y: number }>()
  layers.forEach((layer, level) => layer.forEach((n,i) => points.set(n.id, {
    x: (i + 0.5) * width / layer.length, y: 26 + level * 58,
  })))
  return (
    <div className="family-diagram" aria-hidden="true">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {graph.nodes.flatMap(node => node.links.map(id => {
          const a = points.get(node.id)!
          const b = points.get(id)
          if (!b) return null
          const mid = (a.y + b.y) / 2
          return <path key={node.id + '-' + id} fill="none" stroke="#598480" strokeWidth={1.5}
            d={`M${a.x} ${a.y} C${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`} />
        }))}
        {graph.nodes.map(({ id, record }) => {
          const { x, y } = points.get(id)!
          const live = record?.died === null
          return (
            <g key={id} transform={`translate(${x} ${y})`}
              onClick={() => { if (record && id !== graph.focus) open(id) }}>
              <rect x={-31} y={-14} width={62} height={28} rx={10}
                fill={live ? '#123d37' : '#1b2733'} stroke={live ? '#66e4c2' : '#8998aa'}
                strokeDasharray={record ? undefined : '3 2'} />
              <text y={4} textAnchor="middle" fill="currentColor">{record ? '#' + id : '?'}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function AncestryPanel({ selected, graph, request, select, tick }: {
  selected: number; graph: FamilyGraph | null; tick: number
  request: (focus: number | null, descendants: boolean) => void
  select: (id: number) => void
}) {
  const [path, setPath] = useState<number[]>([])
  const [down, setDown] = useState(false)
  const focus = path.at(-1) ?? null
  const opener = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    request(focus, down)
  }, [focus, down, request, tick])
  if (focus === null) return (
    <button ref={opener} className="button family-open" onClick={() => setPath([selected])}>
      Explore family of #{selected}
    </button>
  )
  return (
    <section className="inspector lab">
      <h2>Family of #{focus}</h2>
      <div className="groups">
        <button className="button" onClick={() => setDown(!down)}>{down ? 'Show ancestors' : 'Show descendants'}</button>
        <button className="button" disabled={path.length < 2} onClick={() => setPath(path.slice(0,-1))}>Back</button>
        <button className="button" onClick={() => {
          setPath([]); requestAnimationFrame(() => opener.current?.focus())
        }}>Close</button>
      </div>
      {graph?.focus === focus && graph.descendants === down && <>
        <p>{down ? 'Descendants' : 'Ancestors'} · Select an ID to explore that branch.</p>
        <FamilyDiagram graph={graph} open={id => setPath([...path.slice(-31), id])} />
        <div className="family">
          {graph.nodes.map(({ id, record, level, links }) => (
            <div key={id} style={{ marginLeft: level * 12 }}>
              <button className="button" disabled={!record || id === focus}
                onClick={() => setPath([...path.slice(-31), id])}>#{id}</button>
              {record ? <>
                <span>Gen {record.generation} · {record.born}–{record.died ?? 'alive'}</span>
                {record.died === null && <button className="button" onClick={() => select(id)}>Inspect</button>}
                <p>{links.length ? '↳ ' + links.map(x => '#' + x).join(', ') :
                  !down && !record.parents.length ? 'Founder' : 'No retained links'}</p>
              </> : <span>History unavailable</span>}
            </div>
          ))}
        </div>
        {(graph.truncated || graph.limited) && <p>Partial history · showing up to four levels and 64 nodes.</p>}
      </>}
    </section>
  )
}
