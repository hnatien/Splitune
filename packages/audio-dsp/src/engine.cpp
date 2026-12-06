#include "engine.hpp"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <limits>

namespace splitune {

namespace {

constexpr double kPi = 3.14159265358979323846;
constexpr double kMinRate = 0.25;
constexpr double kMaxRate = 2.0;
constexpr double kGainTimeConstant = 0.010; // one-pole gain smoothing (§2)
constexpr double kLoopCrossfade = 0.008;    // equal-power seam crossfade (§2)
constexpr double kClickLength = 0.020;      // count-in and metronome clicks (§2)
constexpr double kBeatTolerance = 0.010;    // a loop start this close after a beat starts on it
constexpr double kFallbackBeatPeriod = 0.5; // 120 BPM in 4/4 when there is no beat grid
constexpr int kFallbackBeatsPerBar = 4;
constexpr int kEndFade = 64;
// A start waits until the aligned start's pre-roll and this many frames after it are resident.
constexpr int64_t kStartAhead = static_cast<int64_t>(2 * kMaxRate * SPLITUNE_DSP_MAX_BLOCK);
constexpr size_t kMaxVoices = 256;

// A 20 ms sine click: 0.5 ms raised-cosine attack, 5 ms exponential decay, 2 ms tail fade.
std::vector<float> makeClick(double sampleRate, double frequency, double amplitude) {
  const int length = static_cast<int>(std::lround(kClickLength * sampleRate));
  const double attack = 0.0005 * sampleRate;
  const double tail = 0.002 * sampleRate;
  std::vector<float> click(static_cast<size_t>(length));
  for (int i = 0; i < length; ++i) {
    double envelope = std::exp(-i / (0.005 * sampleRate));
    if (i < attack) envelope *= 0.5 - 0.5 * std::cos(kPi * i / attack);
    if (i > length - tail) envelope *= 0.5 - 0.5 * std::cos(kPi * (length - i) / tail);
    click[static_cast<size_t>(i)] =
        static_cast<float>(amplitude * envelope * std::sin(2 * kPi * frequency * i / sampleRate));
  }
  return click;
}

} // namespace

Engine::Engine(double sampleRate, uint32_t seed)
    : sampleRate_(sampleRate), stretch_(static_cast<long>(seed)),
      gainCoeff_(static_cast<float>(1 - std::exp(-1 / (kGainTimeConstant * sampleRate)))) {
  clickAccent_ = makeClick(sampleRate, 1760, 1.0);
  clickNormal_ = makeClick(sampleRate, 1320, 0.7);
  voices_.reserve(kMaxVoices);
  events_.reserve(kMaxVoices);
  pending_.reserve(8);
  for (auto &channel : output_) channel.assign(SPLITUNE_DSP_MAX_BLOCK, 0);
  configure();
}

void Engine::configure() {
  if (quality_ == DSP_QUALITY_CHEAPER) {
    stretch_.presetCheaper(2, static_cast<float>(sampleRate_), true);
  } else {
    stretch_.presetDefault(2, static_cast<float>(sampleRate_), false);
  }
  // Room for an aligned start at the fastest rate and for one block at the fastest rate.
  const size_t capacity = static_cast<size_t>(
      stretch_.inputLatency() + kMaxRate * stretch_.outputLatency() +
      kMaxRate * SPLITUNE_DSP_MAX_BLOCK + 4);
  for (auto &channel : input_) channel.assign(capacity, 0);
}

Engine::~Engine() {
  for (int stem = 0; stem < SPLITUNE_DSP_MAX_STEMS; ++stem) clearStem(stem);
}

bool Engine::initStem(int stem, int32_t frames, int32_t chunkFrames) {
  if (stem < 0 || stem >= SPLITUNE_DSP_MAX_STEMS || frames <= 0 || chunkFrames <= 0) return false;
  clearStem(stem);
  auto &slot = stems_[static_cast<size_t>(stem)];
  const int32_t count = static_cast<int32_t>((static_cast<int64_t>(frames) + chunkFrames - 1) / chunkFrames);
  slot.chunks = static_cast<int16_t **>(std::calloc(static_cast<size_t>(count), sizeof(int16_t *)));
  if (slot.chunks == nullptr) return false;
  slot.chunkCount = count;
  slot.chunkFrames = chunkFrames;
  slot.frames = frames;
  duration_ = std::max<int64_t>(duration_, frames);
  return true;
}

int16_t *Engine::allocChunk(int stem, int32_t index) {
  if (stem < 0 || stem >= SPLITUNE_DSP_MAX_STEMS) return nullptr;
  auto &slot = stems_[static_cast<size_t>(stem)];
  if (index < 0 || index >= slot.chunkCount) return nullptr;
  int16_t *&chunk = slot.chunks[index];
  if (chunk == nullptr) {
    // Every chunk has the full size, so freed chunks are reused as they are.
    chunk = static_cast<int16_t *>(
        std::calloc(static_cast<size_t>(slot.chunkFrames) * 2, sizeof(int16_t)));
  }
  return chunk;
}

void Engine::freeChunk(int stem, int32_t index) {
  if (stem < 0 || stem >= SPLITUNE_DSP_MAX_STEMS) return;
  auto &slot = stems_[static_cast<size_t>(stem)];
  if (index < 0 || index >= slot.chunkCount) return;
  std::free(slot.chunks[index]);
  slot.chunks[index] = nullptr;
}

void Engine::clearStem(int stem) {
  if (stem < 0 || stem >= SPLITUNE_DSP_MAX_STEMS) return;
  auto &slot = stems_[static_cast<size_t>(stem)];
  for (int32_t i = 0; i < slot.chunkCount; ++i) std::free(slot.chunks[i]);
  std::free(slot.chunks);
  slot.chunks = nullptr;
  slot.chunkCount = 0;
  slot.chunkFrames = 0;
  slot.frames = 0;
  duration_ = 0;
  for (const auto &s : stems_) duration_ = std::max(duration_, s.frames);
}

void Engine::setGain(int stem, float gain) {
  if (stem < 0 || stem >= SPLITUNE_DSP_MAX_STEMS || !std::isfinite(gain)) return;
  stems_[static_cast<size_t>(stem)].target = std::max(0.0f, gain);
}

void Engine::setRate(double rate) {
  if (!std::isfinite(rate)) return;
  rate_ = std::clamp(rate, kMinRate, kMaxRate);
}

void Engine::setTranspose(float semitones, float tonalityLimitHz) {
  if (!std::isfinite(semitones)) return;
  if (semitones == 0) {
    stretch_.setTransposeFactor(1);
  } else {
    const float limit = tonalityLimitHz > 0 ? tonalityLimitHz / static_cast<float>(sampleRate_) : 0;
    stretch_.setTransposeSemitones(semitones, limit);
  }
}

void Engine::setLoop(bool enabled, int64_t start, int64_t end) {
  if (!enabled || start < 0 || end <= start) {
    loop_ = false;
    return;
  }
  loop_ = true;
  loopStart_ = start;
  loopEnd_ = end;
  crossfade_ = std::max<int64_t>(
      1, std::min<int64_t>(std::llround(kLoopCrossfade * sampleRate_), (end - start) / 4));
}

void Engine::setBeats(const double *frames, const uint8_t *downbeats, int count) {
  beats_.clear();
  downbeats_.clear();
  if (count <= 0 || frames == nullptr) return;
  beats_.assign(frames, frames + count);
  if (downbeats != nullptr) {
    downbeats_.assign(downbeats, downbeats + count);
  } else {
    downbeats_.assign(static_cast<size_t>(count), 0);
  }
}

void Engine::setQuality(int quality) {
  const int next = quality == DSP_QUALITY_CHEAPER ? DSP_QUALITY_CHEAPER : DSP_QUALITY_DEFAULT;
  if (next == quality_) return;
  quality_ = next;
  if (transport_ == DSP_PLAYING) {
    action_ = Action::Reconfigure;
  } else {
    configure();
  }
}

void Engine::play(int countInBars) {
  if (transport_ != DSP_STOPPED || duration_ == 0) return;
  if (countInBars <= 0) {
    if (startOrWait(outputFrame_)) {
      pending_.push_back({DSP_EVENT_STARTED, 0, 0, 0, static_cast<double>(startPosition_)});
    }
    return;
  }
  double period;
  int beatsPerBar;
  upcomingTempo(startPosition_, period, beatsPerBar);
  const double outputPeriod = period / rate_;
  const int clicks = std::min<int>(countInBars * beatsPerBar, static_cast<int>(kMaxVoices / 2));
  for (int k = 0; k < clicks; ++k) {
    voices_.push_back({outputFrame_ + std::llround(k * outputPeriod), k % beatsPerBar == 0, k});
  }
  downbeatFrame_ = outputFrame_ + std::llround(clicks * outputPeriod);
  transport_ = DSP_COUNT_IN;
}

void Engine::pause() {
  if (transport_ == DSP_COUNT_IN || transport_ == DSP_WAITING) {
    clearCountIn();
    transport_ = DSP_STOPPED;
    pending_.push_back({DSP_EVENT_STOPPED, 0, 0, 0, static_cast<double>(startPosition_)});
  } else if (transport_ == DSP_PLAYING) {
    action_ = Action::Pause;
  }
}

void Engine::seek(int64_t frame) {
  frame = std::clamp<int64_t>(frame, 0, duration_);
  if (transport_ == DSP_PLAYING) {
    action_ = Action::Seek;
    actionTarget_ = frame;
  } else {
    startPosition_ = frame;
  }
}

void Engine::clearCountIn() {
  voices_.erase(std::remove_if(voices_.begin(), voices_.end(),
                               [](const Voice &v) { return v.countIn >= 0; }),
                voices_.end());
}

double Engine::latency() const {
  return stretch_.inputLatency() + stretch_.outputLatency() * rate_;
}

// Resets the stretcher with outputSeek() so that the first output frame at `frame` is exactly
// `position`, with the library's reflected pre-roll instead of a start-up transient.
void Engine::alignedStart(int64_t position, int64_t frame) {
  const int length = stretch_.outputSeekLength(static_cast<float>(rate_));
  readPosition_ = position;
  inputCounter_ = 0;
  carry_ = 0;
  segmentCount_ = 0;
  pushSegment(0, static_cast<double>(position), false);
  for (auto &stem : stems_) stem.gain = stem.target;
  read(length);
  stretch_.outputSeek(input_, length);
  inputCounter_ = length;
  markCount_ = 0;
  const double processing = length - stretch_.inputLatency();
  pushMark(frame - stretch_.outputLatency(), processing - stretch_.outputLatency() * rate_);
  pushMark(frame, processing);
  playingFrom_ = frame;
}

// Starts playing startPosition_ at output frame `frame` when the PCM it needs is resident;
// otherwise waits (DSP_WAITING) and process() starts it at the first block where it is.
bool Engine::startOrWait(int64_t frame) {
  if (!covered(startPosition_, stretch_.outputSeekLength(static_cast<float>(rate_)) + kStartAhead)) {
    transport_ = DSP_WAITING;
    return false;
  }
  alignedStart(startPosition_, frame);
  transport_ = DSP_PLAYING;
  return true;
}

// Whether every stem's chunks over [from, to) are resident (frames past a stem's end are silence).
bool Engine::resident(int64_t from, int64_t to) const {
  for (const auto &stem : stems_) {
    const int64_t lo = std::max<int64_t>(from, 0);
    const int64_t hi = std::min(to, stem.frames);
    if (lo >= hi) continue;
    for (int64_t chunk = lo / stem.chunkFrames; chunk <= (hi - 1) / stem.chunkFrames; ++chunk) {
      if (stem.chunks[chunk] == nullptr) return false;
    }
  }
  return true;
}

// Whether read() can take `frames` frames from `position` without a missing chunk: the frames
// themselves across loop wraps, and the frames before the loop start that the seam fades in.
bool Engine::covered(int64_t position, int64_t frames) const {
  while (frames > 0) {
    if (loop_ && position == loopEnd_) position = loopStart_;
    const int64_t end = loop_ && position < loopEnd_ ? std::min(loopEnd_, position + frames)
                                                     : position + frames;
    if (!resident(position, end)) return false;
    if (loop_) {
      const int64_t length = loopEnd_ - loopStart_;
      const int64_t fadeFrom = std::max({position, loopEnd_ - crossfade_, loopStart_});
      const int64_t fadeTo = std::min(end, loopEnd_);
      if (fadeFrom < fadeTo && !resident(fadeFrom - length, fadeTo - length)) return false;
    }
    frames -= end - position;
    position = end;
  }
  return true;
}

void Engine::mixAt(int64_t position, float gainScale, float &left, float &right) const {
  if (position < 0) return;
  for (const auto &stem : stems_) {
    if (position >= stem.frames) continue;
    const int64_t chunk = position / stem.chunkFrames;
    const int16_t *pcm = stem.chunks[chunk];
    if (pcm == nullptr) continue; // only while fading out into a missing chunk (Action::Starve)
    const float gain = stem.gain * gainScale * (1.0f / 32768.0f);
    const size_t index = static_cast<size_t>(position - chunk * stem.chunkFrames) * 2;
    left += pcm[index] * gain;
    right += pcm[index + 1] * gain;
  }
}

// Reads `frames` mixed input frames into input_, wrapping at the loop end. The last crossfade_
// frames before the loop end fade into the frames just before the loop start, so the frame
// after the wrap continues the faded-in audio and the stretcher sees one continuous signal.
void Engine::read(int frames) {
  for (int i = 0; i < frames; ++i) {
    if (loop_ && readPosition_ == loopEnd_) {
      readPosition_ = loopStart_;
      pushSegment(static_cast<double>(inputCounter_ + i), static_cast<double>(loopStart_), true);
    }
    for (auto &stem : stems_) stem.gain += (stem.target - stem.gain) * gainCoeff_;
    float left = 0, right = 0;
    const int64_t fadeStart = loopEnd_ - crossfade_;
    if (loop_ && readPosition_ >= fadeStart && readPosition_ < loopEnd_ &&
        readPosition_ >= loopStart_) {
      const double t = (static_cast<double>(readPosition_ - fadeStart) + 0.5) / crossfade_;
      mixAt(readPosition_, static_cast<float>(std::cos(t * kPi / 2)), left, right);
      mixAt(readPosition_ - (loopEnd_ - loopStart_), static_cast<float>(std::sin(t * kPi / 2)),
            left, right);
    } else {
      mixAt(readPosition_, 1.0f, left, right);
    }
    input_[0][static_cast<size_t>(i)] = left;
    input_[1][static_cast<size_t>(i)] = right;
    ++readPosition_;
  }
}

void Engine::process(int frames) {
  frames = std::clamp(frames, 0, SPLITUNE_DSP_MAX_BLOCK);
  events_.assign(pending_.begin(), pending_.end());
  pending_.clear();
  for (auto &channel : output_) std::fill(channel.begin(), channel.begin() + frames, 0.0f);
  blockStart_ = outputFrame_;

  int done = 0;
  if (transport_ == DSP_COUNT_IN) {
    const int64_t untilDownbeat = downbeatFrame_ - outputFrame_;
    if (untilDownbeat < frames) {
      done = static_cast<int>(std::max<int64_t>(0, untilDownbeat));
      if (startOrWait(outputFrame_ + done)) {
        emit(DSP_EVENT_STARTED, done, true, static_cast<double>(startPosition_));
      }
    } else {
      done = frames;
    }
  } else if (transport_ == DSP_WAITING && startOrWait(outputFrame_)) {
    emit(DSP_EVENT_STARTED, 0, false, static_cast<double>(startPosition_));
  }
  if (transport_ == DSP_PLAYING && done < frames) renderPlaying(done, frames - done);
  renderClicks(frames);
  outputFrame_ += frames;
}

void Engine::renderPlaying(int offset, int frames) {
  const int64_t from = blockStart_ + offset;
  Action action = action_;
  action_ = Action::None;

  const double wanted = rate_ * frames + carry_;
  const int inputFrames = static_cast<int>(wanted);
  carry_ = wanted - inputFrames;
  // Running into a chunk that isn't resident: this block (already in the stretcher, so still
  // real audio) fades out and playback waits at the heard position for the chunk.
  if (action == Action::None && !covered(readPosition_, inputFrames)) action = Action::Starve;
  read(inputFrames);

  struct Channels {
    std::array<std::vector<float>, 2> &buffers;
    int offset;
    float *operator[](int c) { return buffers[static_cast<size_t>(c)].data() + offset; }
  } out{output_, offset};
  stretch_.process(input_, inputFrames, out, frames);
  inputCounter_ += inputFrames;
  pushMark(from + frames, static_cast<double>(inputCounter_ - stretch_.inputLatency()));

  const double fromCounter = processingAt(from - stretch_.outputLatency());
  const double toCounter = processingAt(from + frames - stretch_.outputLatency());
  scanHeard(offset, frames, fromCounter, toCounter);
  if (transport_ != DSP_PLAYING) return; // ended inside this block

  if (action == Action::None) return;
  // A pause, seek or preset change fades this block out (raised cosine) before it takes effect.
  for (int i = 0; i < frames; ++i) {
    const float fade = static_cast<float>(0.5 + 0.5 * std::cos(kPi * (i + 1) / frames));
    output_[0][static_cast<size_t>(offset + i)] *= fade;
    output_[1][static_cast<size_t>(offset + i)] *= fade;
  }
  const int64_t heardEnd = std::clamp<int64_t>(std::llround(sourceAt(toCounter)), 0, duration_);
  if (action == Action::Pause) {
    startPosition_ = heardEnd;
    transport_ = DSP_STOPPED;
    emit(DSP_EVENT_STOPPED, offset + frames - 1, false, static_cast<double>(heardEnd));
  } else if (action == Action::Starve) {
    startPosition_ = heardEnd;
    transport_ = DSP_WAITING;
  } else {
    if (action == Action::Reconfigure) configure();
    startPosition_ = action == Action::Seek ? actionTarget_ : heardEnd;
    if (startOrWait(from + frames)) {
      pending_.push_back({DSP_EVENT_STARTED, 0, 0, 0, static_cast<double>(startPosition_)});
    }
  }
}

// Emits the events heard in this block: loop wraps, beats (plus metronome clicks) and the end.
void Engine::scanHeard(int offset, int frames, double fromCounter, double toCounter) {
  if (toCounter <= fromCounter) return;
  const double span = toCounter - fromCounter;
  auto offsetOf = [&](double counter) {
    const int i = static_cast<int>(std::floor((counter - fromCounter) / span * frames));
    return offset + std::clamp(i, 0, frames - 1);
  };
  const bool loopHoldsEnd = loop_ && loopStart_ < duration_ && duration_ <= loopEnd_;

  for (int k = 0; k < segmentCount_; ++k) {
    const Segment &segment = segments_[static_cast<size_t>(k)];
    const double segmentStart = k == 0 ? std::numeric_limits<double>::lowest() : segment.counter;
    const double segmentEnd = k + 1 < segmentCount_ ? segments_[static_cast<size_t>(k + 1)].counter
                                                    : std::numeric_limits<double>::max();
    const double lo = std::max(fromCounter, segmentStart);
    const double hi = std::min(toCounter, segmentEnd);
    if (lo >= hi) continue;

    if (segment.wrap && segment.counter >= fromCounter) {
      ++heardPasses_;
      emit(DSP_EVENT_LOOP_WRAP, offsetOf(segment.counter), true, static_cast<double>(heardPasses_));
    }
    const double sourceLo = segment.source + (lo - segment.counter);
    const double sourceHi = segment.source + (hi - segment.counter);
    auto beat = std::lower_bound(beats_.begin(), beats_.end(), sourceLo);
    for (; beat != beats_.end() && *beat < sourceHi; ++beat) {
      const size_t index = static_cast<size_t>(beat - beats_.begin());
      const bool accent = downbeats_[index] != 0;
      const int at = offsetOf(segment.counter + (*beat - segment.source));
      emit(DSP_EVENT_BEAT, at, accent, static_cast<double>(index));
      if (metronome_ && voices_.size() < kMaxVoices) voices_.push_back({blockStart_ + at, accent, -1});
    }
    const double end = static_cast<double>(duration_);
    if (!loopHoldsEnd && sourceLo <= end && end < sourceHi) {
      const int at = offsetOf(segment.counter + (end - segment.source));
      for (int i = at; i < offset + frames; ++i) {
        const float fade = i - at < kEndFade ? 1.0f - static_cast<float>(i - at) / kEndFade : 0.0f;
        output_[0][static_cast<size_t>(i)] *= fade;
        output_[1][static_cast<size_t>(i)] *= fade;
      }
      startPosition_ = duration_;
      transport_ = DSP_STOPPED;
      action_ = Action::None;
      emit(DSP_EVENT_ENDED, at, false, end);
      return;
    }
  }
}

void Engine::renderClicks(int frames) {
  const auto length = static_cast<int64_t>(clickAccent_.size());
  for (auto &voice : voices_) {
    const int64_t start = voice.start - blockStart_;
    if (start >= frames) continue;
    if (voice.countIn >= 0 && start >= 0) {
      emit(DSP_EVENT_COUNT_IN_BEAT, static_cast<int>(start), voice.accent, voice.countIn);
    }
    const auto &click = voice.accent ? clickAccent_ : clickNormal_;
    const int64_t first = std::max<int64_t>(0, start);
    const int64_t last = std::min<int64_t>(frames, start + length);
    for (int64_t i = first; i < last; ++i) {
      const float sample = click[static_cast<size_t>(i - start)] * clickGain_;
      output_[0][static_cast<size_t>(i)] += sample;
      output_[1][static_cast<size_t>(i)] += sample;
    }
  }
  voices_.erase(std::remove_if(voices_.begin(), voices_.end(),
                               [&](const Voice &v) { return v.start + length <= blockStart_ + frames; }),
                voices_.end());
}

void Engine::emit(int type, int offset, bool accent, double value) {
  events_.push_back({type, offset, accent ? 1 : 0, 0, value});
}

void Engine::pushSegment(double counter, double source, bool wrap) {
  if (segmentCount_ == static_cast<int>(segments_.size())) {
    std::move(segments_.begin() + 1, segments_.end(), segments_.begin());
    --segmentCount_;
  }
  segments_[static_cast<size_t>(segmentCount_++)] = {counter, source, wrap};
}

void Engine::pushMark(int64_t frame, double processing) {
  marks_[static_cast<size_t>(markHead_)] = {frame, processing};
  markHead_ = (markHead_ + 1) % static_cast<int>(marks_.size());
  markCount_ = std::min(markCount_ + 1, static_cast<int>(marks_.size()));
}

// Processing time at an output frame: interpolated between marks, extrapolated at the current
// rate past either end.
double Engine::processingAt(int64_t frame) const {
  const int size = static_cast<int>(marks_.size());
  auto mark = [&](int age) -> const Mark & {
    return marks_[static_cast<size_t>((markHead_ - 1 - age + size) % size)];
  };
  if (markCount_ == 0) return 0;
  const Mark &newest = mark(0);
  if (frame >= newest.frame) return newest.processing + (frame - newest.frame) * rate_;
  for (int age = 1; age < markCount_; ++age) {
    const Mark &older = mark(age);
    if (older.frame <= frame) {
      const Mark &newer = mark(age - 1);
      const double t = static_cast<double>(frame - older.frame) / (newer.frame - older.frame);
      return older.processing + t * (newer.processing - older.processing);
    }
  }
  const Mark &oldest = mark(markCount_ - 1);
  return oldest.processing - (oldest.frame - frame) * rate_;
}

double Engine::sourceAt(double counter) const {
  for (int k = segmentCount_ - 1; k >= 0; --k) {
    const Segment &segment = segments_[static_cast<size_t>(k)];
    if (segment.counter <= counter || k == 0) return segment.source + (counter - segment.counter);
  }
  return static_cast<double>(startPosition_);
}

double Engine::heard(int offset) const {
  const int64_t frame = blockStart_ + offset;
  if (transport_ != DSP_PLAYING || frame < playingFrom_) return static_cast<double>(startPosition_);
  return sourceAt(processingAt(frame - stretch_.outputLatency()));
}

// Beat period and bar length at a position, from the next few beats of the grid.
void Engine::upcomingTempo(int64_t position, double &period, int &beatsPerBar) const {
  period = kFallbackBeatPeriod * sampleRate_;
  beatsPerBar = kFallbackBeatsPerBar;
  const size_t count = beats_.size();
  if (count < 2) return;
  const double from = static_cast<double>(position) - kBeatTolerance * sampleRate_;
  size_t first = static_cast<size_t>(std::lower_bound(beats_.begin(), beats_.end(), from) - beats_.begin());
  first = std::min(first, count - 2);
  const size_t last = std::min(first + 4, count - 1);
  period = (beats_[last] - beats_[first]) / static_cast<double>(last - first);

  // The bar holding the start: its downbeat (at or before `first`, else the next one) and the
  // following downbeat.
  size_t bar = count;
  for (size_t i = first + 1; i-- > 0;) {
    if (downbeats_[i] != 0) {
      bar = i;
      break;
    }
  }
  if (bar == count) {
    for (size_t i = first; i < count; ++i) {
      if (downbeats_[i] != 0) {
        bar = i;
        break;
      }
    }
  }
  for (size_t i = bar + 1; i < count; ++i) {
    if (downbeats_[i] != 0) {
      beatsPerBar = std::clamp(static_cast<int>(i - bar), 1, 16);
      return;
    }
  }
}

} // namespace splitune
