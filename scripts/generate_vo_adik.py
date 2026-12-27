"""
Generate Indonesian Voice Over per beat (b01..b20) using VoxCPM2 voice cloning ("suara adik")
for Google Colab T4 GPU, trim silence + speed 1.08x (matching Hitawa retention style),
concat into voiceover.wav, and build synchronized src/timeline.json.
"""
import argparse
import inspect
import json
import os
import re
import subprocess
import sys
import numpy as np

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE_DIR)

VOWELS = set("aiueoAIUEO")
SPEECH_FILTER = (
    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,"
    "areverse,"
    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,"
    "areverse,"
    "atempo=1.08"
)
SCENE_NAMES = ["start", "middle_1", "middle_2", "near_end", "ending"]
SCENE_LABELS = [
    "Hook: Kenapa Sendi Bunyi & Kaku?",
    "Cutaway: Pelumas Sinovial & Kemenkes",
    "Aksi: Gerak Lembut & MedlinePlus",
    "Klimaks: Rangkuman & Waspada Dokter",
    "Penutup: Susu Etawa + Jahe (Hitawa)",
]


def probe_duration(path: str) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            path,
        ],
        text=True,
    ).strip()
    return float(out)


def install_torchaudio_soundfile_fallback() -> None:
    """Prevent libtorchcodec runtime failures in Colab Python 3.12/3.13 by falling back to soundfile."""
    import soundfile as sf
    import torch
    import torchaudio

    try:
        if hasattr(torchaudio, "set_audio_backend"):
            torchaudio.set_audio_backend("soundfile")
    except Exception:
        pass

    orig_load = torchaudio.load

    def safe_load(uri, *args, **kwargs):
        try:
            return orig_load(uri, *args, **kwargs)
        except Exception:
            data, sr = sf.read(str(uri), always_2d=True)
            tensor = torch.from_numpy(data.T.copy()).float()
            return tensor, sr

    torchaudio.load = safe_load


def estimate_word_timings(text: str, beat_start: float, beat_dur: float) -> list[dict]:
    """Distribute word spans inside the trimmed beat using syllable/punctuation weights."""
    tokens = text.split()
    if not tokens:
        return []
    pad = min(0.05, beat_dur * 0.05)
    usable = max(0.08, beat_dur - 2.0 * pad)

    weights = []
    for tok in tokens:
        letters = re.sub(r"[^A-Za-z0-9]", "", tok)
        vowels = sum(1 for ch in letters if ch in VOWELS)
        base_w = max(0.6, vowels + 0.35 * len(letters))
        pause_w = 0.35 if tok.endswith((".", "?", "!")) else (0.20 if tok.endswith((",", ";", ":")) else 0.0)
        weights.append((base_w, pause_w))

    total_w = sum(bw + pw for bw, pw in weights)
    t_cur = beat_start + pad
    words = []
    for tok, (bw, pw) in zip(tokens, weights):
        spoken_dur = usable * (bw / total_w)
        pause_dur = usable * (pw / total_w)
        w_start = round(t_cur, 3)
        w_end = round(t_cur + max(0.06, spoken_dur), 3)
        words.append({"word": tok, "start": w_start, "end": w_end})
        t_cur += spoken_dur + pause_dur
    return words


def load_voxcpm_model():
    import torch
    from voxcpm import VoxCPM

    if torch.cuda.is_available():
        gpu_name = torch.cuda.get_device_name(0)
        print(f"GPU CUDA aktif: {gpu_name}")
    else:
        print("PERINGATAN: CUDA GPU tidak terdeteksi — aktifkan T4 GPU di Colab agar VoxCPM2 cepat!")

    sig = inspect.signature(VoxCPM.from_pretrained)
    kwargs = {}
    if "load_denoiser" in sig.parameters:
        kwargs["load_denoiser"] = False
    if "optimize" in sig.parameters:
        kwargs["optimize"] = False
    return VoxCPM.from_pretrained("openbmb/VoxCPM2", **kwargs)


def process_clip(raw_wav: str, out_wav: str) -> float:
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", raw_wav, "-af", SPEECH_FILTER, "-ar", "48000", "-ac", "2", out_wav],
        check=True,
    )
    dur = probe_duration(out_wav)
    if dur <= 0.25:
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", raw_wav, "-af", "atempo=1.08", "-ar", "48000", "-ac", "2", out_wav],
            check=True,
        )
        dur = probe_duration(out_wav)
    return dur


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--ref", default=os.path.join("suara", "adik.wav"), help="File WAV suara acuan")
    p.add_argument("--ref-text", default=os.path.join("suara", "adik.txt"), help="File transkrip acuan")
    p.add_argument("--cfg", type=float, default=2.0)
    p.add_argument("--steps", type=int, default=10)
    args = p.parse_args()

    if not os.path.exists(args.ref):
        sys.exit(f"Rekaman suara acuan tidak ditemukan: {args.ref}")
    if not os.path.exists(args.ref_text):
        sys.exit(f"Transkrip suara acuan tidak ditemukan: {args.ref_text}")

    with open(args.ref_text, "r", encoding="utf-8") as f:
        ref_text = f.read().strip()
    with open("src/naskah_hitawa.json", "r", encoding="utf-8") as f:
        naskah = json.load(f)

    baris = naskah.get("baris") or naskah.get("adegan")
    if not baris:
        sys.exit("Naskah tidak memiliki daftar 'baris'")

    install_torchaudio_soundfile_fallback()
    import soundfile as sf

    print("Memuat model openbmb/VoxCPM2 untuk kloning suara adik...")
    model = load_voxcpm_model()
    sr = getattr(getattr(model, "tts_model", None), "sample_rate", 48000)

    os.makedirs("vo_parts", exist_ok=True)
    for stale in ("voiceover.mp3", "voiceover.m4a"):
        if os.path.exists(stale):
            os.remove(stale)

    all_words = []
    beats = []
    part_files = []
    cur = 0.0

    for item in baris:
        sid = item["id"]
        teks = item["narasi"].strip()
        raw_wav = os.path.join("vo_parts", f"{sid}_raw.wav")
        proc_wav = os.path.join("vo_parts", f"{sid}.wav")

        print(f"[VO suara adik] {sid}: {teks[:65]}{'...' if len(teks) > 65 else ''}", flush=True)
        wav = model.generate(
            text=teks,
            prompt_wav_path=args.ref,
            prompt_text=ref_text,
            reference_wav_path=args.ref,
            cfg_value=args.cfg,
            inference_timesteps=args.steps,
        )
        arr = wav.detach().cpu().numpy() if hasattr(wav, "detach") else np.asarray(wav)
        arr = np.asarray(arr, dtype=np.float32)
        if arr.ndim == 2:
            arr = arr[0] if arr.shape[0] <= 2 and arr.shape[1] > 2 else arr[:, 0]
        elif arr.ndim > 2:
            arr = arr.reshape(-1)
        sf.write(raw_wav, arr, sr)

        dur = process_clip(raw_wav, proc_wav)
        all_words.extend(estimate_word_timings(teks, cur, dur))
        beats.append(
            {
                "id": sid,
                "tahap": item["tahap"],
                "bagian": item.get("bagian"),
                "teks_layar": item["teks_layar"],
                "sumber": item.get("sumber"),
                "start": round(cur, 3),
                "end": round(cur + dur, 3),
            }
        )
        part_files.append(proc_wav)
        cur += dur
        print(f"   -> {sid}.wav selesai ({dur:.2f}s)", flush=True)

    with open("vo_list.txt", "w", encoding="utf-8") as lf:
        for pf in part_files:
            lf.write(f"file '{os.path.join(BASE_DIR, pf)}'\n")

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            "vo_list.txt",
            "-af",
            "apad=pad_dur=1",
            "-ar",
            "48000",
            "-ac",
            "2",
            "voiceover.wav",
        ],
        check=True,
    )

    final_dur = probe_duration("voiceover.wav")
    beats[-1]["end"] = round(final_dur, 3)

    scenes = []
    for idx in range(5):
        group = [b for b in beats if b["tahap"] == idx + 1]
        scenes.append(
            {
                "id": SCENE_NAMES[idx],
                "label": SCENE_LABELS[idx],
                "start": group[0]["start"],
                "end": group[-1]["end"],
            }
        )

    with open("src/timeline.json", "w", encoding="utf-8") as tf:
        json.dump(
            {"duration": round(final_dur, 3), "scenes": scenes, "beats": beats, "words": all_words},
            tf,
            ensure_ascii=False,
            indent=2,
        )
    print(f"Selesai: voiceover.wav + src/timeline.json ({len(all_words)} kata, {final_dur:.2f}s)")


if __name__ == "__main__":
    main()
