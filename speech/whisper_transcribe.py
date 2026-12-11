#!/usr/bin/env python3

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path
from typing import Any, Iterable

DEFAULT_MODEL = "small"
ALLOWED_MODELS = ("base", "small", "medium", "turbo")

MAX_LINE_CHARS = 42
MAX_LINES = 2
MAX_CUE_SECONDS = 6.0
MIN_CUE_SECONDS = 0.7
PAUSE_BREAK_SECONDS = 0.6
MAX_WORDS_PER_CUE = 8
SENTENCE_END = (".", "!", "?", "…", "。", "！", "？")
CLAUSE_END = (",", ";", ":", "—", "–")


def status(message: str) -> None:
    print(message, flush=True)


def format_timestamp(seconds: float) -> str:
    total_milliseconds = max(0, round(float(seconds) * 1000))
    hours, remainder = divmod(total_milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    secs, millis = divmod(remainder, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def clean_text(value: Any) -> str:
    return " ".join(str(value or "").replace("\n", " ").split())


def collect_words(segments: Iterable[dict[str, Any]]) -> list[tuple[float, float, str]]:
    words: list[tuple[float, float, str]] = []
    for segment in segments:
        segment_words = segment.get("words") or []
        usable = []
        for word in segment_words:
            text = clean_text(word.get("word", ""))
            if not text:
                continue
            start = float(word.get("start", segment.get("start", 0.0)))
            end = float(word.get("end", start))
            usable.append((start, max(end, start), text))
        if usable:
            words.extend(usable)
            continue
        text = clean_text(segment.get("text", ""))
        start = float(segment.get("start", 0.0))
        end = float(segment.get("end", start))
        if text and end > start:
            parts = text.split(" ")
            step = (end - start) / len(parts)
            for index, part in enumerate(parts):
                words.append((start + index * step, start + (index + 1) * step, part))
    return words


def text_length(words: list[tuple[float, float, str]]) -> int:
    return len(" ".join(word[2] for word in words))


def wrap_lines(text_words: list[str]) -> str:
    text = " ".join(text_words)
    if len(text) <= MAX_LINE_CHARS or len(text_words) < 2:
        return text
    best_index, best_score = 1, None
    for index in range(1, len(text_words)):
        first = " ".join(text_words[:index])
        second = " ".join(text_words[index:])
        overflow = max(0, len(first) - MAX_LINE_CHARS) + max(0, len(second) - MAX_LINE_CHARS)
        score = overflow * 100 + abs(len(first) - len(second))
        if first.endswith(CLAUSE_END + SENTENCE_END):
            score -= 8
        if best_score is None or score < best_score:
            best_index, best_score = index, score
    return " ".join(text_words[:best_index]) + "\n" + " ".join(text_words[best_index:])


def balance_short_tails(cues: list[list[tuple[float, float, str]]], max_chars: int) -> list[list[tuple[float, float, str]]]:
    result: list[list[tuple[float, float, str]]] = []
    for cue in cues:
        if result and text_length(cue) < 16 and cue[0][0] - result[-1][-1][1] < PAUSE_BREAK_SECONDS:
            previous = result[-1]
            if previous[-1][2].endswith(SENTENCE_END):
                result.append(cue)
                continue
            merged = previous + cue
            if text_length(merged) <= max_chars and merged[-1][1] - merged[0][0] <= MAX_CUE_SECONDS:
                result[-1] = merged
                continue
            best, best_score = 1, None
            for index in range(1, len(merged)):
                first, second = text_length(merged[:index]), text_length(merged[index:])
                if first > max_chars or second > max_chars:
                    continue
                score = abs(first - second) - (6 if merged[index - 1][2].endswith(CLAUSE_END) else 0)
                if best_score is None or score < best_score:
                    best, best_score = index, score
            if best_score is not None:
                result[-1] = merged[:best]
                result.append(merged[best:])
                continue
        result.append(cue)
    return result


def group_by_words(words: list[tuple[float, float, str]], max_words: int) -> list[list[tuple[float, float, str]]]:
    cues: list[list[tuple[float, float, str]]] = []
    current: list[tuple[float, float, str]] = []
    for word in words:
        if current:
            gap = word[0] - current[-1][1]
            if (len(current) >= max_words or current[-1][2].endswith(SENTENCE_END)
                    or gap >= PAUSE_BREAK_SECONDS or word[1] - current[0][0] > MAX_CUE_SECONDS):
                cues.append(current)
                current = []
        current.append(word)
    if current:
        cues.append(current)
    return cues


def build_cues(words: list[tuple[float, float, str]], max_words: int = 0) -> list[tuple[float, float, str]]:
    if max_words > 0:
        return finish_cues(group_by_words(words, max_words))
    max_chars = MAX_LINE_CHARS * MAX_LINES
    cues: list[list[tuple[float, float, str]]] = []
    current: list[tuple[float, float, str]] = []
    for word in words:
        if current:
            gap = word[0] - current[-1][1]
            duration = word[1] - current[0][0]
            too_long = text_length(current + [word]) > max_chars or duration > MAX_CUE_SECONDS
            previous = current[-1][2]
            long_enough = current[-1][1] - current[0][0] >= MIN_CUE_SECONDS
            natural = long_enough and (previous.endswith(SENTENCE_END) or gap >= PAUSE_BREAK_SECONDS)
            if too_long and not natural:
                cut = 0
                for index in range(len(current) - 1, max(0, len(current) // 2 - 1), -1):
                    if current[index - 1][2].endswith(CLAUSE_END + SENTENCE_END):
                        cut = index
                        break
                if cut:
                    cues.append(current[:cut])
                    current = current[cut:]
                else:
                    cues.append(current)
                    current = []
            elif natural:
                cues.append(current)
                current = []
        current.append(word)
    if current:
        cues.append(current)
    return finish_cues(balance_short_tails(cues, max_chars))


def finish_cues(cues: list[list[tuple[float, float, str]]]) -> list[tuple[float, float, str]]:
    result: list[tuple[float, float, str]] = []
    for cue_words in cues:
        start = cue_words[0][0]
        end = cue_words[-1][1]
        text = wrap_lines([word[2] for word in cue_words])
        if text:
            result.append((start, max(end, start + 0.04), text))

    for index in range(len(result)):
        start, end, text = result[index]
        if end - start < MIN_CUE_SECONDS:
            limit = result[index + 1][0] if index + 1 < len(result) else end + MIN_CUE_SECONDS
            end = min(start + MIN_CUE_SECONDS, max(end, limit))
        if index + 1 < len(result) and end > result[index + 1][0]:
            end = result[index + 1][0]
        if end > start:
            result[index] = (start, end, text)
    return [cue for cue in result if cue[1] > cue[0]]


def write_srt_atomic(output_path: Path, cues: list[tuple[float, float, str]]) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = output_path.with_name(output_path.name + ".tmp")
    try:
        with temporary_path.open("w", encoding="utf-8", newline="\n") as stream:
            for index, (start, end, text) in enumerate(cues, 1):
                stream.write(
                    f"{index}\n{format_timestamp(start)} --> {format_timestamp(end)}\n{text}\n\n"
                )
        os.replace(temporary_path, output_path)
    finally:
        try:
            temporary_path.unlink(missing_ok=True)
        except OSError:
            pass


def write_words_json(path: Path, words: list[tuple[float, float, str]]) -> None:
    import json

    path.parent.mkdir(parents=True, exist_ok=True)
    data = [{"start": round(start, 3), "end": round(end, 3), "text": text} for start, end, text in words]
    temporary = path.with_name(path.name + ".tmp")
    with temporary.open("w", encoding="utf-8") as stream:
        json.dump(data, stream, ensure_ascii=False)
    os.replace(temporary, path)


def model_download_root(whisper: Any, model_name: str, preferred: str | None) -> str | None:
    try:
        filename = os.path.basename(whisper._MODELS[model_name])
    except Exception:
        return preferred
    legacy = os.path.join(os.path.expanduser("~"), ".cache", "whisper")
    if os.path.isfile(os.path.join(legacy, filename)):
        return legacy
    return preferred


def load_segment(audio_path: Path, start: float, duration: float) -> Any:
    import numpy as np

    command = [
        "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error",
        "-ss", f"{max(0.0, start):.3f}", "-t", f"{duration:.3f}", "-i", str(audio_path),
        "-vn", "-f", "s16le", "-ac", "1", "-acodec", "pcm_s16le", "-ar", "16000", "-",
    ]
    try:
        raw = subprocess.run(command, capture_output=True, check=True).stdout
    except subprocess.CalledProcessError as error:
        message = error.stderr.decode("utf-8", "replace").strip().splitlines()
        raise RuntimeError(message[-1] if message else "FFmpeg could not read the selected part") from error
    return np.frombuffer(raw, np.int16).flatten().astype(np.float32) / 32768.0


def shift_segments(segments: list[dict[str, Any]], offset: float) -> None:
    if not offset:
        return
    for segment in segments:
        for key in ("start", "end"):
            if key in segment:
                segment[key] = float(segment[key]) + offset
        for word in segment.get("words") or []:
            for key in ("start", "end"):
                if key in word:
                    word[key] = float(word[key]) + offset


def transcribe(audio_path: Path, output_path: Path, model_name: str, language: str | None,
               models_dir: str | None, start: float = 0.0, duration: float = 0.0,
               max_words: int = 0, words_json: str | None = None) -> int:
    try:
        import torch
        import whisper
    except ImportError as error:
        raise RuntimeError("openai-whisper is not installed") from error

    device = "cuda" if torch.cuda.is_available() else "cpu"
    status(f"STATUS:LOADING_MODEL:{model_name}:{device}")
    root = model_download_root(whisper, model_name, models_dir)
    if root:
        os.makedirs(root, exist_ok=True)
    model = whisper.load_model(model_name, device=device, download_root=root)

    audio: Any = str(audio_path)
    offset = 0.0
    if duration > 0:
        audio = load_segment(audio_path, start, duration)
        offset = max(0.0, start)
        if not len(audio):
            raise RuntimeError("No speech was detected in the selected media")

    status("STATUS:TRANSCRIBING")
    result = model.transcribe(
        audio,
        task="transcribe",
        language=language,
        verbose=False,
        temperature=(0.0, 0.2, 0.4),
        beam_size=5,
        patience=1.0,
        condition_on_previous_text=True,
        word_timestamps=True,
        hallucination_silence_threshold=1.0,
        fp16=device == "cuda",
    )

    segments = result.get("segments", [])
    shift_segments(segments, offset)
    words = collect_words(segments)
    cues = build_cues(words, max_words)
    if words_json:
        write_words_json(Path(words_json), words)
    if not cues:
        raise RuntimeError("No speech was detected in the selected media")

    write_srt_atomic(output_path, cues)
    status(f"STATUS:DONE:{len(cues)}:{result.get('language', 'unknown')}")
    return len(cues)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="FastTools Speech2Subs transcription")
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--model", default=os.environ.get("FASTTOOLS_WHISPER_MODEL") or DEFAULT_MODEL)
    parser.add_argument("--language", default="")
    parser.add_argument("--models-dir", default="")
    parser.add_argument("--start", type=float, default=0.0, help="seconds into the file to start at")
    parser.add_argument("--duration", type=float, default=0.0, help="seconds to recognize; 0 = whole file")
    parser.add_argument("--max-words", type=int, default=0, help="words per subtitle; 0 = readable lines")
    parser.add_argument("--words-json", default="", help="also save word timings to this JSON file")
    args = parser.parse_args(argv[1:])

    if args.model not in ALLOWED_MODELS:
        print(f"ERROR: Unsupported model: {args.model}", file=sys.stderr)
        return 2
    if args.max_words < 0 or args.max_words > MAX_WORDS_PER_CUE:
        print(f"ERROR: --max-words must be 0..{MAX_WORDS_PER_CUE}", file=sys.stderr)
        return 2
    language = (args.language or "").strip().lower()
    if language in ("", "auto"):
        language = (os.environ.get("FASTTOOLS_WHISPER_LANGUAGE") or "").strip().lower()
    if language in ("", "auto"):
        language = None

    audio_path = Path(args.input).expanduser()
    output_path = Path(args.output).expanduser()
    if not audio_path.is_file():
        print(f"ERROR: Input file was not found: {audio_path}", file=sys.stderr)
        return 2

    try:
        transcribe(audio_path, output_path, args.model, language, args.models_dir or None,
                   max(0.0, args.start), max(0.0, args.duration), args.max_words,
                   args.words_json or None)
        return 0
    except KeyboardInterrupt:
        print("ERROR: Transcription was cancelled", file=sys.stderr)
        return 130
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
