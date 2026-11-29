#!/usr/bin/env python3
"""Each presentation project's 유형 pages, page backgrounds, and page-folder files, read from disk.

Run from the repo root: python3 -I .claude/skills/project-type-pages/scripts/project_types.py ["project 2"]
"""
import filecmp
import json
import sys
from pathlib import Path

root = Path.cwd()
only = sys.argv[1] if len(sys.argv) > 1 else None
presentation = root / "presentation"
if not presentation.is_dir():
    sys.exit("presentation/ not found: run this from the repo root.")
builtin = sorted((root / "public/assets/conference/backgrounds").glob("slide.*"))


def builtin_copy(path):
    size = path.stat().st_size
    return next((item.name for item in builtin if item.stat().st_size == size and filecmp.cmp(path, item, shallow=False)), None)


for meta_path in sorted(presentation.glob("*/project.json")):
    project = meta_path.parent
    if only and project.name != only:
        continue
    meta = json.loads(meta_path.read_text("utf-8"))
    pages = json.loads((project / "deck.json").read_text("utf-8"))["pages"]
    folders = {}
    for page_json in (project / "pages").glob("*/page.json"):
        info = json.loads(page_json.read_text("utf-8"))
        folders[info.get("id")] = (page_json.parent, info.get("placed", []))
    type_pages = meta.get("typePages") or {}
    types = {page_id: number for number, page_id in type_pages.items()}
    print(f"\n{project.name}  id={meta['id']}  title={meta.get('title', '')!r}")
    print(f"  typePages: {json.dumps(type_pages) if type_pages else '없음 (유형 1·2·3 모두 공통 템플릿)'}")
    for number, page_id in type_pages.items():
        if not any(page["id"] == page_id for page in pages):
            print(f"  ! 유형 {number}의 {page_id}가 deck.json에 없음 (공통 템플릿을 씀)")
    for at, page in enumerate(pages, 1):
        folder, placed = folders.get(page["id"], (None, []))
        mark = f"  <- 유형 {types[page['id']]}" if page["id"] in types else ""
        print(f"  deck.json #{at}  {page['id']}  folder={folder.name if folder else '-'}  type={page.get('type')}{mark}")
        background = page["state"].get("background")
        print(f"    background: {json.dumps(background, ensure_ascii=False) if background else '-'}")
        if not folder:
            continue
        for path in sorted(folder.iterdir()):
            if path.is_dir() or path.name in ("page.json", ".DS_Store"):
                continue
            copy = builtin_copy(path)
            note = f"  (= 내장 배경 {copy} 복사본)" if copy else ""
            print(f"    {'placed  ' if path.name in placed else 'unplaced'} {path.name}{note}")
        for name in placed:
            if not (folder / name).exists():
                print(f"    ! placed에 있지만 파일 없음: {name}")
