interface YTPlayerInstance {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted?: () => boolean;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getIframe?: () => HTMLIFrameElement;
}

interface YTNamespace {
  Player: new (
    elementId: string | HTMLElement,
    config: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export type YtPlaybackEvent = {
  state: 'playing' | 'paused' | 'ended' | 'buffering' | 'blocked' | 'error';
  errorCode?: number;
};

class YouTubeStreamEngine {
  private player: YTPlayerInstance | null = null;
  private readyPromise: Promise<YTPlayerInstance> | null = null;
  private stateListeners = new Set<(ev: YtPlaybackEvent) => void>();
  private timeListeners = new Set<(time: number, duration: number) => void>();
  private pollTimer: number | null = null;
  private watchdogTimer: number | null = null;
  private currentVideoId: string | null = null;
  private desiredVolume = 85;
  private desiredRate = 1.0;

  public subscribeState(cb: (ev: YtPlaybackEvent) => void): () => void {
    this.stateListeners.add(cb);
    return () => this.stateListeners.delete(cb);
  }

  public subscribeTime(cb: (time: number, duration: number) => void): () => void {
    this.timeListeners.add(cb);
    return () => this.timeListeners.delete(cb);
  }

  private emitState(ev: YtPlaybackEvent) {
    this.stateListeners.forEach((cb) => cb(ev));
  }

  private clearWatchdog() {
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private startPlaybackWatchdog() {
    this.clearWatchdog();
    this.watchdogTimer = window.setTimeout(() => {
      if (!this.player) return;
      try {
        const st = this.player.getPlayerState();
        // If still UNSTARTED (-1) or CUED (5) after 2.4s, mobile autoplay blocked it
        if (st === -1 || st === 5) {
          this.emitState({ state: 'blocked' });
        }
      } catch {
        // ignore
      }
    }, 2400);
  }

  private startPolling() {
    if (this.pollTimer !== null) return;
    this.pollTimer = window.setInterval(() => {
      if (!this.player) return;
      try {
        const state = this.player.getPlayerState();
        if (state === 1) {
          const t = this.player.getCurrentTime() || 0;
          const d = this.player.getDuration() || 0;
          this.timeListeners.forEach((cb) => cb(t, d));
        }
      } catch {
        // player not ready
      }
    }, 220);
  }

  private configureIframePermissions(p: YTPlayerInstance) {
    try {
      const iframe = p.getIframe?.();
      if (iframe) {
        iframe.setAttribute(
          'allow',
          'autoplay; encrypted-media; picture-in-picture; fullscreen; accelerometer; gyroscope'
        );
        iframe.setAttribute('playsinline', '1');
      }
    } catch {
      // ignore
    }
  }

  private loadApiScript(): Promise<YTNamespace> {
    if (window.YT && window.YT.Player) {
      return Promise.resolve(window.YT);
    }
    return new Promise((resolve, reject) => {
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevReady?.();
        if (window.YT) resolve(window.YT);
        else reject(new Error('YouTube IFrame API failed to initialize.'));
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => reject(new Error('Could not load YouTube IFrame API script.'));
        document.head.appendChild(tag);
      }
    });
  }

  public preload(): void {
    void this.ensurePlayer().catch(() => {
      // will retry on user tap
    });
  }

  public isReady(): boolean {
    return this.player !== null;
  }

  public async ensurePlayer(containerEl?: HTMLElement | null): Promise<YTPlayerInstance> {
    if (this.player) return this.player;
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = (async () => {
      const YT = await this.loadApiScript();
      const targetEl = containerEl || document.getElementById('apu-yt-player-slot');
      if (!targetEl) {
        this.readyPromise = null;
        throw new Error('YouTube player container element missing.');
      }

      return new Promise<YTPlayerInstance>((resolve) => {
        const p = new YT.Player(targetEl, {
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            disablekb: 1,
            enablejsapi: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              this.player = p;
              this.configureIframePermissions(p);
              try {
                p.unMute();
                p.setVolume(Math.round(this.desiredVolume * this.fadeMultiplier));
                p.setPlaybackRate(this.desiredRate);
              } catch {
                // ignore
              }
              this.startPolling();
              resolve(p);
            },
            onStateChange: (ev) => {
              if (ev.data === 1) {
                this.clearWatchdog();
                try {
                  const effective = Math.round(this.desiredVolume * this.fadeMultiplier);
                  if (effective > 0 && p.isMuted?.()) {
                    p.unMute();
                  }
                  p.setVolume(effective);
                } catch {
                  // ignore
                }
                this.emitState({ state: 'playing' });
              } else if (ev.data === 2) {
                this.clearWatchdog();
                this.emitState({ state: 'paused' });
              } else if (ev.data === 0) {
                this.clearWatchdog();
                this.emitState({ state: 'ended' });
              } else if (ev.data === 3) {
                this.emitState({ state: 'buffering' });
              }
            },
            onError: (ev) => {
              this.clearWatchdog();
              this.emitState({ state: 'error', errorCode: ev.data });
            },
          },
        });
        this.configureIframePermissions(p);
      });
    })();

    return this.readyPromise;
  }

  /**
   * Starts playback synchronously when the player is already warm (critical on Android Chrome
   * so user-tap gesture activation does not expire before loadVideoById/playVideo).
   */
  public loadAndPlay(videoId: string, startSec = 0, autoPlay = true): Promise<void> {
    this.currentVideoId = videoId;
    const startSeconds = Math.max(0, startSec);

    if (this.player) {
      this.applyLoad(this.player, videoId, startSeconds, autoPlay);
      return Promise.resolve();
    }

    return this.ensurePlayer().then((p) => {
      if (this.currentVideoId !== videoId) return;
      this.applyLoad(p, videoId, startSeconds, autoPlay);
    });
  }

  private applyLoad(p: YTPlayerInstance, videoId: string, startSeconds: number, autoPlay: boolean) {
    try {
      this.configureIframePermissions(p);
      if (this.desiredVolume > 0) {
        p.unMute();
      } else {
        p.mute();
      }
      p.setVolume(this.desiredVolume);
      if (autoPlay) {
        p.loadVideoById({ videoId, startSeconds });
        p.playVideo();
        p.setPlaybackRate(this.desiredRate);
        this.startPlaybackWatchdog();
      } else {
        this.clearWatchdog();
        p.cueVideoById({ videoId, startSeconds });
      }
    } catch {
      this.emitState({ state: 'blocked' });
    }
  }

  public getLoadedVideoId(): string | null {
    return this.currentVideoId;
  }

  public play(): void {
    if (!this.player) return;
    try {
      if (this.desiredVolume > 0) this.player.unMute();
      this.player.setVolume(this.desiredVolume);
      this.player.playVideo();
      this.startPlaybackWatchdog();
    } catch {
      this.emitState({ state: 'blocked' });
    }
  }

  public pause(): void {
    this.clearWatchdog();
    try {
      this.player?.pauseVideo();
    } catch {
      // ignore
    }
  }

  public stop(): void {
    this.clearWatchdog();
    try {
      this.player?.pauseVideo();
    } catch {
      // ignore
    }
  }

  public seekTo(seconds: number): void {
    try {
      this.player?.seekTo(Math.max(0, seconds), true);
    } catch {
      // ignore
    }
  }

  private fadeMultiplier = 1;
  private lastAppliedYtVolume = -1;

  public setVolume(vol01: number): void {
    this.desiredVolume = Math.round(Math.max(0, Math.min(1, vol01)) * 100);
    this.applyEffectiveVolume();
  }

  public setFadeMultiplier(mult: number): void {
    this.fadeMultiplier = Math.max(0, Math.min(1, mult));
    this.applyEffectiveVolume();
  }

  private applyEffectiveVolume(): void {
    const effective = Math.round(this.desiredVolume * this.fadeMultiplier);
    if (effective === this.lastAppliedYtVolume) return;
    this.lastAppliedYtVolume = effective;
    try {
      if (effective === 0) {
        this.player?.mute();
      } else {
        this.player?.unMute();
      }
      this.player?.setVolume(effective);
    } catch {
      // ignore before ready
    }
  }

  public setPlaybackRate(rate: number): void {
    this.desiredRate = Math.max(0.5, Math.min(2.0, rate));
    try {
      this.player?.setPlaybackRate(this.desiredRate);
    } catch {
      // ignore before ready
    }
  }
}

export const youtubeEngine = new YouTubeStreamEngine();
