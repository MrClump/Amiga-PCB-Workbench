# TRIAL (issue #322): speaks the cards of a captured chapter with Kokoro, a voice that runs on this machine, into
# tour-slides/chapter-<n>/fable-<step>.wav (Fable is the owner's choice). Run with the Python that has kokoro-onnx installed:
#   python scripts/narrate-tour.py <folder with the Kokoro model files> [chapter]
import json
import re
import sys
import wave
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro

PAUSE = 0.8  # seconds between the heading and the caption
model = Path(sys.argv[1])
chapter = int(sys.argv[2]) if len(sys.argv) > 2 else 2
root = Path(__file__).resolve().parent.parent / 'tour-slides'
text = (root / f'chapter-{chapter}.js').read_text(encoding='utf-8')
steps = json.loads(text[text.index('=') + 1:].strip().rstrip(';'))['steps']

kokoro = Kokoro(str(model / 'kokoro-v1.0.onnx'), str(model / 'voices-v1.0.bin'))
for number, card in enumerate(steps, 1):
    # The heading and the caption are spoken apart, with a pause between them.
    parts = []
    for text in (card['title'] + '.', card['words']):
        # Said as words, not as the card writes them.
        samples, rate = kokoro.create(re.sub(r'\b5 V\b', '5 volts', text), voice='bm_fable', speed=1.0, lang='en-gb')
        parts.append(samples)
    samples = np.concatenate([parts[0], np.zeros(int(rate * PAUSE), dtype=parts[0].dtype), parts[1]])
    with wave.open(str(root / f'chapter-{chapter}' / f'fable-{number}.wav'), 'wb') as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes((np.clip(samples, -1, 1) * 32767).astype('<i2').tobytes())
    print(f'step {number}: {len(samples) / rate:.1f} s')
