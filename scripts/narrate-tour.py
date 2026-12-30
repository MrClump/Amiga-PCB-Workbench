# Issue #322: speaks the cards of a captured chapter with Kokoro, a voice that runs on this machine, into
# tour-slides/chapter-<n>/fable-<step>.mp3 (and fable-<step>-<card>.mp3 where the words change within a step) (Fable is the owner's choice). Run with the Python that has kokoro-onnx and lameenc installed:
#   python scripts/narrate-tour.py <folder with the Kokoro model files> [chapter]
import json
import re
import sys
from pathlib import Path

import lameenc
import numpy as np
from kokoro_onnx import Kokoro

PAUSE = 0.8  # seconds between the heading and the caption
BREATH = 0.4  # seconds for {pause} in the script; {pause 2} is two seconds
model = Path(sys.argv[1])
chapter = int(sys.argv[2]) if len(sys.argv) > 2 else 1
root = Path(__file__).resolve().parent.parent / 'tour-slides'
text = (root / f'chapter-{chapter}.js').read_text(encoding='utf-8')
steps = json.loads(text[text.index('=') + 1:].strip().rstrip(';'))['steps']

kokoro = Kokoro(str(model / 'kokoro-v1.0.onnx'), str(model / 'voices-v1.0.bin'))


def speak(text):
    # Said as words, not as the card writes them.
    for written, said in ((r'\b5 V\b', '5 volts'), (r'\bCtrl\b', 'Control'), (r'\bCmd\b', 'Command'), ('/re-', ' and re-')):
        text = re.sub(written, said, text)
    spoken, rate = [], 24000
    # Every other piece is the length given with a pause, or None.
    for index, piece in enumerate(re.split(r'\{pause(?: ([\d.]+))?\}', text)):
        if index % 2:
            spoken.append(np.zeros(int(rate * float(piece or BREATH)), dtype=np.float32))
        elif piece.strip():
            samples, rate = kokoro.create(piece.strip(), voice='bm_fable', speed=1.0, lang='en-gb')
            spoken.append(samples)
    return np.concatenate(spoken), rate


def save(name, samples, rate):
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(48)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(2)
    pcm = (np.clip(samples, -1, 1) * 32767).astype('<i2').tobytes()
    (root / f'chapter-{chapter}' / f'fable-{name}.mp3').write_bytes(bytes(encoder.encode(pcm) + encoder.flush()))
    print(f'{chapter}.{name}: {len(samples) / rate:.1f} s')


for number, card in enumerate(steps, 1):
    # The heading and the caption are spoken apart, with a pause between them.
    title, rate = speak(card['title'] + '.')
    words, rate = speak(card['words'])
    save(number, np.concatenate([title, np.zeros(int(rate * PAUSE), dtype=title.dtype), words]), rate)
    # Later cards of the step, each on its own.
    for frame in card['frames']:
        if 'say' in frame:
            save(f"{number}-{frame['say']}", *speak(frame['words']))
