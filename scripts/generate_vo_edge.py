"""
Generate Indonesian Voice Over per beat (b01..b20) with edge-tts WordBoundary
and build synchronized src/timeline.json + voiceover.mp3 (no faster-whisper needed).
"""
import asyncio
import concurrent.futures
import json
import os
import subprocess

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE_DIR)


async def synth_all():
    import edge_tts

    with open("src/naskah_hitawa.json", "r", encoding="utf-8") as f:
        naskah = json.load(f)

    os.makedirs("vo_parts", exist_ok=True)
    all_words = []
    beats = []
    cur = 0.0
    part_files = []

    for b in naskah["baris"]:
        raw_mp3 = f"vo_parts/{b['id']}.mp3"
        comm = edge_tts.Communicate(
            b["narasi"],
            "id-ID-GadisNeural",
            rate="+8%",
            boundary="WordBoundary",
        )
        wb = []
        with open(raw_mp3, "wb") as f:
            async for chunk in comm.stream():
                if chunk["type"] == "audio":
                    f.write(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    w0 = chunk["offset"] / 10_000_000.0
                    wd = chunk["duration"] / 10_000_000.0
                    wb.append({
                        "word": chunk["text"],
                        "start": round(cur + w0, 3),
                        "end": round(cur + w0 + wd, 3),
                    })

        dur = float(subprocess.check_output(
            [
                "ffprobe", "-v", "error", "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1", raw_mp3,
            ],
            text=True,
        ).strip())

        if not wb:
            toks = b["narasi"].split()
            step = max(0.15, (dur - 0.1) / max(1, len(toks)))
            for i, tok in enumerate(toks):
                wb.append({
                    "word": tok,
                    "start": round(cur + i * step, 3),
                    "end": round(cur + (i + 0.9) * step, 3),
                })

        all_words.extend(wb)
        beats.append({
            "id": b["id"],
            "tahap": b["tahap"],
            "teks_layar": b["teks_layar"],
            "sumber": b.get("sumber"),
            "start": round(cur, 3),
            "end": round(cur + dur, 3),
        })
        part_files.append(raw_mp3)
        cur += dur

    with open("vo_list.txt", "w", encoding="utf-8") as lf:
        for p in part_files:
            lf.write(f"file '{os.path.join(BASE_DIR, p)}'\n")

    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", "vo_list.txt",
            "-af", "apad=pad_dur=1", "-ar", "48000", "-ac", "2", "voiceover.mp3",
        ],
        check=True,
    )

    final_dur = float(subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", "voiceover.mp3",
        ],
        text=True,
    ).strip())
    beats[-1]["end"] = round(final_dur, 3)

    labels = [
        "Hook: Kenapa Sendi Bunyi & Kaku?",
        "Cutaway: Pelumas Sinovial & Kemenkes",
        "Aksi: Gerak Lembut & MedlinePlus",
        "Klimaks: Rangkuman & Waspada Dokter",
        "Penutup: Susu Etawa + Jahe (Hitawa)",
    ]
    scenes = []
    for i in range(5):
        g = [b for b in beats if b["tahap"] == i + 1]
        scenes.append({
            "id": f"stage_{i+1}",
            "label": labels[i],
            "start": g[0]["start"],
            "end": g[-1]["end"],
        })

    with open("src/timeline.json", "w", encoding="utf-8") as tf:
        json.dump(
            {"duration": round(final_dur, 3), "scenes": scenes, "beats": beats, "words": all_words},
            tf, ensure_ascii=False, indent=2,
        )
    print(f"VO & timeline.json ready: {len(all_words)} words, {final_dur:.2f}s")


def main():
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        pool.submit(asyncio.run, synth_all()).result()


if __name__ == "__main__":
    main()
