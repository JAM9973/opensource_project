/** 테이블 영역 편집용 도우미. 좌표는 모두 영상 원본 픽셀 기준이다. */

export function polygonArea(points) {
  let sum = 0
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[(i + 1) % points.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2
}

export function centroid(points) {
  const n = points.length || 1
  return points.reduce(([sx, sy], [x, y]) => [sx + x / n, sy + y / n], [0, 0])
}

export function nextTableId(tables) {
  const used = new Set(tables.map((t) => t.table_id))
  let i = 1
  while (used.has(`T${i}`)) i += 1
  return `T${i}`
}

/** 서버 검증(backend/main.py validate_tables, analyze)과 같은 조건. 문제가 없으면 null. */
export function regionError(tables, width, height) {
  if (!tables.length) return '영역을 1개 이상 만들어야 합니다.'
  if (tables.length > 100) return '영역은 100개까지 만들 수 있습니다.'
  const ids = new Set()
  for (const t of tables) {
    const id = t.table_id.trim()
    if (!id) return '이름이 비어 있는 영역이 있습니다.'
    if (id.length > 80) return `${id.slice(0, 20)}…: 이름은 80자 이하여야 합니다.`
    if (ids.has(id)) return `영역 이름 ${id}이(가) 중복됩니다.`
    ids.add(id)
    if (t.points.length < 3) return `${id}: 꼭짓점이 3개 이상 필요합니다.`
    if (polygonArea(t.points) < 2) return `${id}: 영역 넓이가 너무 작습니다.`
    if (t.points.some(([x, y]) => x < 0 || y < 0 || x >= width || y >= height)) return `${id}: 영역이 화면 밖으로 나갔습니다.`
  }
  return null
}

export function cleanTables(tables) {
  return tables.map((t) => ({
    table_id: t.table_id.trim(),
    points: t.points.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]),
  }))
}

/** 영상 첫 프레임을 브라우저에서 이미지로 뽑는다. 서버 업로드 없이 바로 그릴 수 있게 한다. */
export function extractFirstFrame(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    const finish = (fn, value) => {
      video.onloadeddata = video.onerror = null
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
      fn(value)
    }
    const unsupported = new Error('브라우저에서 이 영상 형식을 열 수 없습니다. "테이블 자동 찾기"를 사용하세요.')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.onerror = () => finish(reject, unsupported)
    video.onloadeddata = () => {
      const { videoWidth: width, videoHeight: height } = video
      if (!width || !height) return finish(reject, unsupported)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').drawImage(video, 0, 0, width, height)
      finish(resolve, { image: canvas.toDataURL('image/jpeg', 0.9), width, height })
    }
    video.src = url
  })
}

/** 편집 상태 → 다른 영상에도 다시 쓸 수 있는 카메라 프로필(JSON). 서버 make_profile 형식과 같다. */
export function toProfile(regions) {
  const base = regions.profile ?? { version: 1, time_basis: 'video_seconds', source: 'manual' }
  return {
    ...base,
    width: regions.width,
    height: regions.height,
    reference_image: regions.image.replace(/^data:image\/\w+;base64,/, ''),
    tables: cleanTables(regions.tables),
    reviewed: true,
  }
}

/** 서버가 돌려준 프로필 또는 불러온 프로필 JSON → 편집 상태 */
export function regionsFromProfile(profile, source) {
  return {
    image: `data:image/jpeg;base64,${profile.reference_image}`,
    width: profile.width,
    height: profile.height,
    tables: profile.tables.map((t) => ({ table_id: String(t.table_id), points: t.points.map(([x, y]) => [x, y]) })),
    profile,
    source,
  }
}
