import os
from stt import speech_to_text
from nlp_model import text_fraud_score
from audio_model import audio_fraud_score
from deepfake_logic import detect_ai_voice

def analyze_call(audio_path):
    # High-Speed Multi-Layer Agentic Engine
    
    # 1. Read Bytes for Deepfake Detection
    with open(audio_path, "rb") as f:
        audio_bytes = f.read()
    
    # 2. Authenticity Analysis (Deepfake)
    df_result = detect_ai_voice(audio_bytes)
    is_ai = False
    ai_conf = 0
    if df_result:
        is_ai = df_result.get('classification') == "AI-Generated"
        ai_conf = df_result.get('confidence', 0)
    else:
        print("Warning: Deepfake logic returned None")
    
    # 3. Transcribe (Local Whisper)
    stt_data = speech_to_text(audio_path)
    text = stt_data.get("text", "")
    detected_lang = stt_data.get("language", "en")
    
    # 4. Contextual Analysis (Local Ollama)
    t_data = text_fraud_score(text) 
    t_score = t_data.get("fraud_score", 0.0)
    
    # 5. Acoustic Stress Analysis
    a_data = audio_fraud_score(audio_path)
    a_score = a_data.get("score", 0.0)

    # Agentic Decision Matrix:
    # If it's AI generated, we spike the fraud score immediately
    final = (t_score * 0.5) + (a_score * 0.2)
    if is_ai:
        final += 0.3 # Heavy penalty for synthetic voices

    return {
        "text": text,
        "fraud_score": min(final, 1.0),
        "stress_score": a_data.get("stress", 0),
        "is_ai": is_ai,
        "ai_confidence": ai_conf,
        "reason": f"{'AI-VOICE DETECTED. ' if is_ai else ''}{t_data.get('reason', 'Scanning...')}",
        "keywords": t_data.get("detected_keywords", [])
    }
