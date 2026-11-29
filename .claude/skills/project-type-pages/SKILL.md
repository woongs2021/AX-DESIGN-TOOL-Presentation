---
name: project-type-pages
description: AX DESIGN TOOL Presentation에서 프로젝트별 유형 페이지(유형 1·2·3)와 페이지 기본 배경(이미지·동영상)을 바꾸거나, 디스크 기본값(deck.json)과 브라우저 화면을 맞출 때 쓰는 절차 (type pages, default background image/video, typePages, deck.json, working deck). project.json의 typePages, deck.json의 background(file·pair), 페이지 폴더 page.json의 placed, 내장 slide 배경 복사본, 브라우저 작업본(localStorage, VS Code 내장 브라우저)과 "단일 페이지 기본값 불러오기" 버튼을 다룬다. 사용자가 "유형 1/2/3", "유형 페이지", "기본 이미지·동영상", "배경 바꿔줘", "기본값으로 세팅", "page N 배경", "로컬호스트에서 안 바뀌어", "지웠는데 그대로야"처럼 말하거나 presentation/<프로젝트>/의 deck.json·project.json·페이지 폴더 파일을 바꾸는 일이면, 직접 고치기 전에 이 스킬을 먼저 쓴다. 유형 페이지는 프로젝트마다 다르고 언제든 바뀌므로 매번 현재 파일을 읽고 시작한다.
---

# 프로젝트 유형 페이지·기본 배경 바꾸기

이 앱에서 "유형"은 페이지 레일 위의 유형 1·2·3 샘플이다. 사용자는 프로젝트마다 다른 페이지를 유형으로 쓰고, 그 페이지의 배경 그림·영상도 자주 바꾼다. 이 스킬은 그런 요청을 디스크(기본값)와 사용자가 보는 화면에 똑같이 반영하는 절차다.

## 먼저: 유형은 프로젝트마다 다르고, 바뀐다

- 프로젝트는 `presentation/<프로젝트 폴더>/project.json`의 `typePages`(`{"1": pageId, "2": …, "3": …}`)로 자기 덱의 페이지를 유형 페이지로 지정한다. 지정이 없거나 그 페이지가 덱에서 지워지면 공통 템플릿을 쓴다. 공통 템플릿은 유형 1 `src/shared/presentation-type1.json`, 유형 3 `src/shared/presentation-type3.json`, 유형 2는 코드 안의 다크 타이틀이다.
- 사용자는 레일 우클릭 **유형 N로/으로 지정**·**유형 N 지정 해제**로 언제든 다시 정하고, 유형 페이지의 배경·레이어도 고친다. 그러니 어느 프로젝트의 유형 1이 몇 쪽인지, 어떤 파일을 배경으로 쓰는지 기억이나 문서의 예시로 가정하지 않는다. 작업할 때마다 지금 파일을 읽는다(절차 1).
- 유형 페이지는 덱의 실제 페이지다. 그 페이지를 고치면 레일의 유형 샘플과 **앞으로** 붙여 넣을 복사본이 바뀐다. 이미 붙여 넣은 복사본은 새 id와 자기 폴더를 가진 별개 페이지라 같이 바뀌지 않으므로, 필요하면 따로 고친다.
- "유형 1도 이 값을 디폴트로"처럼 범위가 모호하면 기본은 그 프로젝트만이다. 공통 템플릿을 바꾸면 유형을 지정하지 않은 프로젝트(예: project 1)와 새 프로젝트까지 바뀐다. 또 배경 `file`·`pair`는 `pres:` 파일만 받아서, 코드 수정과 `public/` 자산 추가(배포 크기 증가)가 필요하다. 그래서 공통 템플릿이 맞는지는 사용자에게 먼저 묻는다.

## 데이터가 있는 곳

| 위치 | 내용 |
|---|---|
| `presentation/<프로젝트>/project.json` | id, 제목, `typePages`, `thumbnailPageId` |
| `presentation/<프로젝트>/deck.json` | 그 프로젝트의 기본 덱(기본값). 페이지마다 `id·type·tone·role·state(·name)` |
| `presentation/<프로젝트>/pages/page N/` | `page.json`(`{id, placed}`)과 그 페이지의 그림·영상 |
| 브라우저 localStorage `ax-project-deck:<프로젝트 id>` | 브라우저마다 따로 있는 작업본 |

- `page N`의 N은 마지막으로 동기화한 브라우저의 덱 순서를 따라 바뀔 수 있다. 페이지는 항상 `page.json`의 `id`로 찾는다.
- 덱 안의 `pres:<pageId>/<파일명>`이 그 페이지 폴더의 파일이다. 개발 서버에서는 `/__presentation-media/<프로젝트 id>/<pageId>/<파일명>`으로 열린다.
- `placed`는 이미 배치한 파일 목록이다. 폴더에 있는데 `placed`에 없는 파일은 프로젝트를 열 때 앱이 자동으로 배치한다(그림은 레이어, 영상은 배경). 손으로 배경을 지정했다면 그 파일을 `placed`에 넣어야 레이어로 또 깔리지 않는다. 지운 파일은 `placed`에서 뺀다.

## 배경 모델 (`state.background`)

```json
{ "id": "slide", "mode": "video", "file": "pres:<pageId>/video_2k.mp4", "pair": "pres:<pageId>/image_2k.png" }
```

- `file`은 지금 모드에서 보이는 파일이고, `pair`는 다른 종류(그림↔영상)다. `mode: "video"`면 `file`이 영상이고, `pair` 그림이 PDF·PPTX·PNG·썸네일의 대표 화면이 된다. 패널의 **이미지**·**동영상** 버튼은 `file`과 `pair`를 맞바꾼다.
- 둘 다 `pres:` 파일이어야 하고 `pair`는 `file`과 다른 종류여야 한다. 아니면 읽을 때 버려진다.
- `file`이 없으면 내장 공통 배경 `slide`(`public/assets/conference/backgrounds/slide.png`·`slide.mp4`, 파랑·살구색 그라데이션)가 보인다. 이때 폴더 동기화가 그 파일을 페이지 폴더에 `Slide_16x9_3840x2160.png`·`Slide_16x9_3840x2160_color.mp4`로 복사해 둔다. 사용자가 "원래 그림을 지웠는데 그대로다", "다시 생겼다"고 하면 대개 이 경우다. 복사본을 지워도 소용없고, 배경에 그 페이지의 파일을 지정해야 한다.
- 페이지 파일을 배경으로 삼으면 그 파일을 보여 주던 이미지 레이어는 없앤다. 앱의 **배경 이미지로 설정**도 그렇게 하며, 남겨 두면 레이어가 배경 영상을 덮는다.

## 절차

1. **지금 상태 보기.** 저장소 루트에서 아래를 실행한다. 인자를 빼면 모든 프로젝트를 보여 준다.
   ```bash
   python3 -I .claude/skills/project-type-pages/scripts/project_types.py "project 2"
   ```
   `typePages`, deck.json 페이지 순서와 폴더, 페이지마다 배경, 폴더 파일(placed 여부, 내장 배경 복사본 여부)이 나온다.
2. **범위 정하기.** 그 프로젝트만인지 공통 템플릿인지 정한다(위 참고). 어느 페이지, 어느 파일인지 모호하면 묻는다.
3. **디스크 고치기.** JSON은 2칸 들여쓰기와 끝 줄바꿈을 지킨다.
   - 유형 지정이 바뀌면 `project.json`의 `typePages`를 고친다. 레일 우클릭으로 해도 같은 파일에 적힌다.
   - `deck.json`에서 그 페이지의 `state.background`를 위 모델대로 쓰고, 그 파일을 보여 주던 레이어는 뺀다.
   - 그 페이지 `page.json`의 `placed`에 쓰는 파일을 넣고, 지운 파일은 뺀다.
   - 내장 배경 복사본(`Slide_16x9_3840x2160*`)은 `cmp`로 내장 파일과 같고 더 이상 쓰지 않을 때만 지운다. 사용자가 지운 파일은 되살리지 않는다.
4. **디스크 확인.** 개발 서버가 떠 있으면 `curl -s http://localhost:5173/__projects`의 그 프로젝트 `deck.pages`에서 배경을 보고, 배경 파일 URL이 200(영상은 206)인지 본다. 절차 1을 다시 돌려 `placed`와 파일이 맞는지 본다.
5. **브라우저에 반영.** localhost 편집 화면은 `deck.json`보다 그 브라우저의 작업본을 먼저 연다. 그래서 디스크만 고치면 열린 화면은 그대로다. 사용자에게 그 페이지를 열고 DESIGN 패널 맨 아래 **단일 페이지 기본값 불러오기**를 누르라고 안내한다. 이 동작은 ⌘Z로 되돌릴 수 있다.
   - 작업본을 저장한 뒤 `deck.json`이 바뀌었다면, 프로젝트를 열 때 "기본값을 불러올까요?"가 뜬다.
   - 여기서 진행하면 덱 전체가 바뀐다. 그러니 다른 페이지를 브라우저에서만 고쳤는지 먼저 확인한다.
6. **반영 확인.** 사용자는 보통 VS Code 내장 브라우저로 보고, Chrome에는 작업본이 없을 때가 많다. 아래 스크립트는 그 브라우저 저장소의 복사본을 읽기만 해서, 페이지마다 deck.json과 같은지와 서로 다른 배경을 보여 준다.
   ```bash
   python3 -I .claude/skills/project-type-pages/scripts/read_working_deck.py "project 2"
   ```
   Chrome이면 `--dir "~/Library/Application Support/Google/Chrome/Default/Local Storage/leveldb"`를 붙인다.
7. **커밋.** 사용자가 요청할 때만 한다.

## 하지 말 것과 이유

- **브라우저 저장소에 쓰지 않는다.** VS Code·Chrome이 쓰고 있는 LevelDB라 손대면 깨질 수 있다. 읽을 때도 복사본으로 읽는다(스크립트가 그렇게 한다).
- **소스(`src/`)를 고쳐야 하면 스크래치 복사본에서 고치고 한 번에 옮긴다.** 소스가 바뀔 때마다 Vite가 사용자 화면을 새로고침한다. 슬라이드 편집은 덱 단위 동작 때만 저장되므로, 새로고침하면 저장 안 된 편집이 날아갈 수 있다. `presentation/`의 JSON·미디어 수정은 새로고침을 일으키지 않는다.
- **테스트용 브라우저 프로필로 사용자 프로젝트를 열지 않는다.** 새 프로필은 deck.json으로 열고, 폴더 동기화가 그 덱에 없는 페이지 폴더를 지울 수 있다. 브라우저 테스트는 project 1만 넣은 스크래치 복사본에서 한다.
