#!/usr/bin/env python3
"""Copies cards, texts, pictures and sounds from the iOS project, so both apps stay the same.

Run it after changing them: python3 Web/tools/export.py. Needs cwebp (brew install webp).
"""
import json
import re
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
IOS = WEB.parent / "iOS" / "JuniorAlias"
ASSETS = IOS / "Resources" / "Assets.xcassets"
SIZES = {"cards": 720, "cards/small": 220}


def read_cards():
    source = (IOS / "Models" / "CardLibrary.swift").read_text()
    cards = {}
    for category, block in re.findall(r"cards\(\.(\w+), \[(.*?)\n        \]\)", source, re.S):
        cards[category] = re.findall(r'\("(\w+)",', block)
    locked = re.search(r"var isLocked: Bool \{(.*?)\}", (IOS / "Models" / "Card.swift").read_text()).group(1)
    return {name: ids for name, ids in cards.items() if f".{name}" not in locked}


def read_texts(cards):
    strings = json.loads((IOS / "Resources" / "Localizable.xcstrings").read_text())["strings"]
    known = {f"card.{card}" for ids in cards.values() for card in ids}
    texts = {language: {} for language in ("uk", "en", "ru")}
    for key, entry in strings.items():
        if key.startswith("card.") and key not in known:
            continue
        for language, table in texts.items():
            value = entry.get("localizations", {}).get(language)
            if not value:
                continue
            if "variations" in value:
                forms = value["variations"]["plural"]
                table[key] = {form: text["stringUnit"]["value"] for form, text in forms.items()}
            else:
                table[key] = value["stringUnit"]["value"]
    keys = set(texts["uk"])
    for language in texts:
        texts[language] = {key: text for key, text in sorted(texts[language].items()) if key in keys}
        assert set(texts[language]) == keys, f"{language}: {keys ^ set(texts[language])}"
    assert known <= keys, known - keys
    return texts


def convert(job):
    source, target, size = job
    if target.exists() and target.stat().st_mtime > source.stat().st_mtime:
        return
    subprocess.run(["cwebp", "-quiet", "-q", "82", "-m", "4", "-resize", str(size), str(size), source, "-o", target], check=True)


def main():
    cards = read_cards()
    data = "// Made by tools/export.py from the iOS project. Do not edit.\n"
    data += f"export const CARDS = {json.dumps(cards, indent=2)};\n"
    data += f"export const TEXTS = {json.dumps(read_texts(cards), ensure_ascii=False, indent=2)};\n"
    (WEB / "js" / "data.js").write_text(data)

    jobs = []
    for folder, size in SIZES.items():
        (WEB / "images" / folder).mkdir(parents=True, exist_ok=True)
        for card in (card for ids in cards.values() for card in ids):
            source = ASSETS / "Cards" / f"card_{card}.imageset" / f"card_{card}.png"
            jobs.append((source, WEB / "images" / folder / f"{card}.webp", size))
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(convert, jobs))

    for group in ("Teams", "Rules", "Categories"):
        for svg in (ASSETS / group).glob("*/*.svg"):
            if group != "Categories" or svg.stem.removeprefix("category_") in [*cards, "mixed"]:
                shutil.copy(svg, WEB / "images" / svg.name)
    (WEB / "sounds").mkdir(exist_ok=True)
    for sound in (IOS / "Resources" / "Sounds").glob("*.wav"):
        shutil.copy(sound, WEB / "sounds")
    icon = ASSETS / "AppIcon.appiconset" / "AppIcon.png"
    for size in (180, 512):
        subprocess.run(["sips", "-z", str(size), str(size), icon, "--out", WEB / "images" / f"icon-{size}.png"],
                       check=True, stdout=subprocess.DEVNULL)
    print({name: len(ids) for name, ids in cards.items()}, len(jobs), "pictures")


main()
