import os
import requests
import json

# Fallback keywords
fraud_keywords = ["otp", "urgent", "kyc", "bank", "prize", "blocked", "verify", "expire", "card", "cvv"]

def get_keyword_score(text):
    score = 0
    text_lower = text.lower()
    for word in fraud_keywords:
        if word in text_lower:
            score += 1
    # Cap at 1.0
    return min(score / 3, 1.0)

def text_fraud_score(text):
    if not text or len(text) < 5:
        return {"fraud_score": 0.0, "reason": "Silence", "detected_keywords": []}

    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        return {"fraud_score": get_keyword_score(text), "reason": "API Key Missing", "detected_keywords": []}

    try:
        response = requests.post(
            url="https://openrouter.ai/api/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "HTTP-Referer": "https://localhost:3000", # Optional, for OpenRouter rankings
                "X-Title": "Fraud Detection App", # Optional
            },
            json={
                "model": "google/gemini-2.0-flash-lite-preview-02-05:free",
                "messages": [
                    {
                        "role": "system",
                        "content": "You are a fraud detection expert. Analyze the transcript. Return ONLY JSON: {\"fraud_score\": <0.0-1.0>, \"reason\": \"<brief explanation>\", \"detected_keywords\": [<list of risk words>]}. No other text."
                    },
                    {
                        "role": "user",
                        "content": text
                    }
                ],
                "response_format": {"type": "json_object"}
            },
            timeout=20
        )
        
        if response.status_code == 200:
            result = response.json()
            content = result['choices'][0]['message']['content']
            return json.loads(content.strip())
        
        print(f"OpenRouter Error: {response.text}")
        return {"fraud_score": get_keyword_score(text), "reason": "AI Error", "detected_keywords": []}
    except Exception as e:
        print(f"Exception: {e}")
        return {"fraud_score": get_keyword_score(text), "reason": "API Offline", "detected_keywords": []}
