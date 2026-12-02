---
name: media-page-stills
description: AX DESIGN TOOL Presentation에서 영상·움직이는 GIF가 든 페이지의 대표 화면(스틸)을 다룰 때 쓰는 절차 (video/GIF stills, representative frame, rail thumbnails, PDF export). 왼쪽 페이지 레일 썸네일, 덱 PDF·PPTX, 한 장 PNG·PDF 다운로드, 프로젝트 카드 썸네일이 모두 같은 스틸을 쓰도록 만든 구조(prepareStill, captureVideoPoster, captureGifStill, pageHasMedia, mirrorMediaStill, drawCard의 settled)와 확인 방법을 담았다. 사용자가 "썸네일이 까맣게 나와", "프리뷰가 검어", "PDF에 영상/GIF가 안 나와", "대표 썸네일/대표 화면", "GIF 첫 프레임", "등장 효과 글자가 썸네일·PDF에서 빠져"라고 하거나, 영상·GIF 레이어나 배경 영상의 정지 그림·내보내기·썸네일 코드를 고칠 때는 먼저 이 스킬을 쓴다.
---

# 영상·GIF 페이지의 대표 화면(스틸)

이 앱은 영상과 움직이는 GIF를 편집기와 발표 모드, HTML 내보내기에서는 그대로 재생한다. 정지 그림이 필요한 곳은 페이지마다 한 장의 스틸을 쓴다. 그 스틸이 곳곳에서 같아야 사용자가 레일에서 본 그림이 PDF에도 그대로 나온다.

## 대표 화면 규칙

- **영상 레이어:** Motions 영상이면 옆의 포스터(`*.poster.png`), 아니면 가운데 프레임이다(`captureVideoPoster`, `middleVideoFrame`). 첫 프레임은 검거나 페이드 중일 때가 많아서다.
- **움직이는 GIF 레이어:** 가운데 프레임이다(`captureGifStill`, `middleGifFrame`). `ImageDecoder`로 그 한 프레임만 풀고, 없으면 첫 프레임을 쓴다.
- **배경 영상:** 짝 그림(`background.pair`)이 있으면 그 그림을 쓴다. 없으면 페이지 폴더 영상의 가운데 프레임, 그것도 없으면 공통 배경 그림이다.

이 스틸은 모두 `src/views/studio.ts`의 `prepareStill`이 만들어 `imageCache`에 영상·GIF 주소로 넣는다. 쓰는 곳은 이렇다.
- `renderStudioStill`: 레일 썸네일, 유형 샘플, 프로젝트 카드 `thumbnail.webp`
- `renderStudioScene`: 덱 PDF·PPTX와 HTML의 정지 그림
- `renderedCard`: 하단 PNG·PDF 다운로드, Figma 보내기

## 편집기 캔버스를 찍으면 안 되는 이유

- 편집기는 영상·GIF를 캔버스 위 재생기(`.studio__motion`)로 그리고, 캔버스(`#studio-canvas`)에서는 그 레이어를 뺀다(`motionSkip`). 그 위에 놓인 레이어도 별도 판(abovePlates)에 그린다.
- 그래서 캔버스를 찍으면 영상·GIF와 그 위 글자가 빠져 까만 썸네일이 된다. 2026-11-29 전에는 실제로 그랬다.
- 대신 영상·GIF가 있는 페이지(`pageHasMedia`, `src/views/presentation.ts`)는 레일 썸네일을 스틸로 그린다.
  - 선택된 페이지는 `mirrorMediaStill`이 편집 뒤 0.5초 안에 다시 그린다.
  - 떠난 페이지는 `remember`가 그 스틸을 남긴다. 오래된 스틸이면 비워 두고, `paintMissingThumbs`가 다시 그린다.
- 등장 효과(`enter: once/loop`)가 재생 중인 레이어도 편집기 캔버스에서 빠진다(`enterSkip`, 반복이면 페이지를 연 동안 계속). 그래서 스틸과 내보내기는 `drawCard(..., settled = true)`로 그 레이어를 끝난 모습으로 그린다.

## 새 경로나 새 미디어를 더할 때

- 정지 그림을 만드는 새 경로는 `prepareStill`의 `imageOf`·`background`를 쓰고 `drawCard`에 `settled`를 `true`로 넘긴다. 편집기의 `imageOf`를 쓰면 스틸이 아직 없을 때 첫 프레임이나 빈칸이 나온다.
- 새 재생형 파일 종류를 받으면 `isMotionSrc`(`src/shared/studio.ts`)와 `prepareStill`에 대표 화면 규칙을 같이 넣는다.
- GIF 대표 화면을 위해 모든 프레임을 풀지 않는다. 편집기 재생기(`openGif`)도 보여 줄 프레임만 그때 푼다. 2026-12-02 전에는 모든 프레임을 미리 풀어, 1440px GIF 하나에 약 1.9GB를 썼다.
- 대표 화면 실패는 오래 기억하지 않는다.
  - `captureGifStill`은 실패 결과를 5초(`GIF_STILL_RETRY_MS`)만 들고 있다가 다시 시도한다. 영상은 원래 성공만 기억한다.
  - 레일 썸네일은 `mediaStillsReady`가 참일 때만 완성으로 친다. 열린 페이지(`mirrorMediaStill`)는 0.5초마다 다시 그리고, 다른 페이지(`paintMissingThumbs`)는 다음 화면 갱신 때 다시 그린다.
  - 2026-12-02 전에는 한 번 실패하면 새로고침 전까지 GIF 없는 썸네일이 남았다. VS Code에서 page 11에 50MB GIF를 붙였을 때 실제로 그랬다.
- 편집기 캔버스에 영상·GIF 스틸을 깔지 않는다. 투명 WebM 아래로 비쳐 두 겹이 된다.

## 확인하는 법

1. **기대 화면 뽑기.** 가운데 프레임 번호는 프레임 수의 절반이다.
   ```bash
   ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 <파일>
   ffmpeg -v error -y -i <파일> -vf "select=eq(n\,<프레임수/2>)" -frames:v 1 expected.png
   ```
2. **브라우저 확인.** 일시적 실패는 puppeteer 요청 가로채기로 처음 몇 초만 그 파일을 503으로 돌려주어 만든다. 막는 시간은 페이지를 열기 전부터 잡는다. 그 뒤 새로고침 없이 썸네일이 돌아오는지 본다. 사용자 프로젝트를 테스트 프로필로 열지 않는다. project 1만 넣은 스크래치 복사본을 다른 포트(예: 5181)로 띄워서 한다.
   - 확인할 미디어가 없으면 복사본 `deck.json`에 레이어를 넣고, 파일은 그 페이지 폴더와 `page.json`의 `placed`에 넣는다.
   - 페이지를 골랐다가 다른 페이지로 옮긴 뒤 `.deck__rail`을 스크린샷한다.
   - 편집기에서 GIF가 여전히 움직이는지도 본다. 0.7초 간격 스테이지 스크린샷이 서로 달라야 한다.
3. **PDF 확인.** 내려받은 PDF의 원하는 쪽을 그림으로 만든다.
   ```bash
   osascript -l JavaScript .claude/skills/media-page-stills/scripts/pdfpage.js <file.pdf> <쪽> out.png
   ```
   `qlmanage -t`는 1쪽만 그린다. 이 Mac의 Swift는 SDK 버전이 맞지 않아 PDFKit 스크립트를 돌릴 수 없다.
4. 소스를 고칠 때는 스크래치 복사본에서 고치고 한 번에 옮긴다. 옮기기 전에 사용자에게 저장(다른 페이지 한 번 누르기)을 부탁한다. 소스가 바뀌면 Vite가 사용자 화면을 새로고침해서, 덱 단위 동작 전의 편집이 사라질 수 있다.
