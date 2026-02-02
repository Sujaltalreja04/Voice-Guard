from fastapi import FastAPI, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fraud_engine import analyze_call
import shutil
import os
import asyncio
import time
from dotenv import load_dotenv
from pydantic import BaseModel
from deepfake_logic import detect_ai_voice
from stt import speech_to_text
import base64
import requests
import json

app = FastAPI()
load_dotenv()

class DeepfakeRequest(BaseModel):
    audio_base64: str # Base64 encoded MP3

@app.post("/detect-deepfake")
async def deepfake_detection(req: DeepfakeRequest):
    temp_path = f"df_temp_{int(time.time())}.mp3"
    try:
        # 1. Decode Audio and Save Temp
        audio_data = base64.b64decode(req.audio_base64)
        with open(temp_path, "wb") as f:
            f.write(audio_data)
        
        # 2. Acoustic Analysis
        analysis = detect_ai_voice(audio_data)
        if not analysis:
            raise Exception("Acoustic analysis engine failed")
        
        # 3. Multilingual Content Analysis (Transcription)
        stt_result = speech_to_text(temp_path)
        transcript = stt_result.get('text', "")
        detected_lang_code = stt_result.get('language', "en")

        # 4. Multilingual LLM Explanation (Ollama - Aya for everything)
        prompt = f"""
        Acoustic Analysis: {analysis['classification']}
        Stats: {json.dumps(analysis)}
        Transcript: "{transcript}"
        Language: {detected_lang_code}

        Task: Justify if this is AI or Human. Use {detected_lang_code} and English.
        Return ONLY JSON: {{"explanation": "<reasoning>", "language_name": "<full name>"}}
        """
        
        explanation = "Analysis complete."
        lang_name = detected_lang_code
        
        try:
            api_key = os.getenv("OPENROUTER_API_KEY")
            if api_key:
                llm_res = requests.post(
                    "https://openrouter.ai/api/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "HTTP-Referer": "https://localhost:3000",
                        "X-Title": "Deepfake Detection App",
                    },
                    json={
                        "model": "google/gemini-2.0-flash-lite-preview-02-05:free",
                        "messages": [{"role": "user", "content": prompt}],
                        "response_format": {"type": "json_object"}
                    },
                    timeout=20
                )
                if llm_res.status_code == 200:
                    llm_data = llm_res.json()
                    llm_content = llm_data['choices'][0]['message']['content']
                    llm_parsed = json.loads(llm_content)
                    explanation = llm_parsed.get("explanation", explanation)
                    lang_name = llm_parsed.get("language_name", lang_name)
                else:
                    print(f"OpenRouter Error in main.py: {llm_res.text}")
        except Exception as le:
            print("Language Model Parsing Error:", le)

        return {
            "classification": analysis['classification'],
            "confidence_score": analysis['confidence'],
            "explanation": explanation,
            "detected_language": lang_name,
            "transcript": transcript
        }
    except Exception as e:
        import traceback
        traceback.print_exc()
        return {
            "classification": "Analysis Failed",
            "confidence_score": 0,
            "detected_language": "Unknown",
            "explanation": f"System Error: {str(e)}"
        }
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)

# Existing WebSocket and other ports...
@app.post("/analyze/")
async def analyze(file: UploadFile):
    path = "temp.wav"
    with open(path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    result = analyze_call(path)
    return result

@app.websocket("/ws/analyze")
async def websocket_endpoint(websocket: WebSocket):
    print("New WebSocket connection request...")
    await websocket.accept()
    print("WebSocket accepted.")
    session_id = str(int(time.time()))
    temp_filename = f"stream_{session_id}.webm"
    
    # Create the file
    with open(temp_filename, "wb"):
        pass

    try:
        while True:
            data = await websocket.receive_bytes()
            print(f"Received audio chunk: {len(data)} bytes")
            
            # Append received audio chunk
            with open(temp_filename, "ab") as f:
                f.write(data)

            # Run analysis in a thread
            read_temp = f"read_{temp_filename}.webm"
            shutil.copy(temp_filename, read_temp)
            
            try:
                print("Running analysis...")
                start_ts = time.time()
                # Use to_thread to keep the websocket responsive
                result = await asyncio.to_thread(analyze_call, read_temp)
                print(f"Analysis complete in {time.time() - start_ts:.2f}s: {result}")
                await websocket.send_json(result)
            except Exception as e:
                import traceback
                traceback.print_exc()
                print(f"Analysis Error: {e}")
                await websocket.send_json({"status": "processing", "error": str(e)})
            finally:
                if os.path.exists(read_temp):
                    os.remove(read_temp)
                    
    except WebSocketDisconnect:
        print("Client disconnected")
    except Exception as e:
        import traceback
        traceback.print_exc()
        print(f"Connection error: {e}")
    finally:
        if os.path.exists(temp_filename):
            os.remove(temp_filename)

app.mount("/", StaticFiles(directory="static", html=True), name="static")
