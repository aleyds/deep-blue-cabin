import type { WeatherKind } from '../../core/types'

type AudibleWeather = Exclude<WeatherKind, 'clear'>
type WeatherSound = { highpass: number; lowpass: number; bed: number; swell: number; rate: number }
const sounds: Record<AudibleWeather, WeatherSound> = {
  rain: { highpass: 210, lowpass: 3400, bed: 1.16, swell: .14, rate: .23 },
  mist: { highpass: 38, lowpass: 380, bed: 1.34, swell: .80, rate: .13 },
  starfall: { highpass: 92, lowpass: 920, bed: .44, swell: .22, rate: .105 },
}
const fadeSeconds = .62

interface WeatherVoice {
  weather: AudibleWeather
  level: number
  output: GainNode
  source: AudioBufferSourceNode
  lfo: OscillatorNode
  accent?: ReturnType<typeof setTimeout>
}

function pinkNoise(context: AudioContext): AudioBuffer {
  const length = Math.round(context.sampleRate * 5)
  const overlap = Math.round(context.sampleRate * .10)
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const samples = buffer.getChannelData(0)
  // Paul Kellet's pink noise filter. Extend the tail into the loop start for a continuous seam.
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
  for (let i = 0; i < length + overlap; i++) {
    const white = Math.random() * 2 - 1
    b0 = .99886 * b0 + white * .0555179
    b1 = .99332 * b1 + white * .0750759
    b2 = .969 * b2 + white * .153852
    b3 = .8665 * b3 + white * .3104856
    b4 = .55 * b4 + white * .5329522
    b5 = -.7616 * b5 - white * .016898
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * .5362) * .16
    b6 = white * .115926
    if (i < length) samples[i] = pink
    else {
      const j = i - length, mix = j / overlap
      samples[j] = pink * (1 - mix) + samples[j] * mix
    }
  }
  return buffer
}

function ramp(param: AudioParam, value: number, now: number, seconds: number) {
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now)
  else {
    const level = param.value
    param.cancelScheduledValues(now)
    param.setValueAtTime(level, now)
  }
  param.linearRampToValueAtTime(value, now + seconds)
}

export class AmbientWeatherAudio {
  private voice?: WeatherVoice
  private noise?: AudioBuffer

  constructor(private readonly context: AudioContext, private readonly destination: AudioNode) {}

  setWeather(weather: WeatherKind, level: number) {
    const { context, voice } = this
    const enabled = weather !== 'clear' && level > 0 && context.state === 'running'
    const now = context.currentTime
    if (voice && enabled && voice.weather === weather) {
      if (voice.level !== level) {
        voice.level = level
        ramp(voice.output.gain, level, now, .18)
      }
      return
    }
    if (voice) {
      this.voice = undefined
      if (voice.accent !== undefined) clearTimeout(voice.accent)
      const fade = context.state === 'running' ? fadeSeconds : 0
      ramp(voice.output.gain, 0, now, fade)
      voice.source.stop(now + fade)
      voice.lfo.stop(now + fade)
    }
    if (enabled) this.start(weather, level)
  }

  private start(weather: AudibleWeather, level: number) {
    const { context } = this
    const shape = sounds[weather]
    const source = context.createBufferSource()
    source.buffer = this.noise ??= pinkNoise(context)
    source.loop = true
    const high = context.createBiquadFilter(), low = context.createBiquadFilter()
    high.type = 'highpass'; high.frequency.value = shape.highpass; high.Q.value = .22
    low.type = 'lowpass'; low.frequency.value = shape.lowpass; low.Q.value = .30
    const swell = context.createGain(), output = context.createGain()
    swell.gain.value = shape.bed
    source.connect(high).connect(low).connect(swell).connect(output).connect(this.destination)
    const lfo = context.createOscillator(), depth = context.createGain()
    lfo.frequency.value = shape.rate; depth.gain.value = shape.swell
    lfo.connect(depth).connect(swell.gain)
    const now = context.currentTime
    output.gain.setValueAtTime(0, now)
    output.gain.linearRampToValueAtTime(level, now + fadeSeconds)
    source.onended = () => {
      for (const node of [source, high, low, swell, output, lfo, depth]) node.disconnect()
    }
    source.start(now, Math.random() * source.buffer.duration)
    lfo.start(now)
    const voice = this.voice = { weather, level, output, source, lfo }
    this.scheduleAccent(voice)
  }

  private scheduleAccent(voice: WeatherVoice) {
    if (voice.weather === 'mist') return
    const isRain = voice.weather === 'rain'
    voice.accent = setTimeout(() => {
      if (this.voice !== voice || this.context.state !== 'running') return
      if (isRain) {
        const pitch = 620 + Math.random() * 680
        this.tone(voice.output, pitch, pitch * .58, .033 + Math.random() * .04, .10 + Math.random() * .10)
      } else {
        const pitch = [784, 880, 1047, 1175][Math.floor(Math.random() * 4)]
        this.tone(voice.output, pitch, pitch, .029, .58)
        this.tone(voice.output, pitch * 2.01, pitch * 2.01, .012, .36)
      }
      this.scheduleAccent(voice)
    }, isRain ? 380 + Math.random() * 1170 : 5500 + Math.random() * 7600)
  }

  private tone(output: GainNode, startPitch: number, endPitch: number, level: number, duration: number) {
    const { context } = this
    const now = context.currentTime
    const tone = context.createOscillator(), envelope = context.createGain()
    tone.frequency.setValueAtTime(startPitch, now)
    tone.frequency.exponentialRampToValueAtTime(endPitch, now + duration)
    envelope.gain.setValueAtTime(.0001, now)
    envelope.gain.linearRampToValueAtTime(level, now + .018)
    envelope.gain.exponentialRampToValueAtTime(.0001, now + duration)
    tone.connect(envelope).connect(output)
    tone.onended = () => { tone.disconnect(); envelope.disconnect() }
    tone.start(now)
    tone.stop(now + duration + .02)
  }
}
