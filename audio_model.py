import librosa
import numpy as np

def audio_fraud_score(audio_path):
    try:
        # Load with librosa. Note: WebM support depends on installed backends (ffmpeg).
        # warn=False suppresses some warnings
        y, sr = librosa.load(audio_path, sr=None)
        if len(y) == 0:
            return {"score": 0, "stress": 0}
            
        energy = np.mean(librosa.feature.rms(y=y))
        zcr = np.mean(librosa.feature.zero_crossing_rate(y))

        # Heuristic for "Stress" or "Aggression"
        # High energy + High Zero Crossing Rate often indicates yelling or fast speech
        stress = min((energy * 500) + (zcr * 200), 100)

        score = 0
        if energy > 0.02:
            score += 0.4
        if zcr > 0.08:
            score += 0.4
        
        # Normalize score to max 1.0
        score = min(score, 1.0)

        return {"score": score, "stress": stress}
    except Exception as e:
        # This is expected for very short chunks or unsupported formats
        # print("AUDIO MODEL ERROR:", e) 
        return {"score": 0, "stress": 0}
