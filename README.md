# 식당 테이블 영상 분석

식당 영상을 올리면 테이블이 얼마나 자주, 얼마나 오래 이용됐는지 그래프로 보여줍니다.

- **시간대별 통계** — 영상의 각 구간에서 평균 몇 명이 있었고, 테이블이 얼마나 사용됐는지 확인합니다.
- **테이블 이용** — 테이블별 이용 횟수, 평균 이용 시간, 이용 기록을 확인합니다.

화면의 시간은 영상 재생 시간 기준입니다.

## 내 PC에서 실행하기

Python 3.13과 Node.js 22.12 이상을 설치하고 [GitHub에서 프로젝트를 내려받습니다](https://github.com/JAM9973/opensource_project). 아래 명령은 **Windows PowerShell** 기준입니다.

### 1. 분석 서버 켜기

프로젝트 폴더에서 PowerShell을 열고 아래 명령을 실행합니다.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

### 2. 웹 화면 열기

첫 번째 창을 켜 둔 상태에서 프로젝트 폴더에 PowerShell 창을 하나 더 열고 실행합니다. `.env.local`이 이미 있으면 `Copy-Item` 줄은 건너뜁니다.

```powershell
cd web
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

브라우저에서 [http://localhost:5173](http://localhost:5173)을 엽니다. **분석 선택 → 샘플 결과 (개발용)**에서 그래프를 먼저 볼 수 있습니다.

### 3. 영상 분석하기

웹의 **새 분석** 탭에서 진행합니다.

1. 식당 영상(200MB 이하)을 선택합니다.
2. 테이블 영역을 정합니다.
   - **테이블 자동 찾기**: 서버가 영상에서 테이블을 찾아 영역을 제안합니다. 첫 실행 때는 필요한 모델을 내려받습니다.
   - **직접 그리기**: 영상 첫 화면 위에서 **+ 영역 추가**를 누르고 테이블 주변을 클릭해 그립니다.
   - **프로필 불러오기**: 이전에 저장한 `camera_profile.json`을 엽니다. 같은 카메라라면 다른 영상에도 위치를 자동으로 맞춰 적용합니다.

   영역은 드래그로 옮기고, 꼭짓점을 끌어 모양을 고칩니다. 변 가운데 점을 끌면 꼭짓점이 추가되고, 꼭짓점을 우클릭하면 삭제됩니다. 같은 카메라 영상을 다시 분석하려면 **프로필 저장**으로 영역을 보관합니다. 영역을 정하지 않으면 분석할 때 자동으로 찾습니다.
3. **분석 속도**를 고릅니다. 기본값(초당 5프레임)은 모든 프레임을 분석할 때보다 약 5배 빠릅니다.
4. **분석 시작**을 누릅니다. 분석이 끝나면 **시간대별 통계**와 **테이블 이용** 탭에서 결과를 확인할 수 있습니다.

명령줄 편집기(`python -m backend.region_editor "영상.mp4" --profile data/camera.json`)와 분석기(`python -m backend.cli`, `--sample-fps` 옵션)도 그대로 쓸 수 있습니다.

## Supabase에 결과 저장하기 (선택)

Supabase 없이도 영상 분석과 화면 확인이 가능하며, 결과 파일은 프로젝트의 `data/` 폴더에 저장됩니다. 결과를 Supabase에 저장하고 웹 목록에서 다시 열려면 다음과 같이 연결합니다.

1. 본인의 Supabase 프로젝트에서 **SQL Editor**를 열고 [`supabase/schema.sql`](supabase/schema.sql)을 실행합니다. 예제 결과가 필요하면 [`supabase/demo.sql`](supabase/demo.sql)도 실행합니다.
2. 프로젝트의 `.env.example`을 `.env`로 복사합니다. `SUPABASE_URL`에는 프로젝트 주소를, `SUPABASE_SECRET_KEY`에는 서버용 키를 넣습니다.
3. `web/.env.local`의 `VITE_SUPABASE_URL`에도 같은 주소를, `VITE_SUPABASE_PUBLISHABLE_KEY`에는 웹용 키를 넣고 두 창의 서버를 다시 실행합니다.

새 결과는 기본 비공개입니다. 웹 목록에 표시할 결과만 Supabase의 `analyses` 표에서 `is_public`을 켭니다. 서버용 키가 들어 있는 `.env` 파일은 GitHub에 올리지 않습니다.

## 라이선스

[GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE)
