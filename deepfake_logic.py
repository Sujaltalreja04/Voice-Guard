import librosa
import numpy as np
import base64
import io
import os

def detect_ai_voice(audio_bytes):
    try:
        # Load audio from bytes
        y, sr = librosa.load(io.BytesIO(audio_bytes), sr=None)
        
        # 1. Analyze Spectral Flatness (Higher Flatness = More 'Digital Buzz')
        flatness = np.mean(librosa.feature.spectral_flatness(y=y))
        
        # 2. Analyze Pitch Stability (AI is often 'Too Perfect')
        pitches, magnitudes = librosa.piptrack(y=y, sr=sr)
        pitch_std = np.std(pitches[pitches > 0]) if np.any(pitches > 0) else 0
        
        # 3. MFCC Analysis (Mel-frequency cepstral coefficients)
        mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=13)
        mfcc_var = np.mean(np.var(mfcc, axis=1))

        # --- HEURISTIC SCORING ---
        # AI voices typically have:
        # - Lower Pitch Variance (pitch_std < 50-100)
        # - Specific MFCC variance patterns
        # - Higher Spectral Flatness in synthesized regions
        
        ai_score = 0
        reasons = []

        if pitch_std < 120: 
            ai_score += 0.4
            reasons.append("Unnatural pitch stability detected (Robotic cadence)")
        
        if flatness > 0.01:
            ai_score += 0.3
            reasons.append("High spectral flatness / Digital noise detected")

        if mfcc_var < 500:
            ai_score += 0.3
            reasons.append("Predictable mel-frequency patterns (Synthetic signature)")

        # Normalize score
        confidence = min(max(ai_score, 0.1), 0.98)
        classification = "AI-Generated" if confidence > 0.6 else "Human-Generated"
        
        return {
            "classification": classification,
            "confidence": round(confidence, 2),
            "reasons": reasons,
            "metrics": {
                "pitch_std": round(float(pitch_std), 2),
                "flatness": round(float(flatness), 4)
            }
        }
    except Exception as e:
        print(f"Deepfake Logic Error: {e}")
        return None
