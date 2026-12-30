const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 44100;
const OUT_DIR = path.join(
  __dirname,
  '..',
  'android',
  'app',
  'src',
  'main',
  'res',
  'raw',
);

fs.mkdirSync(OUT_DIR, { recursive: true });

function writeWav(filename, samples) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28); // Byte rate
  buffer.writeUInt16LE(2, 32); // Block align
  buffer.writeUInt16LE(16, 34); // Bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, buffer);
  console.log(`Generated ${outPath} (${(buffer.length / 1024).toFixed(1)} KB)`);
}

function createBuffer(durationSec) {
  return new Float32Array(Math.round(durationSec * SAMPLE_RATE));
}

function addTone(buf, startSec, durationSec, freqs, volume, opts = {}) {
  const start = Math.round(startSec * SAMPLE_RATE);
  const len = Math.round(durationSec * SAMPLE_RATE);
  const attack = Math.round((opts.attackSec ?? 0.008) * SAMPLE_RATE);
  const decay = opts.decayRate ?? 0;
  const release = Math.round((opts.releaseSec ?? 0.025) * SAMPLE_RATE);
  const harmonic = opts.harmonic ?? 0;

  for (let i = 0; i < len; i += 1) {
    const idx = start + i;
    if (idx >= buf.length) {
      break;
    }
    const t = i / SAMPLE_RATE;
    let env = 1;
    if (i < attack) {
      env = i / Math.max(1, attack);
    } else if (decay > 0) {
      env = Math.exp(-decay * ((i - attack) / SAMPLE_RATE));
    }
    if (i > len - release) {
      env *= Math.max(0, (len - i) / Math.max(1, release));
    }

    let sample = 0;
    for (let f = 0; f < freqs.length; f += 1) {
      const freq = freqs[f];
      sample += Math.sin(2 * Math.PI * freq * t);
      if (harmonic > 0) {
        sample += harmonic * Math.sin(2 * Math.PI * freq * 2 * t);
      }
    }
    sample /= freqs.length * (1 + harmonic);
    buf[idx] += sample * env * volume;
  }
}

// 1. msg_notify.wav — soft two-note chime (587Hz D5 -> 880Hz A5, ~240ms)
{
  const buf = createBuffer(0.28);
  addTone(buf, 0.0, 0.13, [587.33], 0.42, {
    attackSec: 0.006,
    decayRate: 11,
    releaseSec: 0.03,
    harmonic: 0.18,
  });
  addTone(buf, 0.09, 0.19, [880.0], 0.4, {
    attackSec: 0.006,
    decayRate: 10,
    releaseSec: 0.04,
    harmonic: 0.15,
  });
  writeWav('msg_notify.wav', buf);
}

// 2. req_notify.wav — soft distinct ascending three-note chime (~380ms)
{
  const buf = createBuffer(0.4);
  addTone(buf, 0.0, 0.13, [523.25], 0.36, {
    attackSec: 0.006,
    decayRate: 9,
    harmonic: 0.16,
  });
  addTone(buf, 0.09, 0.14, [659.25], 0.36, {
    attackSec: 0.006,
    decayRate: 9,
    harmonic: 0.16,
  });
  addTone(buf, 0.18, 0.22, [783.99], 0.4, {
    attackSec: 0.006,
    decayRate: 8,
    releaseSec: 0.045,
    harmonic: 0.2,
  });
  writeWav('req_notify.wav', buf);
}

// 3. ringtone_in.wav — melodic WhatsApp-style looping ringtone (~2.5s)
{
  const buf = createBuffer(2.5);
  const notes = [
    [0.0, 659.25, 0.19], // E5
    [0.16, 783.99, 0.19], // G5
    [0.32, 987.77, 0.24], // B5
    [0.54, 880.0, 0.22], // A5
    [0.74, 783.99, 0.28], // G5
    [1.1, 659.25, 0.19], // E5
    [1.26, 783.99, 0.19], // G5
    [1.42, 1046.5, 0.3], // C6
    [1.68, 987.77, 0.35], // B5
  ];
  notes.forEach(([start, freq, dur]) => {
    addTone(buf, start, dur, [freq, freq * 0.5], 0.42, {
      attackSec: 0.008,
      decayRate: 5.5,
      releaseSec: 0.04,
      harmonic: 0.2,
    });
  });
  writeWav('ringtone_in.wav', buf);
}

// 4. ringback_out.wav — classic dual-tone caller tune (440Hz + 480Hz, 1.5s on / 2.5s pause)
{
  const buf = createBuffer(4.0);
  addTone(buf, 0.0, 1.5, [440, 480], 0.32, {
    attackSec: 0.025,
    releaseSec: 0.04,
  });
  writeWav('ringback_out.wav', buf);
}

// 5. call_end.wav — brief soft descending double-tone (~280ms)
{
  const buf = createBuffer(0.32);
  addTone(buf, 0.0, 0.14, [523.25], 0.36, {
    attackSec: 0.008,
    decayRate: 10,
    releaseSec: 0.03,
    harmonic: 0.12,
  });
  addTone(buf, 0.12, 0.2, [392.0], 0.38, {
    attackSec: 0.008,
    decayRate: 9,
    releaseSec: 0.045,
    harmonic: 0.12,
  });
  writeWav('call_end.wav', buf);
}
