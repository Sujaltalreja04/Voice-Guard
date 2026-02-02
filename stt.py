from faster_whisper import WhisperModel

model = WhisperModel("base")

def speech_to_text(audio_path):
    try:
        segments, info = model.transcribe(audio_path)
        text = ""
        # segments is a generator, so we need to iterate
        for seg in segments:
            text += seg.text
        return {"text": text, "language": info.language, "probability": info.language_probability}
    except Exception as e:
        print("STT ERROR:", e)
        return {"text": "", "language": "en", "probability": 0}
