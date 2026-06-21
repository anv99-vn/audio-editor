let currentId = null;
let audioContext = null;
let audioBuffer = null;
let sourceNode = null;
let isPlaying = false;
let playStartTime = 0;
let pauseOffset = 0;
let animFrame = null;
let history = [];

let regionStart = null;
let regionEnd = null;
let isDragging = false;
let wasPlaying = false;

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

// --- Upload ---
const uploadZone = $('#upload-zone');
const fileInput = $('#file-input');

uploadZone.addEventListener('click', () => fileInput.click());
$('label[for="file-input"]').addEventListener('click', e => e.stopPropagation());
uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('dragover'); });
uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
uploadZone.addEventListener('drop', e => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    if (e.dataTransfer.files.length) uploadFile(e.dataTransfer.files[0]);
});
fileInput.addEventListener('change', () => {
    if (fileInput.files.length) uploadFile(fileInput.files[0]);
});

async function uploadFile(file) {
    showLoading(true);
    const form = new FormData();
    form.append('file', file);
    try {
        const res = await fetch('/upload', { method: 'POST', body: form });
        const data = await res.json();
        if (data.error) { alert(data.error); showLoading(false); return; }
        currentId = data.id;
        history = [data.id];
        regionStart = null;
        regionEnd = null;

        $('#info-name').textContent = data.filename;
        $('#info-detail').textContent = `${data.duration.toFixed(1)}s | ${data.channels}ch | ${data.sample_rate}Hz | ${data.sample_width}bit`;
        $('#file-info').classList.remove('hidden');
        $('#upload-zone').classList.add('hidden');
        $('#editor').classList.remove('hidden');

        await loadAudioBuffer(data.id);
        drawWaveform();
    } catch (err) {
        alert('Upload failed: ' + err.message);
    }
    showLoading(false);
}

async function loadAudioBuffer(id) {
    const res = await fetch(`/audio/${id}/wav`);
    const arrayBuf = await res.arrayBuffer();
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
    audioBuffer = await audioContext.decodeAudioData(arrayBuf);
    pauseOffset = 0;
    updateDurationDisplay();
}

function updateDurationDisplay() {
    if (audioBuffer) {
        $('#duration').textContent = formatTime(audioBuffer.duration);
    }
}

// --- Playback ---
$('#btn-play').addEventListener('click', play);
$('#btn-pause').addEventListener('click', pause);
$('#btn-stop').addEventListener('click', stop);
$('#btn-rewind').addEventListener('click', () => seek(-5));
$('#btn-forward').addEventListener('click', () => seek(5));

function play() {
    if (!audioBuffer || isPlaying) return;
    sourceNode = audioContext.createBufferSource();
    sourceNode.buffer = audioBuffer;
    sourceNode.connect(audioContext.destination);
    const remaining = audioBuffer.duration - pauseOffset;
    sourceNode.start(0, pauseOffset, remaining);
    playStartTime = audioContext.currentTime - pauseOffset;
    isPlaying = true;
    sourceNode.onended = () => {
        if (isPlaying) {
            isPlaying = false;
            updatePlayBtn();
            updatePlayhead(1);
            $('#current-time').textContent = formatTime(audioBuffer.duration);
            pauseOffset = 0;
        }
    };
    updatePlayBtn();
    animate();
}

function pause() {
    if (!isPlaying) return;
    isPlaying = false;
    pauseOffset = audioContext.currentTime - playStartTime;
    sourceNode.stop();
    updatePlayBtn();
}

function stop() {
    if (sourceNode && isPlaying) {
        isPlaying = false;
        sourceNode.stop();
    }
    pauseOffset = 0;
    updatePlayBtn();
    updatePlayhead(0);
    $('#current-time').textContent = formatTime(0);
}

function seek(delta) {
    if (!audioBuffer) return;
    const cur = isPlaying ? audioContext.currentTime - playStartTime : pauseOffset;
    const newTime = Math.max(0, Math.min(audioBuffer.duration, cur + delta));
    if (isPlaying) { isPlaying = false; sourceNode.stop(); }
    pauseOffset = newTime;
    play();
}

function updatePlayBtn() {
    $('#btn-play').classList.toggle('hidden', isPlaying);
    $('#btn-pause').classList.toggle('hidden', !isPlaying);
}

function animate() {
    if (!isPlaying) return;
    const cur = audioContext.currentTime - playStartTime;
    const pct = cur / audioBuffer.duration;
    updatePlayhead(pct);
    $('#current-time').textContent = formatTime(cur);
    if (cur < audioBuffer.duration) animFrame = requestAnimationFrame(animate);
}

function updatePlayhead(pct) {
    const canvas = $('#waveform');
    $('#playhead').style.left = (pct * canvas.offsetWidth) + 'px';
}

// --- Waveform Drawing ---
function drawWaveform() {
    const canvas = $('#waveform');
    const ctx = canvas.getContext('2d');
    canvas.width = canvas.offsetWidth * 2;
    canvas.height = canvas.offsetHeight * 2;
    ctx.scale(2, 2);

    const w = canvas.offsetWidth;
    const h = canvas.offsetHeight;
    const data = audioBuffer.getChannelData(0);
    const step = Math.ceil(data.length / w);
    const amp = h / 2;

    ctx.clearRect(0, 0, w, h);

    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1a1d27');
    grad.addColorStop(0.5, '#1e2230');
    grad.addColorStop(1, '#1a1d27');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Center line
    ctx.strokeStyle = '#2e3348';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, amp);
    ctx.lineTo(w, amp);
    ctx.stroke();

    // Waveform
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#6c63ff');
    gradient.addColorStop(0.5, '#00d4aa');
    gradient.addColorStop(1, '#6c63ff');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let i = 0; i < w; i++) {
        let min = 1.0, max = -1.0;
        for (let j = 0; j < step; j++) {
            const datum = data[(i * step) + j];
            if (datum < min) min = datum;
            if (datum > max) max = datum;
        }
        ctx.moveTo(i, (1 + min) * amp);
        ctx.lineTo(i, (1 + max) * amp);
    }
    ctx.stroke();
}

$('#waveform').addEventListener('mousedown', e => {
    if (!audioBuffer) return;
    isDragging = true;
    wasPlaying = isPlaying;
    const rect = e.target.getBoundingClientRect();
    let pct = (e.clientX - rect.left) / rect.width;
    pct = Math.max(0, Math.min(1, pct));
    const time = pct * audioBuffer.duration;
    if (isPlaying) { isPlaying = false; sourceNode.stop(); }
    pauseOffset = time;
    updatePlayhead(pct);
    $('#current-time').textContent = formatTime(time);
});

document.addEventListener('mousemove', e => {
    if (!isDragging) return;
    const rect = $('#waveform').getBoundingClientRect();
    let pct = (e.clientX - rect.left) / rect.width;
    pct = Math.max(0, Math.min(1, pct));
    const time = pct * audioBuffer.duration;
    updatePlayhead(pct);
    $('#current-time').textContent = formatTime(time);
});

document.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    if (wasPlaying) play();
});

// --- Region ---
$('#btn-set-start').addEventListener('click', () => {
    if (!audioBuffer) return;
    const t = isPlaying ? audioContext.currentTime - playStartTime : pauseOffset;
    regionStart = t;
    drawRegion();
});

$('#btn-set-end').addEventListener('click', () => {
    if (!audioBuffer) return;
    const t = isPlaying ? audioContext.currentTime - playStartTime : pauseOffset;
    regionEnd = t;
    drawRegion();
});

function drawRegion() {
    const overlay = $('#region-overlay');
    if (regionStart === null || regionEnd === null || regionStart === regionEnd) {
        overlay.style.display = 'none';
        return;
    }
    const a = Math.min(regionStart, regionEnd);
    const b = Math.max(regionStart, regionEnd);
    const canvas = $('#waveform');
    const left = (a / audioBuffer.duration) * canvas.offsetWidth;
    const width = ((b - a) / audioBuffer.duration) * canvas.offsetWidth;
    overlay.style.display = 'block';
    overlay.style.left = left + 'px';
    overlay.style.width = width + 'px';
}

// --- Trim / Export Region ---
$('#btn-trim').addEventListener('click', async () => {
    if (regionStart === null || regionEnd === null) {
        alert('Chọn vùng bằng nút [ và ] trước khi cắt');
        return;
    }
    const a = Math.min(regionStart, regionEnd);
    const b = Math.max(regionStart, regionEnd);
    showLoading(true);
    try {
        const res = await fetch('/trim', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: currentId, start: a, end: b })
        });
        const data = await res.json();
        if (data.error) { alert(data.error); showLoading(false); return; }
        history.push(data.id);
        currentId = data.id;
        regionStart = null;
        regionEnd = null;
        await loadAudioBuffer(data.id);
        drawWaveform();
        drawRegion();
    } catch (err) { alert('Error: ' + err.message); }
    showLoading(false);
});

$('#btn-export-region').addEventListener('click', async () => {
    if (regionStart === null || regionEnd === null) {
        alert('Chọn vùng bằng nút [ và ] trước khi xuất');
        return;
    }
    const a = Math.min(regionStart, regionEnd);
    const b = Math.max(regionStart, regionEnd);
    showLoading(true);
    try {
        const fmt = $('#export-format').value;
        const bitrate = $('#export-bitrate').value;
        const res = await fetch('/export-region', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: currentId, start: a, end: b, format: fmt, bitrate })
        });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const aEl = document.createElement('a');
        aEl.href = url;
        aEl.download = `region_export.${fmt}`;
        aEl.click();
        URL.revokeObjectURL(url);
    } catch (err) { alert('Export region failed: ' + err.message); }
    showLoading(false);
});

// --- Undo ---
$('#btn-undo').addEventListener('click', async () => {
    if (history.length <= 1) return;
    history.pop();
    currentId = history[history.length - 1];
    regionStart = null;
    regionEnd = null;
    await loadAudioBuffer(currentId);
    drawWaveform();
    drawRegion();
});

// --- Effects ---
$('#volume-slider').addEventListener('input', e => {
    $('#volume-val').textContent = `${e.target.value} dB`;
});
$('#speed-slider').addEventListener('input', e => {
    $('#speed-val').textContent = `${parseFloat(e.target.value).toFixed(2)}x`;
});
$('#fade-in-slider').addEventListener('input', e => {
    $('#fade-in-val').textContent = `${parseFloat(e.target.value).toFixed(1)}s`;
});
$('#fade-out-slider').addEventListener('input', e => {
    $('#fade-out-val').textContent = `${parseFloat(e.target.value).toFixed(1)}s`;
});

$('#btn-volume-apply').addEventListener('click', () => applyEffect('/volume', { gain_db: parseFloat($('#volume-slider').value) }));
$('#btn-speed-apply').addEventListener('click', () => applyEffect('/speed', { rate: parseFloat($('#speed-slider').value) }));
$('#btn-fade-apply').addEventListener('click', () => applyEffect('/fade', { fade_in: parseFloat($('#fade-in-slider').value), fade_out: parseFloat($('#fade-out-slider').value) }));
$('#btn-normalize').addEventListener('click', () => applyEffect('/normalize', {}));
$('#btn-reverse').addEventListener('click', () => applyEffect('/reverse', {}));

async function applyEffect(endpoint, extra) {
    if (!currentId) return;
    showLoading(true);
    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: currentId, ...extra })
        });
        const data = await res.json();
        if (data.error) { alert(data.error); showLoading(false); return; }
        history.push(data.id);
        currentId = data.id;
        await loadAudioBuffer(data.id);
        drawWaveform();
    } catch (err) { alert('Error: ' + err.message); }
    showLoading(false);
}

// --- Export ---
$('#export-format').addEventListener('change', e => {
    const isLossy = ['mp3', 'ogg'].includes(e.target.value);
    $('#export-bitrate').classList.toggle('hidden', !isLossy);
});

$('#btn-export').addEventListener('click', async () => {
    if (!currentId) return;
    showLoading(true);
    try {
        const fmt = $('#export-format').value;
        const bitrate = $('#export-bitrate').value;
        const res = await fetch('/export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: currentId, format: fmt, bitrate })
        });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `audio_export.${fmt}`;
        a.click();
        URL.revokeObjectURL(url);
    } catch (err) { alert('Export failed: ' + err.message); }
    showLoading(false);
});

// --- Utils ---
function formatTime(sec) {
    if (!sec || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3).padStart(6, '0')}`;
}

function showLoading(show) {
    $('#loading').classList.toggle('hidden', !show);
}

// --- Keyboard Shortcuts ---
document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    switch (e.code) {
        case 'Space':
            e.preventDefault();
            isPlaying ? pause() : play();
            break;
        case 'Escape':
            stop();
            break;
        case 'ArrowLeft':
            seek(-5);
            break;
        case 'ArrowRight':
            seek(5);
            break;
    }
});

window.addEventListener('resize', () => { if (audioBuffer) drawWaveform(); });
