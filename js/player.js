const LS_KEY = 'club-player';
const REPEAT_MODES = ['off', 'all', 'one'];

/**
 * 재생 대기열과 셔플/반복 상태를 관리한다.
 * 이벤트: 'change' (곡/재생 상태/모드 변경), 'time' (재생 위치 변경), 'error'
 */
export class Player extends EventTarget {
  constructor() {
    super();
    const a = (this.audio = new Audio());
    a.preload = 'metadata';
    this.queue = [];
    this.order = []; // 재생 순서 (queue 인덱스 배열)
    this.pos = -1; // order 안에서 현재 위치
    this.contextId = null;

    const saved = safeParse(localStorage.getItem(LS_KEY));
    this.shuffle = !!saved.shuffle;
    this.repeat = REPEAT_MODES.includes(saved.repeat) ? saved.repeat : 'off';
    a.volume = typeof saved.volume === 'number' ? saved.volume : 0.8;
    a.muted = !!saved.muted;

    a.addEventListener('timeupdate', () => this.emit('time'));
    a.addEventListener('durationchange', () => this.emit('time'));
    for (const ev of ['play', 'pause', 'volumechange']) {
      a.addEventListener(ev, () => {
        this.save();
        this.emit('change');
      });
    }
    a.addEventListener('ended', () => this.next(true));
    a.addEventListener('error', () => {
      if (this.current) this.emit('error');
    });
  }

  emit(type) { this.dispatchEvent(new Event(type)); }

  save() {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ shuffle: this.shuffle, repeat: this.repeat, volume: this.audio.volume, muted: this.audio.muted }),
    );
  }

  get current() { return this.pos >= 0 ? this.queue[this.order[this.pos]] ?? null : null; }
  get playing() { return !!this.current && !this.audio.paused; }
  get time() { return this.audio.currentTime || 0; }
  get duration() {
    const d = this.audio.duration;
    return Number.isFinite(d) ? d : this.current?.duration ?? 0;
  }

  /** list 를 대기열로 만들고 start 번째 곡부터 재생한다. */
  playList(list, start = 0, contextId = null) {
    if (!list.length) return;
    this.queue = list.slice();
    this.contextId = contextId;
    this.arrange(Math.min(Math.max(start, 0), list.length - 1));
    this.load(true);
  }

  arrange(first) {
    const n = this.queue.length;
    if (this.shuffle) {
      const rest = [...Array(n).keys()].filter((i) => i !== first);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      this.order = first >= 0 ? [first, ...rest] : rest;
      this.pos = 0;
    } else {
      this.order = [...Array(n).keys()];
      this.pos = Math.max(first, 0);
    }
  }

  load(autoplay) {
    const t = this.current;
    if (!t) return;
    this.audio.src = t.audio;
    this.emit('change');
    this.emit('time');
    if (autoplay) this.play();
  }

  play() {
    if (!this.current) return;
    this.audio.play().catch((err) => {
      if (err.name !== 'AbortError') this.emit('error');
    });
  }
  pause() { this.audio.pause(); }
  toggle() {
    if (!this.current) return;
    if (this.audio.paused) this.play();
    else this.pause();
  }

  /** auto=true 는 곡이 끝나서 자동으로 넘어가는 경우 */
  next(auto = false) {
    if (!this.current) return;
    if (auto && this.repeat === 'one') {
      this.audio.currentTime = 0;
      this.play();
      return;
    }
    if (this.pos < this.order.length - 1) {
      this.pos++;
      this.load(true);
      return;
    }
    // 대기열의 마지막 곡
    if (this.repeat === 'all' || !auto) {
      if (this.shuffle && this.order.length > 1) {
        const last = this.order[this.pos];
        this.arrange(-1);
        if (this.order[0] === last) [this.order[0], this.order[1]] = [this.order[1], this.order[0]];
      } else {
        this.pos = 0;
      }
      this.load(true);
      return;
    }
    // 반복 꺼짐 상태에서 끝까지 재생함 → 정지
    this.audio.currentTime = 0;
    this.emit('change');
  }

  prev() {
    if (!this.current) return;
    if (this.audio.currentTime > 3 || (this.pos === 0 && this.repeat !== 'all')) {
      this.audio.currentTime = 0;
      this.play();
      return;
    }
    this.pos = this.pos > 0 ? this.pos - 1 : this.order.length - 1;
    this.load(true);
  }

  seek(sec) {
    if (!this.current) return;
    const d = this.duration;
    this.audio.currentTime = Math.min(Math.max(sec, 0), d || sec);
    this.emit('time');
  }

  setShuffle(on) {
    this.shuffle = on;
    if (this.queue.length) this.arrange(this.order[this.pos] ?? -1);
    this.save();
    this.emit('change');
  }

  cycleRepeat() {
    this.repeat = REPEAT_MODES[(REPEAT_MODES.indexOf(this.repeat) + 1) % REPEAT_MODES.length];
    this.save();
    this.emit('change');
  }

  setVolume(v) {
    this.audio.volume = Math.min(Math.max(v, 0), 1);
    if (v > 0) this.audio.muted = false;
  }
  toggleMute() { this.audio.muted = !this.audio.muted; }
}

function safeParse(s) {
  try {
    return JSON.parse(s) ?? {};
  } catch {
    return {};
  }
}
