import { useEffect, useRef, useState } from 'react'
import StatusMessage from '../../components/StatusMessage.jsx'
import { apiConfigured, inspectProfile, proposeLayout } from '../../lib/api.js'
import { useAnalysisJob } from './AnalysisJobContext.jsx'
import RegionEditor from './RegionEditor.jsx'
import { cleanTables, extractFirstFrame, regionError, regionsFromProfile, toProfile } from './regions.js'

const STATUS_TEXT = { uploading: '영상 업로드 중', queued: '분석 대기 중', processing: '분석 중' }

// 초당 분석 프레임 수. 사람이 앉고 일어나는 변화는 초 단위라 5프레임이면 충분하다.
const SPEED_OPTIONS = [
  { value: 2, label: '빠름 · 초당 2프레임' },
  { value: 5, label: '권장 · 초당 5프레임' },
  { value: 10, label: '정밀 · 초당 10프레임' },
  { value: 0, label: '전체 프레임 (가장 느림)' },
]

const SOURCE_TEXT = { auto: '자동으로 찾은 영역', manual: '직접 그린 영역', file: '불러온 프로필' }

export default function NewAnalysisPage({ onNavigate }) {
  const { job, start, reset } = useAnalysisJob()
  const [video, setVideo] = useState(null)
  // regions: { image, width, height, tables, profile, source } — source가 file이면 다른 영상에도 쓸 수 있는 카메라 프로필
  const [regions, setRegions] = useState(null)
  const [regionTask, setRegionTask] = useState({ loading: null, error: null, note: null })
  const [sampleFps, setSampleFps] = useState(5)
  const prevStatus = useRef(job.status)

  // 이 화면에서 분석이 끝나면 시간대별 통계로 이동해 결과를 보여준다.
  useEffect(() => {
    if (prevStatus.current !== 'completed' && job.status === 'completed') onNavigate?.('time-series')
    prevStatus.current = job.status
  }, [job.status, onNavigate])

  const busy = ['uploading', 'queued', 'processing'].includes(job.status)
  const loading = Boolean(regionTask.loading)

  const onVideo = (file) => {
    setVideo(file)
    // 자동 찾기/직접 그린 영역은 이전 영상 기준이라 비운다. 불러온 프로필은 서버가 새 영상에 맞춰 옮긴다.
    if (regions?.source !== 'file') setRegions(null)
    setRegionTask({ loading: null, error: null, note: null })
  }

  const run = async (label, task) => {
    setRegionTask({ loading: label, error: null, note: null })
    try {
      const note = await task()
      setRegionTask({ loading: null, error: null, note: note ?? null })
    } catch (error) {
      setRegionTask({ loading: null, error: error.message, note: null })
    }
  }

  const autoDetect = () =>
    run('영상에서 테이블을 찾는 중 (영상 업로드 포함, 수십 초 걸릴 수 있습니다)', async () => {
      const profile = await proposeLayout(video)
      setRegions(regionsFromProfile(profile, 'auto'))
      return profile.tables.length
        ? `테이블 ${profile.tables.length}개를 찾았습니다. 경계를 확인하고 필요하면 수정하세요.`
        : '테이블을 찾지 못했습니다. "+ 영역 추가"로 직접 그려주세요.'
    })

  const drawManually = () =>
    run('영상 첫 화면을 불러오는 중', async () => {
      const frame = await extractFirstFrame(video)
      setRegions({ ...frame, tables: [], profile: null, source: 'manual' })
      return '"+ 영역 추가"를 누르고 테이블 주변을 클릭해 영역을 그리세요.'
    })

  const loadProfile = (file) =>
    run('프로필을 불러오는 중', async () => {
      const text = await file.text()
      const info = inspectProfile(text)
      const value = JSON.parse(text)
      if (info.isProfile && value.reference_image && value.width && value.height) {
        setRegions(regionsFromProfile(value, 'file'))
        return `${file.name} · 영역 ${info.tableCount}개. 다른 영상이어도 같은 카메라라면 분석할 때 위치를 자동으로 맞춥니다.`
      }
      // 기준 화면이 없는 좌표 배열은 지금 영상의 첫 화면 위에 올린다.
      if (!video) throw new Error('기준 화면이 없는 파일입니다. 영상을 먼저 선택하세요.')
      const frame = await extractFirstFrame(video)
      const tables = (Array.isArray(value) ? value : value.tables).map((t) => ({ table_id: String(t.table_id), points: t.points }))
      setRegions({ ...frame, tables, profile: null, source: 'manual' })
      return `${file.name} · 영역 ${info.tableCount}개`
    })

  const saveProfile = () => {
    const blob = new Blob([JSON.stringify(toProfile(regions))], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'camera_profile.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  const error = regions ? regionError(regions.tables, regions.width, regions.height) : null
  const canSubmit = apiConfigured && video && !busy && !loading && !error

  const submit = (event) => {
    event.preventDefault()
    if (!canSubmit) return
    let profileText = null
    if (regions) profileText = JSON.stringify(regions.source === 'file' ? toProfile(regions) : cleanTables(regions.tables))
    start(video, profileText, sampleFps)
  }

  const percent = job.total > 0 ? Math.min(100, Math.round((job.processed / job.total) * 100)) : null

  return (
    <div className="section">
      <div className="section-head">
        <h2>새 분석 요청</h2>
        <span className="hint">배속 1 · 영상 재생시간 기준</span>
      </div>

      {!apiConfigured && <StatusMessage kind="error" title="분석 서버가 연결되어 있지 않습니다" />}

      <form className="form form-wide card" onSubmit={submit}>
        <label className="field">
          <span>1. 영상</span>
          <input type="file" accept="video/*" disabled={busy} onChange={(e) => onVideo(e.target.files?.[0] ?? null)} />
          <small className="hint">200MB 이하. 서버는 한 번에 한 영상만 분석합니다.</small>
        </label>

        <div className="field">
          <span>2. 테이블 영역</span>
          <div className="na-sources">
            <button type="button" className="button-secondary" disabled={!video || busy || loading || !apiConfigured} onClick={autoDetect}>테이블 자동 찾기</button>
            <button type="button" className="button-secondary" disabled={!video || busy || loading} onClick={drawManually}>직접 그리기</button>
            <label className="button-secondary na-file">
              프로필 불러오기
              <input
                type="file"
                accept="application/json,.json"
                disabled={busy || loading}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) loadProfile(file)
                }}
              />
            </label>
            {regions && (
              <>
                <button type="button" className="button-secondary" disabled={busy || Boolean(error)} onClick={saveProfile}>프로필 저장</button>
                <button type="button" className="button-secondary" disabled={busy} onClick={() => { setRegions(null); setRegionTask({ loading: null, error: null, note: null }) }}>영역 지우기</button>
              </>
            )}
          </div>
          {!regions && !loading && !regionTask.error && (
            <small className="hint">영역을 정하지 않으면 분석할 때 서버가 테이블을 자동으로 찾습니다. 결과를 확인하려면 "테이블 자동 찾기"를 먼저 누르세요.</small>
          )}
          {loading && <StatusMessage kind="loading" title={regionTask.loading} />}
          {regionTask.error && <small className="hint hint-error" role="alert">{regionTask.error}</small>}
          {regions && regionTask.note && <small className="hint">{SOURCE_TEXT[regions?.source]} · {regionTask.note}</small>}
        </div>

        {regions && (
          <>
            <RegionEditor
              image={regions.image}
              width={regions.width}
              height={regions.height}
              tables={regions.tables}
              disabled={busy}
              onChange={(tables) => setRegions((r) => ({ ...r, tables }))}
            />
            {error && <small className="hint hint-error" role="alert">{error}</small>}
          </>
        )}

        <label className="field">
          <span>3. 분석 속도</span>
          <select value={sampleFps} disabled={busy} onChange={(e) => setSampleFps(Number(e.target.value))}>
            {SPEED_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <small className="hint">프레임을 건너뛰며 분석합니다. 초당 5프레임은 전체 프레임보다 약 5배 빠르고 결과 차이는 작습니다.</small>
        </label>

        <div>
          <button type="submit" className="button" disabled={!canSubmit}>분석 시작</button>
        </div>
      </form>

      {busy && (
        <div className="card section" aria-live="polite">
          <StatusMessage kind="loading" title={STATUS_TEXT[job.status]}>
            {job.id && <>분석 id {job.id.slice(0, 8)}{percent !== null && ` · ${job.processed.toLocaleString()} / ${job.total.toLocaleString()} 프레임`}</>}
          </StatusMessage>
          {percent !== null && (
            <div className="progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${percent}%` }} />
            </div>
          )}
        </div>
      )}

      {job.status === 'failed' && (
        <StatusMessage kind="error" title="분석 실패">
          {job.error} <button type="button" className="button-secondary" onClick={reset}>닫기</button>
        </StatusMessage>
      )}

      {job.status === 'completed' && (
        <StatusMessage kind="empty" title="분석 완료">
          결과를 상단 분석 선택에 반영했습니다.{job.storageNote && ` ${job.storageNote}`}{' '}
          <button type="button" className="button-secondary" onClick={() => onNavigate?.('time-series')}>시간대별 통계</button>{' '}
          <button type="button" className="button-secondary" onClick={() => onNavigate?.('table-usage')}>테이블 이용</button>
        </StatusMessage>
      )}
    </div>
  )
}
