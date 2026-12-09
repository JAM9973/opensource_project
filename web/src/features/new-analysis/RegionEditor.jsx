import { useRef, useState } from 'react'
import { centroid, nextTableId } from './regions.js'
import './regionEditor.css'

const toPoints = (points) => points.map(([x, y]) => `${x},${y}`).join(' ')

/**
 * 영상 프레임 위에서 테이블 영역(다각형)을 편집한다. 좌표는 영상 원본 픽셀 기준.
 * - 영역 클릭: 선택 / 영역 드래그: 이동
 * - 꼭짓점 드래그: 수정 / 변 가운데 점 드래그: 꼭짓점 추가 / 꼭짓점 우클릭: 삭제
 */
export default function RegionEditor({ image, width, height, tables, onChange, disabled = false }) {
  const svgRef = useRef(null)
  const drag = useRef(null)
  const [selected, setSelected] = useState(null)
  const [draft, setDraft] = useState(null)
  const [cursor, setCursor] = useState(null)
  const [history, setHistory] = useState([])
  const handle = Math.max(width, height) / 110
  const current = selected !== null && selected < tables.length ? selected : null

  const remember = () => setHistory((h) => [...h.slice(-49), tables])
  const commit = (next) => {
    remember()
    onChange(next)
  }

  const toImage = (event) => {
    const svg = svgRef.current
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const p = point.matrixTransform(svg.getScreenCTM().inverse())
    return [Math.min(Math.max(p.x, 0), width - 1), Math.min(Math.max(p.y, 0), height - 1)]
  }

  const startDrag = (event, info) => {
    event.stopPropagation()
    if (disabled || draft || event.button !== 0) return
    svgRef.current.setPointerCapture(event.pointerId)
    drag.current = { ...info, start: toImage(event), moved: false }
  }

  const replacePoints = (index, points) => onChange(tables.map((t, i) => (i === index ? { ...t, points } : t)))

  const onPointerMove = (event) => {
    if (draft) return setCursor(toImage(event))
    const d = drag.current
    if (!d) return
    const [x, y] = toImage(event)
    if (!d.moved) {
      d.moved = true
      remember()
    }
    if (d.vertex !== undefined) {
      replacePoints(d.table, d.original.map((p, j) => (j === d.vertex ? [x, y] : p)))
    } else {
      // 영역 전체 이동: 화면 밖으로 나가지 않도록 이동량을 제한한다.
      const xs = d.original.map((p) => p[0])
      const ys = d.original.map((p) => p[1])
      const dx = Math.min(Math.max(x - d.start[0], -Math.min(...xs)), width - 1 - Math.max(...xs))
      const dy = Math.min(Math.max(y - d.start[1], -Math.min(...ys)), height - 1 - Math.max(...ys))
      replacePoints(d.table, d.original.map(([px, py]) => [px + dx, py + dy]))
    }
  }

  const onPointerUp = () => {
    drag.current = null
  }

  const finishDraft = (points = draft) => {
    if (!points || points.length < 3) return
    commit([...tables, { table_id: nextTableId(tables), points }])
    setSelected(tables.length)
    setDraft(null)
    setCursor(null)
  }

  const onBackground = (event) => {
    if (disabled || event.button !== 0) return
    if (!draft) return setSelected(null)
    const p = toImage(event)
    const first = draft[0]
    if (draft.length >= 3 && Math.hypot(p[0] - first[0], p[1] - first[1]) <= handle * 1.5) return finishDraft()
    setDraft([...draft, p])
  }

  const removeSelected = () => {
    if (current === null) return
    commit(tables.filter((_, i) => i !== current))
    setSelected(null)
  }

  const undo = () => {
    if (!history.length) return
    onChange(history[history.length - 1])
    setHistory((h) => h.slice(0, -1))
    setSelected(null)
  }

  const cancelDraft = () => {
    setDraft(null)
    setCursor(null)
  }

  const onKeyDown = (event) => {
    if (event.target.tagName === 'INPUT') return
    if (event.key === 'Escape') cancelDraft()
    else if (event.key === 'Enter' && draft) finishDraft()
    else if ((event.key === 'Delete' || event.key === 'Backspace') && !draft) removeSelected()
    else if (event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey)) undo()
    else return
    event.preventDefault()
  }

  const rename = (index, value) => onChange(tables.map((t, i) => (i === index ? { ...t, table_id: value } : t)))

  return (
    <div className="re" tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="re-toolbar">
        {draft ? (
          <>
            <span className="hint">화면을 클릭해 꼭짓점을 찍으세요 · {draft.length}개 (첫 점을 다시 누르거나 Enter로 완료)</span>
            <button type="button" className="button" disabled={draft.length < 3} onClick={() => finishDraft()}>완료</button>
            <button type="button" className="button-secondary" onClick={cancelDraft}>취소</button>
          </>
        ) : (
          <>
            <button type="button" className="button-secondary" disabled={disabled} onClick={() => { setDraft([]); setSelected(null) }}>+ 영역 추가</button>
            <button type="button" className="button-secondary" disabled={disabled || current === null} onClick={removeSelected}>선택 삭제</button>
            <button type="button" className="button-secondary" disabled={disabled || !history.length} onClick={undo}>되돌리기</button>
          </>
        )}
      </div>

      <svg
        ref={svgRef}
        className={`re-stage${draft ? ' is-drawing' : ''}`}
        viewBox={`0 0 ${width} ${height}`}
        style={{ aspectRatio: `${width} / ${height}` }}
        onPointerDown={onBackground}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setCursor(null)}
      >
        <image href={image} width={width} height={height} />
        {tables.map((t, i) => {
          const [cx, cy] = centroid(t.points)
          return (
            <g key={i}>
              <polygon
                points={toPoints(t.points)}
                className={`re-poly${i === current ? ' is-selected' : ''}`}
                onPointerDown={(e) => {
                  if (draft) return
                  setSelected(i)
                  startDrag(e, { table: i, original: t.points })
                }}
              />
              <text x={cx} y={cy} fontSize={handle * 2.2} className="re-label">{t.table_id}</text>
            </g>
          )
        })}

        {current !== null && !draft && (
          <g>
            {tables[current].points.map((p, j, all) => {
              const q = all[(j + 1) % all.length]
              return (
                <circle
                  key={`m${j}`}
                  className="re-mid"
                  cx={(p[0] + q[0]) / 2}
                  cy={(p[1] + q[1]) / 2}
                  r={handle * 0.6}
                  onPointerDown={(e) => {
                    const points = [...all.slice(0, j + 1), [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], ...all.slice(j + 1)]
                    startDrag(e, { table: current, vertex: j + 1, original: points })
                  }}
                />
              )
            })}
            {tables[current].points.map((p, j, all) => (
              <circle
                key={`v${j}`}
                className="re-vertex"
                cx={p[0]}
                cy={p[1]}
                r={handle}
                onPointerDown={(e) => startDrag(e, { table: current, vertex: j, original: all })}
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (!disabled && all.length > 3) commit(tables.map((t, i) => (i === current ? { ...t, points: all.filter((_, k) => k !== j) } : t)))
                }}
              />
            ))}
          </g>
        )}

        {draft && (
          <g pointerEvents="none">
            <polyline points={toPoints(cursor ? [...draft, cursor] : draft)} className="re-draft" />
            {draft.map((p, j) => (
              <circle key={j} cx={p[0]} cy={p[1]} r={handle * (j === 0 && draft.length >= 3 ? 1.3 : 0.8)} className="re-vertex" />
            ))}
          </g>
        )}
      </svg>

      <p className="hint">
        영역 드래그: 이동 · 꼭짓점 드래그: 수정 · 변 가운데 점 드래그: 꼭짓점 추가 · 꼭짓점 우클릭: 삭제 · Delete: 영역 삭제 · Ctrl+Z: 되돌리기
      </p>

      {tables.length > 0 && (
        <div className="re-list">
          {tables.map((t, i) => (
            <label key={i} className={`re-item${i === current ? ' is-selected' : ''}`} onFocus={() => setSelected(i)}>
              <span className="hint">영역 {i + 1}</span>
              <input
                type="text"
                value={t.table_id}
                maxLength={80}
                disabled={disabled}
                onFocus={remember}
                onChange={(e) => rename(i, e.target.value)}
                aria-label={`영역 ${i + 1} 이름`}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
