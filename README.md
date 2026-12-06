# AX-DESIGN-TOOL-Presentation

Pages: [https://woongs2021.github.io/AX-DESIGN-TOOL-Presentation/](https://woongs2021.github.io/AX-DESIGN-TOOL-Presentation/)

[AX-DESIGN-TOOL](https://github.com/woongs2021/AX-DESIGN-TOOL)의 **Presentation 탭만** 떼어 낸 프로젝트다. 3840 × 2160 슬라이드 덱을 편집하고, 프레젠테이션 모드로 발표하고, PDF·PPTX·HTML로 내보낸다. 첫 화면 **Projects**에서 덱(프로젝트) 여러 개를 썸네일 카드로 관리하고, 하나를 열면 **Presentation**에서 편집한다. **Motions**에서 만든 모션을 영상이나 GIF로 슬라이드에 붙인다. 2026-11-22 AX-DESIGN-TOOL `main`(`9ed1064`)의 Presentation 탭과 같은 화면·덱·에셋·기능을 담았다. 그래픽 라이브러리(ASSETS 탭)는 빌드된 목록만 담았고, 이미지는 [AX-DESIGN-TOOL 배포 사이트](https://woongs2021.github.io/AX-DESIGN-TOOL/)에서 불러온다. 목록을 만드는 Obsidian vault는 넣지 않았다.

## 개발 단계

| 단계 | 내용 | 상태 | 문서 |
|---|---|---|---|
| Dev Phase 1 — Presentation | 덱 하나의 편집·발표·내보내기, 페이지 폴더, 기본값 세팅, 그래픽 라이브러리, GitHub Pages 배포 | 구현 | [docs/dev-phase-1-presentation.md](docs/dev-phase-1-presentation.md) |
| Dev Phase 2 — Projects | 앱 첫 화면이 되는 Projects 탭(Presentation 앞). 프로젝트 여러 개를 썸네일 카드로 관리하고(썸네일 페이지 지정, 기본 page 1), 새로 만들기(유형 1 + 빈 화면 4장)·복제·제목 바꾸기·삭제. 프로젝트마다 페이지 폴더를 따로 만들고 동기화한다. 마지막에 원본에서 딸려 온 코드를 정리한다(2-13) | 구현 | [docs/dev-phase-2-projects.md](docs/dev-phase-2-projects.md) |
| Dev Phase 3 — Motions | Presentation 오른쪽의 Motions 탭. 슬라이드에 붙일 모션 프리셋을 모두 코드로 그리고, 1:1 프리뷰에서 속도·세기 등 컨트롤러로 조정한다. 하위 탭 타이포그래피 11종(프로그레시브 블러·볼록 렌즈·샤이닝·점선·컬러 번짐 등, 입력한 문장을 바로 반영하고 기본 문장은 `AX gives people room to grow`)과 이미지 14종(프로그레시브 블러 리빌·카드형 모션·360° 회전·볼록 그리드·커버플로우 등, 프로젝트 에셋에서 고르고 언제든 내 파일로 교체). 영상이나 GIF로 복사해 Presentation 편집 화면에 붙여 넣거나(⌘V) HTML 코드로 복사한다 | 구현 | [docs/dev-phase-3-motions.md](docs/dev-phase-3-motions.md) |

Dev Phase 1 문서는 화면 구성, 데이터 모델, 저장 위치, 개발 서버 경로, 모듈 구성, 빌드·배포, 원본에서 정리한 것을 담는다. Dev Phase 2 문서는 참고 화면(파일 브라우저)을 바탕으로 한 화면 설계, 프로젝트별 폴더 구조, localhost와 배포 사이트의 동작 차이, 단계별 계획·검증과 구현 결과, 확인한 사항을 담는다. Dev Phase 3 문서는 Motions 탭의 화면 설계, 모션 런타임(시간에 따라 캔버스에 그리기), 공통·프리셋별 컨트롤러, 프리셋 25종의 움직임과 값, 이미지 슬롯과 에셋, 영상 복사와 Presentation 붙여넣기, 코드 복사, 단계별 계획·검증과 구현 결과, 확인한 사항을 담는다.

## 실행

```bash
npm install
npm run dev      # http://localhost:5173/
```

페이지 영상의 소리는 Chrome에서 확인한다. VS Code 내장 브라우저는 AAC 오디오를 재생하지 못한다.

## 기능

- **Projects**(첫 화면, `#/projects`): 프로젝트를 썸네일 카드(그리드·리스트)로 보여 준다. 정렬(최근 수정·이름·만든 날짜)과 보기 방식은 브라우저에 기억한다. **+ 새 프로젝트**(유형 1 + 빈 화면 4장), 카드 ⋯·우클릭 메뉴의 열기·상세 설명·제목 바꾸기·복제·삭제, 제목 더블클릭으로 이름 바꾸기. **상세 설명**은 프로젝트 폴더 이름(`presentation/project N`)을 보여 주고, 제목과 간단한 설명(300자)을 함께 고친다. 설명은 `project.json`의 `description`에 쓴다(배포 사이트에서는 그 브라우저에만 저장). 카드를 누르면 그 프로젝트를 Presentation에서 연다(`#/presentation/<projectId>`).
- **썸네일 페이지**: 카드 썸네일은 고른 페이지, 고르지 않았으면 page 1이다. Presentation 페이지 레일의 우클릭 메뉴 **썸네일로 지정**·**썸네일 지정 해제**로 고르고, 고른 페이지는 레일 썸네일 모서리에 표시가 붙는다.
- **프로젝트 유형**: 페이지 레일 우클릭 메뉴 **유형 1로 지정**·**유형 2로 지정**·**유형 3으로 지정**으로 그 프로젝트만의 유형 페이지를 정한다(`project.json`의 `typePages`). 레일 위 유형 샘플이 그 페이지로 바뀌고, 샘플을 복사해 붙이면 그 페이지의 복사본이 들어간다. 지정하지 않은 유형은 공통 샘플이다. 유형 페이지는 프로젝트마다 다르고 언제든 바뀐다(다시 지정하거나 그 페이지의 배경·레이어를 고치면 샘플도 바뀐다). 지금 지정은 각 프로젝트의 `project.json`에서 본다. 예: 2026-11-29 현재 2026 제주도 포장학회 발표는 유형 1이 page 2, 유형 2가 page 1이다. 바꾸는 절차는 `.claude/skills/project-type-pages/SKILL.md`에 있다.
- **덱 편집**: 페이지 추가·복제·이동·삭제, 유형 1·2·3, 도형·선·펜·텍스트·이미지·영상 레이어, 정렬·분배, 블러·투명도·모서리, 레이어 등장(프로그레시브 블러)
- **복사·붙여넣기**: 페이지 레일에서 Shift+클릭으로 여러 페이지를 고르고 ⌘C·⌘X·⌘V(또는 우클릭 메뉴)로 복사·잘라내기·붙여넣기 한다. 편집 화면의 이미지·텍스트 등 개체도 ⌘C·⌘V. 레일에서 다른 페이지를 누른 뒤 바로 ⌘V를 눌러도 복사한 개체가 그 페이지의 같은 자리에 붙는다(페이지를 복사했을 때는 페이지가 붙는다). 다른 프로젝트를 열어 붙여 넣을 수도 있다. 그 페이지·개체가 쓰는 이미지·영상은 붙여 넣은 페이지의 폴더(배포 사이트는 그 브라우저)로 복사된다. 잘라낸 페이지는 폴더가 지워지기 전에 파일을 읽어 두었다가 붙여 넣을 때 다시 쓴다.
- **레이어 모션**: 편집 화면에서 텍스트나 이미지를 누르면 위에 **텍스트 모션**·**이미지 모션** 버튼이 나온다. 그룹이나 여러 개를 고르면 버튼에 개수가 붙고(예: 텍스트 모션 2개), 고른 모션이 그 텍스트들(또는 그림들)에 한 번에 들어가 각자 자리에서 함께 재생된다. 텍스트와 그림이 섞인 그룹은 두 버튼이 함께 나온다. 누르면 팝업에서 Motions 프리셋(텍스트 11종·이미지 14종)을 그 레이어로 미리 보며 고르고, 속도·세기·반복·유지와 효과 값을 조정해 적용한다. 적용한 모션은 팝업의 **모션 없애기**나 우클릭(터치는 길게 누르기) 메뉴의 **텍스트 모션 적용 취소**·**이미지 모션 적용 취소**로 뺀다(그룹·여러 개 선택도 한 번에, ⌘Z로 되돌림). 모션은 그 레이어 자리에서 재생된다: 편집 화면(페이지를 열거나 레일에서 다시 누를 때, 슬라이드를 누르면 편집하도록 멈춤), 발표 모드, HTML 내보내기. PDF·PPTX·PNG에는 정지한 레이어가 들어간다.
- **하이퍼링크**: 텍스트·이미지 레이어를 우클릭(터치는 길게 누르기)한 메뉴의 **하이퍼링크**에서 주소를 넣는다(http·https·mailto·tel, `example.com`처럼 쓰면 https). 링크가 있는 레이어를 고르면 위에 **링크 열기** 버튼이 나온다. 발표 모드에서 그 레이어를 누르면 새 탭으로 열고 페이지는 넘어가지 않는다. PDF·PPTX·HTML에도 누를 수 있는 링크로 들어간다.
- **배경 이미지·동영상**: 페이지 폴더의 그림과 영상을 한 배경의 두 모드로 쓴다. 그림이나 영상 레이어를 우클릭해 **배경 이미지로 설정**·**배경 동영상으로 설정**하고, 이 페이지의 영상을 누르면 배경 동영상이 되며 이미 배경인 그림은 이미지 쪽으로 남는다. 배경의 **이미지**·**동영상** 버튼이 둘을 오가고, 동영상일 때 PDF·PPTX·PNG·썸네일에는 그 그림이 들어간다.
- **페이지 폴더**(localhost): 각 페이지의 이미지·영상은 `presentation/<프로젝트 폴더>/pages/page N/`에 있고 컨트롤 패널 **이 페이지**에 보인다. + 버튼, 끌어다 놓기, 붙여넣기로 넣은 파일은 그 폴더에 저장된다. 프로젝트마다 폴더가 따로 있고, 그 프로젝트의 덱이 바뀌면 그 프로젝트의 폴더만 맞춘다.
- **기본값 세팅**(localhost): **단일 페이지 / 전체 페이지 현상태 기본값으로 세팅**이 열린 프로젝트의 `deck.json`에 쓴다. 이 파일이 그 프로젝트의 기본 덱이다. `thumbnail.webp`도 함께 갱신한다. 편집 화면은 브라우저의 작업본을 열고, `deck.json`이 이 브라우저 밖에서 바뀌면(디스크에서 고침, git pull) 프로젝트를 열 때 기본값을 불러올지 한 번 묻는다(진행: `deck.json`을 연다, 취소: 작업본을 그대로 쓴다). **단일 페이지 기본값 불러오기**는 지금 페이지를 `deck.json`에 저장된 모습으로 바꾼다(⌘Z로 되돌린다). 기본값에 없는 페이지에서는 꺼진다.
- **프레젠테이션 모드**: 전체 화면 발표, 영상 소리 재생과 소리 버튼(스피커 아이콘)
- **내보내기**: 벡터 PDF, 편집 가능한 PPTX(Keynote), HTML(영상·소리·블러 등장 포함). 영상과 움직이는 GIF는 PDF·PPTX·PNG와 왼쪽 페이지 레일 썸네일에 같은 대표 화면(Motions 영상은 포스터, 그 밖에는 가운데 프레임) 한 장으로 들어가고, HTML에는 페이지 배경 영상·영상 레이어·움직이는 GIF가 모두 그대로 들어간다.
- **MCP 연결**: `figma-plugin/`과 연결해 카드를 Figma 페이지에 넣는다.
- **Motions**(`#/motions/typography/<presetId>`, `#/motions/image/<presetId>`): 모션 프리셋 25종(타이포그래피 11·이미지 14)을 1:1 프리뷰에서 재생하고, 속도·세기·반복·유지와 프리셋마다의 값을 컨트롤러로 조정한다(프리셋마다 브라우저에 기억, **기본값으로**). 타이포그래피는 입력한 문장을 바로 그리고 비우면 `AX gives people room to grow`다. 자간·행간은 문장 바로 아래에 있다. 반복이 켜져 있으면 25종 모두 한 회차 끝에 처음 모습으로 돌아온다: 등장형은 유지 뒤 자기 퇴장(마스크 리빌·카드 팬·슬라이스)이나 등장을 거꾸로 재생해 돌아가고, 지속형은 한 주기 끝과 처음이 이어진다(점선은 그려졌다 지워지고, 웨이브는 나타났다 사라진다). 반복을 끄면 한 번 재생하고 멈춘다. 한 문장 안에서 단어 칩으로 고른 강조 단어는 강조 굵기(굵게), 나머지는 기본 굵기(얇게)로 그린다(기본 문장은 AX·people·grow가 굵다). 이미지는 슬롯 8칸(예시는 그래픽 라이브러리 그림)을 프로젝트 덱의 그림·Conference·그래픽 라이브러리에서 고르거나 내 파일로 바꾼다(끌어서 순서 바꾸기, 파일 끌어 놓기).
  - **영상 복사**: 1:1 영상(1080 또는 2160, 30fps, 최대 20초)을 만들어 앱 안에 복사한다. 배경이 투명이면 WebM(알파), 단색이면 MP4. 화질은 medium이라 가볍다(사진 모션 9초 약 1.1MB). Presentation 편집 화면에서 ⌘V로 붙이면 원래 크기의 영상 레이어가 된다(반복을 끄면 1회 재생). localhost는 페이지 폴더에 `motion-*.webm`과 포스터 `*.poster.png`를 저장하고, 배포 사이트는 그 브라우저에 저장한다. PNG·PDF·PPTX 같은 정지 그림에는 포스터(자리 잡은 프레임)가 들어간다. VS Code 내장 브라우저는 WebM 파일을 바로 열지 못한다. 그래서 편집기가 Media Source로 재생한다.
  - **GIF 복사**: 같은 모션을 25fps GIF로 만들어 앱 안에 복사한다. 크기는 출력 옆 **GIF**에서 720(기본)·1080·1440을 고른다. 슬라이드에 크게 놓을수록 큰 크기가 선명하지만 무겁다(사진 캐러셀 9초: 720 약 13MB, 1440 약 49MB). ⌘V로 붙이면 GIF 레이어(`motion-*.gif`)가 되고, 어느 브라우저에서나 움직인다. 투명 배경은 켜짐·꺼짐 투명이라 가장자리가 조금 거칠다. 글자 모션은 1MB 안팎이고, 사진 모션은 10MB를 넘을 수 있다.
  - 마지막으로 복사한 영상·GIF는 그 브라우저에 보관된다. 새로고침해도, 같은 브라우저의 다른 탭에서도 ⌘V로 붙는다.
  - **코드 복사**: 지금 설정대로 재생되는 HTML 한 조각(캔버스 + 인라인 스크립트, 외부 라이브러리 없음)을 클립보드에 넣는다. 다른 웹 페이지에 붙여 쓴다.
  - **이 값을 기본값으로 설정**(localhost): 지금 프리셋의 값과 문장·강조 단어(이미지는 슬롯)를 `presentation/motions.json`에 써서 기본값으로 삼는다. 빌드에 담겨 배포 사이트의 기본값이 된다. **이미지 전체 기본값으로 설정**·**타이포그래피 전체 기본값으로 설정**은 그 하위 탭 프리셋 전부(타이포그래피 11종·이미지 14종)의 지금 값을 한 번에 기본값으로 쓴다. **완전 리셋**은 이 브라우저의 Motions 기억(모든 프리셋 값·문장·슬롯 등)을 지우고 기본값으로 돌아간다.
- 라이트·다크 모드, **설정 → 리셋**(브라우저에 저장된 작업 덱을 지우고 각 프로젝트의 기본 덱으로 돌아간다. 배포 사이트에서 이 브라우저로 만든 프로젝트는 그대로 둔다)

localhost에서 만든·복제한·이름을 바꾼·지운 프로젝트는 `presentation/` 폴더에 바로 반영된다(지우면 그 프로젝트 폴더가 지워진다). 배포된 사이트에서도 같은 동작을 할 수 있지만 그 브라우저에만 저장되고(카드에 `이 브라우저에만 저장됨`), 빌드에 든 프로젝트를 지우면 그 브라우저에서만 숨긴다. 배포된 사이트는 새로 배포될 때마다 빌드에 든 프로젝트의 기본 덱을 보여 준다. 배포된 사이트에서 바꾼 내용(덱·프로젝트·제목·설명·붙인 파일·Motions 값과 파일)은 그 방문 동안만 남는다. 새로고침이나 뒤로 가기로 돌아오면 그대로이고, 주소를 다시 열면(새 탭·주소 입력·북마크) 빌드에 든 원래 상태로 돌아간다. 모드·레일 너비·Projects 보기 같은 화면 설정은 남는다(`src/fresh-visit.ts`, 2026-12-06). localhost는 작업 중인 덱을 그대로 쓴다.

## 폴더

| 경로 | 내용 |
|---|---|
| `src/` | 앱. `main.ts`(네비·주소·첫 화면), `views/projects.ts`(Projects 목록), `views/presentation.ts`, `views/studio.ts`(편집기), `views/motions.ts`(Motions 화면), `projects-store.ts`(프로젝트 목록과 덱 저장), `shared/` |
| `src/motions/` | 모션 런타임과 프리셋. `kit.ts`(시간·글자 배치·그리기 도우미), `typography.ts`·`image.ts`(타이포그래피 11종·이미지 14종), `code-export.ts`(코드 복사) |
| `presentation/project N/` | 프로젝트 하나. `project.json`(id·제목·썸네일 페이지·만든/수정 시각), `deck.json`(기본 덱), `thumbnail.webp`(카드 썸네일), `pages/page N/`(페이지 폴더: 이미지·영상과 `page.json`) |
| `presentation/project 1/` | `2026 브루넬 연말행사`(18장). Dev Phase 1의 덱 |
| `presentation/progressive-blur.js` | 프로그레시브 블러 등장 효과 |
| `presentation/motions.json` | Motions 기본값(이 값을 기본값으로 설정으로 생긴다. 없으면 처음 값) |
| `public/data/conference.json` | Conference Slide 배경·연사·로고 목록 |
| `public/assets/conference/` | Conference 에셋(Slide 배경 이미지·영상, 연사 사진, 로고) |
| `public/data/index.json` | 그래픽 라이브러리 목록(ASSETS 탭, 70점). 이미지는 AX-DESIGN-TOOL 배포 사이트의 `assets/captures/`에서 불러온다 |
| `phase 2-resources/` | 페이지 폴더 동기화가 폴더에 복사하는 Conference 원본(연사 사진·로고·Slide 배경) |
| `scripts/` | dev 서버 경로(`projects.ts`, `presentation-project.ts`), Figma 브리지, 빌드, 테스트 |
| `docs/` | 개발 단계 문서(Dev Phase 1·2·3) |
| `.cursor/skills/` | 페이지 폴더 동기화, 에셋 정리, 모션 작업 안내 |

`public/`의 데이터와 에셋은 AX-DESIGN-TOOL에서 `npm run build:site -- --target=public`으로 만든 `dist/public`을 옮긴 것이다. 바꾸려면 AX-DESIGN-TOOL에서 다시 빌드해 Conference는 `public/data/conference.json`과 `public/assets/conference/`를, 그래픽 라이브러리는 `public/data/index.json`을 교체한다. Presentation은 Slide 배경만 쓰므로, Conference를 교체한 뒤 Instagram·Poster·배너 배경 파일과 `conference.json`의 그 항목은 지운다.

그래픽 라이브러리 이미지는 저장소에 넣지 않았다. 앱이 `index.json`의 경로 앞에 AX-DESIGN-TOOL 배포 사이트 주소(`src/main.ts`의 `LIBRARY_ORIGIN`)를 붙여 불러온다. 그 사이트는 CORS를 허용하므로 라이브러리 이미지를 쓴 카드도 PNG·PDF·PPTX로 내보낼 수 있다. 그래서 그 사이트에 같은 경로의 이미지가 배포되어 있어야 하고, `index.json`을 교체할 때는 AX-DESIGN-TOOL도 같은 빌드로 배포되어 있어야 한다. GitHub 릴리즈 파일은 CORS를 허용하지 않아 내보내기가 막히므로 직접 연결하지 않는다. `public/data/index.json`이 없으면 ASSETS 탭은 나타나지 않는다. 그래픽 라이브러리 원본은 [Hermes-project-assets Releases](https://github.com/woongs2021/Hermes-project-assets/releases)에 있다.

## 빌드·테스트

```bash
npm run build            # dist/app 정적 사이트. 프로젝트마다 deck.json이 쓰는 페이지 폴더 파일을 presentation-media/<projectId>/로 함께 복사한다
npm run preview
npm run test:projects
npm run test:studio
npm run test:conference
npm run test:motions
```

## 배포

GitHub Pages가 `gh-pages` 브랜치의 루트를 서비스한다. 자동 배포는 없다. 커밋한 상태에서 저장소 루트에서 아래를 실행해 `dist/app`을 `gh-pages`에 올린다. 작업 중인 브랜치와 파일은 바뀌지 않는다.

```bash
npm run build
touch dist/app/.nojekyll
git fetch origin gh-pages
export GIT_INDEX_FILE="$PWD/.git/gh-pages.index"
rm -f "$GIT_INDEX_FILE"
git --work-tree=dist/app add -A
commit=$(git commit-tree "$(git write-tree)" -p origin/gh-pages -m "Deploy the Presentation site to GitHub Pages.")
rm -f "$GIT_INDEX_FILE"
unset GIT_INDEX_FILE
git push origin "${commit}:gh-pages"   # zsh reads "$commit:g…" as a modifier, so keep the braces
```

푸시하면 Pages가 1분 안팎으로 다시 빌드한다. 몇 분이 지나도 사이트가 바뀌지 않으면 빌드를 직접 요청한다.

```bash
gh api -X POST repos/woongs2021/AX-DESIGN-TOOL-Presentation/pages/builds
gh api repos/woongs2021/AX-DESIGN-TOOL-Presentation/pages/builds/latest -q .status   # built가 나오면 끝
```
