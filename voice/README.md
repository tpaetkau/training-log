# The voice

The body scans and meditations are recorded once, on a Mac, and shipped as sound files. The app never makes speech itself.

- `scripts/*.txt`: the words. Written for this app.
- `record.py`: speaks each line, stretches the pauses until the recording has exactly the length it should, adds the bells, and writes `web/public/voice/<program>-<minutes>.m4a`, a `.json` with what is said when, and `web/src/core/voice-index.json`.

## Set up, once

The voice is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), voice `af_heart`, through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT). Download `kokoro-v1.0.onnx` and `voices-v1.0.bin` from its release `model-files-v1.1`, about 340 MB:

```
mkdir -p ~/Library/Caches/training-log-voice && cd ~/Library/Caches/training-log-voice
gh release download model-files-v1.1 --repo thewh1teagle/kokoro-onnx --pattern kokoro-v1.0.onnx --pattern voices-v1.0.bin
uv venv --python 3.12 venv && uv pip install --python venv/bin/python kokoro-onnx soundfile
```

Don't use the Mac's own voices: Apple's licence doesn't allow publishing them.

## Change something

Edit a script, then:

```
~/Library/Caches/training-log-voice/venv/bin/python voice/record.py
```

Only new or changed lines are spoken again. It needs macOS, for `afconvert`.

## Format

```
=== id
title, kind, group, lengths (minutes), summary, and end: quiet for no bell at the end
---
@breath                  from here on, show the breathing circle
@body-jaw                from here on, light up this part of the body (web/public/moves)
@mob-head-turn           from here on, show this movement (web/public/moves, or an exercise id)
A line of speech. ~2     then a pause, twice as long as a normal one
10| Another line.        only in versions of 10 minutes or more
```

Give the voice whole sentences: it stumbles over very short ones. Keep the words plain, promise nothing medical, and let the pauses do the work.
