class AudioStreamer {
    constructor() {
        this.socket = null;
        this.mediaRecorder = null;
        this.audioContext = null;
        this.analyser = null;
        this.source = null;
        this.isRecording = false;
        this.alertTriggered = false;

        // Data storage for report
        this.fullTranscript = "";
        this.historyData = [];

        this.startButton = document.getElementById('startBtn');
        this.stopButton = document.getElementById('stopBtn');
        this.dwnBtn = document.getElementById('dwnBtn');

        this.scoreValue = document.getElementById('scoreValue');
        this.statusObj = document.getElementById('statusObj');
        this.gaugeFill = document.getElementById('gaugeFill');
        this.reasonText = document.getElementById('reasonText');

        this.canvas = document.getElementById('visualizer');
        this.canvasCtx = this.canvas.getContext('2d');

        this.stressChartCtx = document.getElementById('stressChart').getContext('2d');
        this.stressChart = new Chart(this.stressChartCtx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [{
                    label: 'Voice Stress Level',
                    data: [],
                    borderColor: '#ff6384',
                    backgroundColor: 'rgba(255, 99, 132, 0.2)',
                    tension: 0.4,
                    fill: true
                }, {
                    label: 'Fraud Probability',
                    data: [],
                    borderColor: '#36a2eb',
                    backgroundColor: 'rgba(54, 162, 235, 0.2)',
                    tension: 0.4,
                    fill: true
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { display: false },
                    y: { beginAtZero: true, max: 100, grid: { color: '#30363d' } }
                },
                plugins: {
                    legend: { labels: { color: '#c9d1d9' } }
                }
            }
        });

        this.startButton.addEventListener('click', () => this.start());
        this.stopButton.addEventListener('click', () => this.stop());
        if (this.dwnBtn) this.dwnBtn.addEventListener('click', () => this.downloadReport());
    }

    async start() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

            // Visualizer setup
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            this.analyser = this.audioContext.createAnalyser();
            this.source = this.audioContext.createMediaStreamSource(stream);
            this.source.connect(this.analyser);
            this.drawVisualizer();

            const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            this.socket = new WebSocket(`${protocol}//${window.location.host}/ws/analyze`);

            this.socket.onopen = () => {
                this.addLog("Connected to server...");
                this.startRecording(stream);
            };

            this.socket.onmessage = (event) => {
                const data = JSON.parse(event.data);
                this.updateUI(data);
            };

            this.socket.onclose = () => {
                this.addLog("Connection closed.");
                this.stop();
            };

            this.isRecording = true;
            this.updateButtons();

        } catch (err) {
            console.error(err);
            alert("Error accessing microphone: " + err.message);
        }
    }

    startRecording(stream) {
        this.mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
        this.mediaRecorder.ondataavailable = async (e) => {
            if (e.data.size > 0 && this.socket.readyState === WebSocket.OPEN) {
                this.socket.send(e.data);
            }
        };
        this.mediaRecorder.start(2000);
    }

    stop() {
        if (!this.isRecording) return;

        this.isRecording = false;
        if (this.mediaRecorder) this.mediaRecorder.stop();
        if (this.socket) this.socket.close();
        if (this.audioContext) this.audioContext.close();
        if (this.source) this.source.mediaStream.getTracks().forEach(track => track.stop());

        this.updateButtons();
        if (this.dwnBtn) this.dwnBtn.disabled = false;
        this.addLog("Analysis stopped. Evidence Report ready.");
    }

    updateUI(data) {
        // data: {text, fraud_score, stress_score, reason, keywords}
        const score = data.fraud_score || 0;
        const stress = data.stress_score || 0;
        const percent = Math.round(score * 100);

        this.fullTranscript = data.text;

        // 1. Update Gauge
        const rotation = Math.min(180, percent * 1.8);
        this.gaugeFill.style.transform = `rotate(${rotation}deg)`;
        this.scoreValue.textContent = `${percent}%`;

        let color = '#238636';
        let text = 'SAFE';
        document.body.classList.remove('fraud-alert');

        if (score > 0.3) {
            color = '#d29922';
            text = 'SUSPICIOUS';
        }
        if (score > 0.5 || data.is_ai) {
            color = '#da3633';
            text = data.is_ai ? 'AI-VOICE DETECTED' : 'FRAUD DETECTED';
            document.body.classList.add('fraud-alert');

            if (!this.alertTriggered) {
                // Agentic Speech Intervention
                if (data.is_ai) {
                    this.speakAgent("Warning. A synthetic artificial voice has been detected. This conversation may be automated.");
                } else {
                    this.triggerAlert(text);
                }
                this.alertTriggered = true;
            }
        } else {
            if (score < 0.3) this.alertTriggered = false;
        }

        this.gaugeFill.style.background = color;
        this.statusObj.style.color = color;
        this.statusObj.textContent = text;

        // Add AI Label to UI if detected
        if (data.is_ai) {
            this.statusObj.innerHTML += ` <span style="font-size:0.6rem; vertical-align:middle; background:red; color:white; padding:2px 5px; border-radius:3px; margin-left:10px;">AI BOT</span>`;
        }
        if (this.reasonText) this.reasonText.innerText = data.reason || "Analyzing...";

        // 2. Update Transcript with Highlights
        if (data.text) {
            const transcriptBox = document.getElementById('transcriptLog');
            let htmlText = data.text;

            // Highlight detected keywords
            if (data.keywords && data.keywords.length > 0) {
                data.keywords.forEach(kw => {
                    const reg = new RegExp(`(${kw})`, 'gi');
                    htmlText = htmlText.replace(reg, '<span class="keyword-highlight">$1</span>');
                });
            }
            transcriptBox.innerHTML = htmlText;
        }

        // 3. Update Chart
        const now = new Date().toLocaleTimeString();
        if (this.stressChart.data.labels.length > 20) {
            this.stressChart.data.labels.shift();
            this.stressChart.data.datasets[0].data.shift();
            this.stressChart.data.datasets[1].data.shift();
        }
        this.stressChart.data.labels.push(now);
        this.stressChart.data.datasets[0].data.push(stress); // Voice Stress
        this.stressChart.data.datasets[1].data.push(percent); // Fraud Prob
        this.stressChart.update();

        // Save history
        this.historyData.push({
            time: now,
            fraud: percent,
            stress: stress,
            reason: data.reason
        });
    }

    speakAgent(text) {
        if ('speechSynthesis' in window) {
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 1.0;
            utterance.pitch = 0.8;
            window.speechSynthesis.speak(utterance);
        }
    }

    triggerAlert(msg) {
        // 1. Full Screen Overlay (Unique Feature: Cyber Lockdown UI)
        const overlay = document.createElement('div');
        overlay.className = 'alert-overlay';
        overlay.innerHTML = `
            <div class="alert-content">
                <div class="alert-title">⚠️ SYSTEM COMPROMISED</div>
                <div class="alert-sub">HIGH FRAUD PROBABILITY DETECTED</div>
                <div class="alert-sub" style="margin-top:20px; color:#ffaaaa;">${msg}</div>
                
                <div class="trace-bar"><div class="trace-fill"></div></div>
                <div style="margin-top:10px; font-size:0.8rem;">TRACING CALL SOURCE...</div>
                
                <button id="dismissBtn" style="margin-top:40px; background:white; color:black; border:none; padding:15px 30px; font-weight:bold; cursor:pointer;">DISMISS ALERT</button>
            </div>
        `;
        document.body.appendChild(overlay);

        // 2. Audio Alarm (Siren Loop)
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.type = 'square';
        osc.frequency.setValueAtTime(800, ctx.currentTime);
        // Siren LFO
        let now = ctx.currentTime;
        for (let i = 0; i < 10; i++) {
            osc.frequency.linearRampToValueAtTime(1200, now + 0.5);
            osc.frequency.linearRampToValueAtTime(800, now + 1.0);
            now += 1.0;
        }

        gain.gain.value = 0.3;
        osc.start();

        // 3. AI Voice Intervention (Unique Feature: TTS)
        if ('speechSynthesis' in window) {
            const utterance = new SpeechSynthesisUtterance("Warning. High probability of fraud detected. Do not share your banking details. This call is being recorded for evidence.");
            utterance.rate = 1.1;
            utterance.pitch = 0.9;
            utterance.volume = 1.0;
            window.speechSynthesis.speak(utterance);
        }

        // Dismiss Logic
        document.getElementById('dismissBtn').onclick = () => {
            document.body.removeChild(overlay);
            osc.stop();
            ctx.close();
            // Reset trigger after a cooldown
            setTimeout(() => { this.alertTriggered = false; }, 5000);
        };

        // Auto stop sound after 10s to prevent annoyance
        osc.stop(ctx.currentTime + 10);
    }

    downloadReport() {
        let report = `GUARDIAN AI - FRAUD DETECTION REPORT\n`;
        report += `Generated: ${new Date().toLocaleString()}\n`;
        report += `====================================\n\n`;
        report += `FINAL STATUS: ${this.statusObj.textContent}\n`;
        // Handle empty history
        const maxFraud = this.historyData.length ? Math.max(...this.historyData.map(h => h.fraud)) : 0;
        const maxStress = this.historyData.length ? Math.max(...this.historyData.map(h => h.stress)) : 0;

        report += `MAX FRAUD RISK: ${maxFraud}%\n`;
        report += `MAX STRESS LEVEL: ${maxStress}%\n\n`;
        report += `TRANSCRIPT EVIDENCE:\n`;
        report += `-------------------\n`;
        report += `${this.fullTranscript}\n\n`;
        report += `ANALYSIS LOG:\n`;
        report += `-------------\n`;
        this.historyData.forEach(entry => {
            report += `[${entry.time}] Risk: ${entry.fraud}% | Stress: ${entry.stress}% | Note: ${entry.reason}\n`;
        });

        const blob = new Blob([report], { type: 'text/plain' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Evidence_Report_${Date.now()}.txt`;
        a.click();
    }

    addLog(msg) {
        const log = document.getElementById('systemLog');
        const entry = document.createElement('div');
        entry.className = 'log-entry';
        const time = new Date().toLocaleTimeString();
        entry.innerHTML = `<span class="timestamp">[${time}]</span> ${msg}`;
        log.prepend(entry);
    }

    updateButtons() {
        if (this.startButton) this.startButton.disabled = this.isRecording;
        if (this.stopButton) this.stopButton.disabled = !this.isRecording;
    }

    drawVisualizer() {
        if (!this.isRecording) return;
        requestAnimationFrame(() => this.drawVisualizer());
        const bufferLength = this.analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        this.analyser.getByteFrequencyData(dataArray);
        const ctx = this.canvasCtx;
        const width = this.canvas.width;
        const height = this.canvas.height;
        ctx.fillStyle = 'rgba(13, 17, 23, 0.2)';
        ctx.fillRect(0, 0, width, height);
        const barWidth = (width / bufferLength) * 2.5;
        let barHeight;
        let x = 0;
        for (let i = 0; i < bufferLength; i++) {
            barHeight = dataArray[i] / 2;
            ctx.fillStyle = `rgb(${barHeight + 100}, 50, 200)`;
            ctx.fillRect(x, height - barHeight, barWidth, barHeight);
            x += barWidth + 1;
        }
    }
}

window.addEventListener('load', () => {
    const streamer = new AudioStreamer();

    // Deepfake Detection Logic
    const dfBtn = document.getElementById('detectDeepfakeBtn');
    const dfInp = document.getElementById('deepfakeUpload');
    const dfRes = document.getElementById('deepfakeResult');
    const dfLoad = document.getElementById('dfLoading');

    dfBtn.addEventListener('click', async () => {
        if (!dfInp.files[0]) return alert("Please select an MP3 file first.");

        dfLoad.style.display = 'block';
        dfRes.style.display = 'none';

        const reader = new FileReader();
        reader.onload = async (e) => {
            const base64Content = btoa(
                new Uint8Array(e.target.result)
                    .reduce((data, byte) => data + String.fromCharCode(byte), '')
            );

            try {
                const response = await fetch('/detect-deepfake', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ audio_base64: base64Content })
                });

                const result = await response.json();

                // Update UI
                document.getElementById('dfClassification').textContent = result.classification;
                document.getElementById('dfClassification').style.color = result.classification === 'AI-Generated' ? '#da3633' : '#238636';
                document.getElementById('dfConfidence').textContent = `Confidence: ${(result.confidence_score * 100).toFixed(1)}%`;
                document.getElementById('dfLang').textContent = `Detected Language: ${result.detected_language}`;
                document.getElementById('dfExplanation').textContent = result.explanation;

                dfRes.style.display = 'block';
            } catch (err) {
                console.error(err);
                alert("Error during analysis: " + err.message);
            } finally {
                dfLoad.style.display = 'none';
            }
        };
        reader.readAsArrayBuffer(dfInp.files[0]);
    });

    // Canvas resolution fix
    const canvas = document.getElementById('visualizer');
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
});
