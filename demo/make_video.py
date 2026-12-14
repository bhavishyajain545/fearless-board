"""Build the demo video: text-to-speech narration over a real browser session.

    python demo/make_video.py narrate    one audio file per scene
    python demo/make_video.py record     drive the app and record it, timed to the narration
    python demo/make_video.py build      join both into demo/out/fearless-board-demo.mp4
    python demo/make_video.py all

Needs: pip install playwright edge-tts, `playwright install chromium`, ffmpeg on PATH.
DEMO_URL chooses the site (default: the live demo).
"""

import asyncio
import json
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
AUDIO, RAW, OUT = HERE / "audio", HERE / "raw", HERE / "out"
TIMELINE = HERE / "timeline.json"
SIZE = {"width": 1600, "height": 900}
VOICE = os.environ.get("DEMO_VOICE", "en-US-AndrewNeural")
URL = os.environ.get("DEMO_URL", "https://bhavishyajain545.github.io/fearless-board/")
GAP = 0.5  # silence between scenes, seconds
LIMIT = 180  # the hackathon's video limit, seconds

sys.path.insert(0, str(HERE))
from scenes import CURSOR, SCENES  # noqa: E402


def run(cmd):
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        raise SystemExit(f"command failed: {' '.join(map(str, cmd))}\n{result.stderr[-1500:]}")
    return result.stdout


def duration(path):
    return float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)]).strip())


def narrate():
    import edge_tts

    AUDIO.mkdir(exist_ok=True)
    durations = {}
    for scene in SCENES:
        path = AUDIO / f"{scene['id']}.mp3"
        for attempt in range(5):  # the speech service now and then returns nothing
            try:
                asyncio.run(edge_tts.Communicate(scene["narration"], VOICE, rate="+2%").save(str(path)))
                break
            except Exception as error:
                if attempt == 4:
                    raise
                print(f"  retrying {scene['id']} ({type(error).__name__})")
                time.sleep(3 * (attempt + 1))
        durations[scene["id"]] = round(duration(path), 2)
        print(f"{scene['id']:<10} {durations[scene['id']]:>6.2f}s")
    total = sum(durations.values()) + GAP * (len(SCENES) - 1)
    print(f"narration with gaps: {total:.1f}s")
    (AUDIO / "durations.json").write_text(json.dumps(durations, indent=2))


def record():
    from playwright.sync_api import sync_playwright

    durations = json.loads((AUDIO / "durations.json").read_text())
    RAW.mkdir(exist_ok=True)
    for old in RAW.glob("*.webm"):
        old.unlink()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        # Load once off camera so the recording starts on a drawn page.
        warm = browser.new_context(viewport=SIZE)
        page = warm.new_page()
        page.goto(URL)
        page.get_by_test_id("draft-board").wait_for()
        state = warm.storage_state()
        warm.close()

        context = browser.new_context(viewport=SIZE, record_video_dir=str(RAW), record_video_size=SIZE, storage_state=state, device_scale_factor=1)
        context.add_init_script(CURSOR)
        page = context.new_page()
        opened = time.time()
        page.goto(URL)
        page.get_by_test_id("draft-board").wait_for()
        page.locator("[data-suggestion]").first.wait_for()
        page.wait_for_timeout(400)
        lead = time.time() - opened  # footage before the first scene, cut in build()
        started = time.time()
        timeline = []
        for scene in SCENES:
            at = time.time() - started
            need = durations[scene["id"]]
            print(f"scene {scene['id']} at {at:.1f}s (narration {need:.1f}s)")
            try:
                scene["act"](page, need)
            except Exception:
                page.screenshot(path=str(HERE / f"stuck-{scene['id']}.png"))
                context.close()
                raise
            used = time.time() - started - at
            if used < need + GAP:  # never shorter than the narration
                page.wait_for_timeout(int((need + GAP - used) * 1000))
            timeline.append({"id": scene["id"], "start": round(at, 2), "narration": need, "used": round(time.time() - started - at, 2)})
        page.wait_for_timeout(1200)
        video = page.video
        context.close()
        browser.close()
        path = Path(video.path())
    TIMELINE.write_text(json.dumps({"video": str(path), "lead": round(lead, 2), "scenes": timeline}, indent=2))
    print(f"recorded {path.name}, {duration(path):.1f}s (first {lead:.1f}s is page load)")


def build():
    data = json.loads(TIMELINE.read_text())
    OUT.mkdir(exist_ok=True)
    target = OUT / "fearless-board-demo.mp4"
    cmd = ["ffmpeg", "-y", "-ss", str(data["lead"]), "-i", data["video"]]
    filters, labels = [], []
    for i, scene in enumerate(data["scenes"], start=1):
        cmd += ["-i", str(AUDIO / f"{scene['id']}.mp3")]
        filters.append(f"[{i}:a]adelay={int(scene['start'] * 1000) + 250}:all=1[a{i}]")
        labels.append(f"[a{i}]")
    filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0[aout]")
    cmd += [
        "-filter_complex", ";".join(filters), "-map", "0:v", "-map", "[aout]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-r", "30",
        "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(target),
    ]
    run(cmd)
    length = duration(target)
    print(f"built {target} ({length:.1f}s, {target.stat().st_size / 1e6:.1f} MB)")
    if length >= LIMIT:
        print(f"WARNING: {length:.0f}s is over the {LIMIT}s limit. Shorten the narration in scenes.py.")


if __name__ == "__main__":
    step = sys.argv[1] if len(sys.argv) > 1 else "help"
    steps = {"narrate": [narrate], "record": [record], "build": [build], "all": [narrate, record, build]}
    if step not in steps:
        print(__doc__)
    else:
        for part in steps[step]:
            part()
