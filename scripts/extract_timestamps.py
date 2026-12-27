"""
Extract word-by-word timestamps from voiceover audio using faster-whisper
and map them into the 5 Hitawa 3D cutaway visual stages in src/timeline.json.
"""
import json
import os
import subprocess
import sys

def get_duration(audio_path: str) -> float:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", audio_path
        ],
        text=True,
    ).strip()
    return float(out)

def main():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    audio_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(base_dir, "voiceover.mp3")
    if not os.path.exists(audio_path):
        for ext in ("voiceover.wav", "voiceover.m4a"):
            alt = os.path.join(base_dir, ext)
            if os.path.exists(alt):
                audio_path = alt
                break
    if not os.path.exists(audio_path):
        print(f"Audio file not found: {audio_path}", file=sys.stderr)
        sys.exit(1)

    naskah_path = os.path.join(base_dir, "src", "naskah_hitawa.json")
    with open(naskah_path, "r", encoding="utf-8") as f:
        naskah = json.load(f)

    from faster_whisper import WhisperModel
    duration = get_duration(audio_path)
    model = WhisperModel("small", compute_type="int8")
    segments, _ = model.transcribe(audio_path, word_timestamps=True, language="id")

    words = []
    for seg in segments:
        for w in getattr(seg, "words", []) or []:
            words.append({
                "word": w.word.strip(),
                "start": round(float(w.start), 3),
                "end": round(float(w.end), 3),
            })

    # Map the 20 beats proportionally by character weight across audio duration
    total_chars = sum(len(b["narasi"]) for b in naskah["baris"])
    beats = []
    cur = 0.0
    for b in naskah["baris"]:
        bdur = (len(b["narasi"]) / max(1, total_chars)) * duration
        beats.append({
            "id": b["id"],
            "tahap": b["tahap"],
            "bagian": b["bagian"],
            "teks_layar": b["teks_layar"],
            "sumber": b.get("sumber"),
            "start": round(cur, 3),
            "end": round(cur + bdur, 3),
        })
        cur += bdur

    names = ["start", "middle_1", "middle_2", "near_end", "ending"]
    labels = [
        "Hook: Kenapa Sendi Bunyi & Kaku?",
        "Cutaway: Pelumas Sinovial & Kemenkes",
        "Aksi: Gerak Lembut & MedlinePlus",
        "Klimaks: Rangkuman & Waspada Dokter",
        "Penutup: Susu Etawa + Jahe (Hitawa)",
    ]
    scenes = []
    for idx in range(5):
        group = [b for b in beats if b["tahap"] == idx + 1]
        scenes.append({
            "id": names[idx],
            "label": labels[idx],
            "start": group[0]["start"],
            "end": group[-1]["end"],
        })

    out_path = os.path.join(base_dir, "src", "timeline.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(
            {"duration": round(duration, 3), "scenes": scenes, "beats": beats, "words": words},
            f, ensure_ascii=False, indent=2
        )
    print(f"Wrote {out_path} ({len(words)} words, {len(beats)} beats, {duration:.2f}s)")

if __name__ == "__main__":
    main()
