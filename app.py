import os
import sys
import io
import uuid
import json
import tempfile
from flask import Flask, render_template, request, jsonify, send_file, send_from_directory
from pydub import AudioSegment
from pydub.effects import normalize, compress_dynamic_range
from werkzeug.utils import secure_filename

if getattr(sys, 'frozen', False):
    BASE_DIR = sys._MEIPASS
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = Flask(__name__, template_folder=os.path.join(BASE_DIR, 'templates'), static_folder=os.path.join(BASE_DIR, 'static'))
app.config['MAX_CONTENT_LENGTH'] = 200 * 1024 * 1024

TEMP_DIR = os.path.join(tempfile.gettempdir(), 'audio_editor')
os.makedirs(TEMP_DIR, exist_ok=True)

AUDIO_FORMATS = {'.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.wma', '.opus', '.webm'}


def get_temp_path(filename):
    return os.path.join(TEMP_DIR, filename)


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/upload', methods=['POST'])
def upload():
    if 'file' not in request.files:
        return jsonify({'error': 'No file'}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400

    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in AUDIO_FORMATS:
        return jsonify({'error': f'Unsupported format: {ext}'}), 400

    file_id = str(uuid.uuid4())[:8]
    original_name = secure_filename(file.filename)
    save_path = get_temp_path(f'{file_id}_{original_name}')
    file.save(save_path)

    audio = AudioSegment.from_file(save_path)
    wav_path = get_temp_path(f'{file_id}.wav')
    audio.export(wav_path, format='wav')

    return jsonify({
        'id': file_id,
        'filename': original_name,
        'duration': len(audio) / 1000.0,
        'channels': audio.channels,
        'sample_rate': audio.frame_rate,
        'sample_width': audio.sample_width * 8,
        'size': os.path.getsize(save_path),
    })


@app.route('/audio/<file_id>/<fmt>')
def get_audio(file_id, fmt):
    if fmt == 'wav':
        path = get_temp_path(f'{file_id}.wav')
    elif fmt == 'original':
        files = [f for f in os.listdir(TEMP_DIR) if f.startswith(file_id)]
        if not files:
            return jsonify({'error': 'Not found'}), 404
        path = get_temp_path(files[0])
    else:
        return jsonify({'error': 'Unknown format'}), 400

    if not os.path.exists(path):
        return jsonify({'error': 'Not found'}), 404

    return send_file(path)


@app.route('/trim', methods=['POST'])
def trim():
    data = request.json
    file_id = data['id']
    start = float(data['start']) * 1000
    end = float(data['end']) * 1000

    audio = AudioSegment.from_file(get_temp_path(f'{file_id}.wav'))
    trimmed = audio[start:end]

    out_id = f'{file_id}_trim_{str(uuid.uuid4())[:4]}'
    out_path = get_temp_path(f'{out_id}.wav')
    trimmed.export(out_path, format='wav')

    return jsonify({
        'id': out_id,
        'duration': len(trimmed) / 1000.0,
        'channels': trimmed.channels,
        'sample_rate': trimmed.frame_rate,
    })


@app.route('/volume', methods=['POST'])
def volume():
    data = request.json
    file_id = data['id']
    gain_db = float(data['gain_db'])

    audio = AudioSegment.from_file(get_temp_path(f'{file_id}.wav'))
    adjusted = audio + gain_db

    out_id = f'{file_id}_vol_{str(uuid.uuid4())[:4]}'
    out_path = get_temp_path(f'{out_id}.wav')
    adjusted.export(out_path, format='wav')

    return jsonify({
        'id': out_id,
        'duration': len(adjusted) / 1000.0,
    })


@app.route('/speed', methods=['POST'])
def speed():
    data = request.json
    file_id = data['id']
    rate = float(data['rate'])

    audio = AudioSegment.from_file(get_temp_path(f'{file_id}.wav'))
    new_frame_rate = int(audio.frame_rate * rate)
    sped = audio._spawn(audio.raw_data, overrides={'frame_rate': new_frame_rate})
    sped = sped.set_frame_rate(audio.frame_rate)

    out_id = f'{file_id}_spd_{str(uuid.uuid4())[:4]}'
    out_path = get_temp_path(f'{out_id}.wav')
    sped.export(out_path, format='wav')

    return jsonify({
        'id': out_id,
        'duration': len(sped) / 1000.0,
    })


@app.route('/fade', methods=['POST'])
def fade():
    data = request.json
    file_id = data['id']
    fade_in_ms = int(float(data.get('fade_in', 0)) * 1000)
    fade_out_ms = int(float(data.get('fade_out', 0)) * 1000)

    audio = AudioSegment.from_file(get_temp_path(f'{file_id}.wav'))
    if fade_in_ms > 0:
        audio = audio.fade_in(fade_in_ms)
    if fade_out_ms > 0:
        audio = audio.fade_out(fade_out_ms)

    out_id = f'{file_id}_fade_{str(uuid.uuid4())[:4]}'
    out_path = get_temp_path(f'{out_id}.wav')
    audio.export(out_path, format='wav')

    return jsonify({
        'id': out_id,
        'duration': len(audio) / 1000.0,
    })


@app.route('/normalize', methods=['POST'])
def normalize_audio():
    data = request.json
    file_id = data['id']

    audio = AudioSegment.from_file(get_temp_path(f'{file_id}.wav'))
    normalized = normalize(audio)

    out_id = f'{file_id}_norm_{str(uuid.uuid4())[:4]}'
    out_path = get_temp_path(f'{out_id}.wav')
    normalized.export(out_path, format='wav')

    return jsonify({
        'id': out_id,
        'duration': len(normalized) / 1000.0,
    })


@app.route('/reverse', methods=['POST'])
def reverse():
    data = request.json
    file_id = data['id']

    audio = AudioSegment.from_file(get_temp_path(f'{file_id}.wav'))
    reversed_audio = audio.reverse()

    out_id = f'{file_id}_rev_{str(uuid.uuid4())[:4]}'
    out_path = get_temp_path(f'{out_id}.wav')
    reversed_audio.export(out_path, format='wav')

    return jsonify({
        'id': out_id,
        'duration': len(reversed_audio) / 1000.0,
    })


@app.route('/concat', methods=['POST'])
def concat():
    data = request.json
    ids = data['ids']

    combined = AudioSegment.empty()
    for fid in ids:
        audio = AudioSegment.from_file(get_temp_path(f'{fid}.wav'))
        combined += audio

    out_id = f'concat_{str(uuid.uuid4())[:4]}'
    out_path = get_temp_path(f'{out_id}.wav')
    combined.export(out_path, format='wav')

    return jsonify({
        'id': out_id,
        'duration': len(combined) / 1000.0,
    })


@app.route('/export-region', methods=['POST'])
def export_region():
    data = request.json
    file_id = data['id']
    start = float(data['start']) * 1000
    end = float(data['end']) * 1000
    fmt = data.get('format', 'wav')
    bitrate = data.get('bitrate', '192k')

    audio = AudioSegment.from_file(get_temp_path(f'{file_id}.wav'))
    trimmed = audio[int(start):int(end)]

    buf = io.BytesIO()
    export_ext = fmt.lower()

    if export_ext == 'mp3':
        trimmed.export(buf, format='mp3', bitrate=bitrate)
        mime = 'audio/mpeg'
        ext = 'mp3'
    elif export_ext == 'ogg':
        trimmed.export(buf, format='ogg', bitrate=bitrate)
        mime = 'audio/ogg'
        ext = 'ogg'
    elif export_ext == 'flac':
        trimmed.export(buf, format='flac')
        mime = 'audio/flac'
        ext = 'flac'
    else:
        trimmed.export(buf, format='wav')
        mime = 'audio/wav'
        ext = 'wav'

    buf.seek(0)
    return send_file(buf, mimetype=mime, as_attachment=True, download_name=f'region_export.{ext}')


@app.route('/export', methods=['POST'])
def export_audio():
    data = request.json
    file_id = data['id']
    fmt = data.get('format', 'wav')
    bitrate = data.get('bitrate', '192k')

    audio = AudioSegment.from_file(get_temp_path(f'{file_id}.wav'))

    buf = io.BytesIO()
    export_ext = fmt.lower()

    if export_ext == 'mp3':
        audio.export(buf, format='mp3', bitrate=bitrate)
        mime = 'audio/mpeg'
        ext = 'mp3'
    elif export_ext == 'ogg':
        audio.export(buf, format='ogg', bitrate=bitrate)
        mime = 'audio/ogg'
        ext = 'ogg'
    elif export_ext == 'flac':
        audio.export(buf, format='flac')
        mime = 'audio/flac'
        ext = 'flac'
    else:
        audio.export(buf, format='wav')
        mime = 'audio/wav'
        ext = 'wav'

    buf.seek(0)
    return send_file(buf, mimetype=mime, as_attachment=True, download_name=f'audio_export.{ext}')


@app.route('/cleanup', methods=['POST'])
def cleanup():
    data = request.json
    file_id = data.get('id', '')
    for f in os.listdir(TEMP_DIR):
        if f.startswith(file_id):
            os.remove(os.path.join(TEMP_DIR, f))
    return jsonify({'ok': True})


if __name__ == '__main__':
    import webbrowser
    import threading

    def open_browser():
        import time
        time.sleep(1.5)
        webbrowser.open('http://127.0.0.1:5000')

    threading.Thread(target=open_browser, daemon=True).start()
    print("Audio Editor running at http://127.0.0.1:5000")
    app.run(host='127.0.0.1', port=5000, debug=False)
