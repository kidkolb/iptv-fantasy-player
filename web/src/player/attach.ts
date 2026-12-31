import type { Source } from '../../../shared/types.ts';
import { errorFrom } from '../api.ts';
import { follow, unfollow } from './behind.ts';
import { secondsAhead } from './cushion.ts';
import { nameOf, setLanguages, tell } from './languages.ts';

export interface Failure { code: string; message: string }

export const UNSUPPORTED: Failure = {
  code: 'unsupported',
  message: 'This browser cannot play the video or audio format of this item. Another browser or device may support it.',
};

/**
 * Media elements do not say why loading failed, so ask the server for the reason.
 * Reads the status only and drops the body at once.
 */
async function diagnose(url: string): Promise<Failure> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20_000);
  try {
    const res = await fetch(url, { headers: { range: 'bytes=0-0' }, signal: abort.signal });
    if (res.ok) return UNSUPPORTED;
    return await errorFrom(res);
  } catch {
    return abort.signal.aborted
      ? { code: 'provider_timeout', message: 'The stream took too long to respond.' }
      : { code: 'offline', message: 'No connection to the server. Check your network and try again.' };
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
}

/** Connects a source to the video element. Returns a function that disconnects it. */
export async function attach(video: HTMLVideoElement, source: Source, startAt: number, onFail: (f: Failure) => void, live = false): Promise<() => void> {
  let done = false;
  const fail = (f: Failure | Promise<Failure>) => {
    if (done) return;
    done = true;
    void Promise.resolve(f).then(onFail);
  };
  const reset = () => {
    unfollow(video);
    setLanguages(video, null);
    video.removeAttribute('src');
    video.load();
  };

  if (source.type === 'hls') {
    const { default: Hls } = await import('hls.js');
    if (Hls.isSupported()) {
      const once = { maxTimeToFirstByteMs: 20_000, maxLoadTimeMs: 20_000, timeoutRetry: null, errorRetry: null };
      const hls = new Hls({
        startPosition: startAt > 0 ? startAt : -1,
        backBufferLength: 30,
        // Load further ahead than the default 30 seconds when the stream offers it.
        maxBufferLength: 60,
        maxBufferSize: 120 * 1000 * 1000,
        // No more detail than a small picture can show, which saves a lot with several at once.
        capLevelToPlayerSize: 'small' in video.dataset,
        // The first request is retried by usePlayer, which can also switch source.
        manifestLoadPolicy: { default: once },
      });
      let recovered = false;
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
          recovered = true;
          hls.recoverMediaError();
        } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          fail(diagnose(data.frag?.url ?? data.url ?? source.url).then((f) =>
            f === UNSUPPORTED ? { code: 'network', message: 'The stream was interrupted.' } : f));
        } else fail(UNSUPPORTED);
      });
      setLanguages(video, {
        list: () => hls.audioTracks.map((t, i) => ({ name: nameOf(t.lang ?? '', t.name, i), code: t.lang ?? '', on: i === hls.audioTrack })),
        choose: (i) => { hls.audioTrack = i; },
      });
      for (const e of [Hls.Events.AUDIO_TRACKS_UPDATED, Hls.Events.AUDIO_TRACK_SWITCHED] as const) hls.on(e, () => tell(video));
      hls.loadSource(source.url);
      hls.attachMedia(video);
      if (live) follow(video, () => hls.latency);
      return () => { done = true; hls.destroy(); reset(); };
    }
    if (!video.canPlayType('application/vnd.apple.mpegurl')) {
      fail(UNSUPPORTED);
      return () => { done = true; };
    }
    // Safari without Media Source Extensions plays HLS itself, through the code below.
  }

  if (source.type === 'mpegts') {
    const { default: mpegts } = await import('mpegts.js');
    if (!mpegts.isSupported()) {
      fail(UNSUPPORTED);
      return () => { done = true; };
    }
    mpegts.LoggingControl.enableAll = false;
    const player = mpegts.createPlayer(
      // The demuxer runs in a blob worker, where relative addresses do not resolve.
      { type: 'mpegts', isLive: true, url: new URL(source.url, location.href).href },
      { enableWorker: true, lazyLoad: false, autoCleanupSourceBuffer: true },
    );
    player.on(mpegts.Events.ERROR, (type: string) =>
      fail(type === mpegts.ErrorTypes.NETWORK_ERROR
        ? diagnose(source.url).then((f) => f === UNSUPPORTED ? { code: 'network', message: 'The stream was interrupted.' } : f)
        : UNSUPPORTED));
    player.attachMediaElement(video);
    follow(video, () => secondsAhead(video));
    player.load();
    return () => { done = true; player.destroy(); reset(); };
  }

  const onError = () => {
    // Codes 1 to 4: aborted, network, decode, not supported (which also covers HTTP errors).
    if (video.error?.code === MediaError.MEDIA_ERR_DECODE) fail(UNSUPPORTED);
    else fail(diagnose(source.url));
  };
  const seek = () => { if (startAt > 0) video.currentTime = startAt; };
  video.addEventListener('error', onError);
  video.addEventListener('loadedmetadata', seek, { once: true });
  video.src = source.url;
  return () => {
    done = true;
    video.removeEventListener('error', onError);
    video.removeEventListener('loadedmetadata', seek);
    reset();
  };
}
