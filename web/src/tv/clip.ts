// Short films made beforehand by dev/tv-media, played by the browser itself. They have an alpha channel, so they
// can lie over the page or over live video, and so that the TV's own video decoder is left alone.
const urls = import.meta.glob<string>(['./media/*.webm', '!./media/battle-*.webm'], { eager: true, query: '?url', import: 'default' });

/** Gets a clip ready to play. Fails where the TV cannot play it, or would show it on black. */
export async function clip(name: string, seeThrough: boolean): Promise<{ video: HTMLVideoElement; close: () => void }> {
  const res = await fetch(urls[`./media/${name}.webm`]!);
  if (!res.ok) throw new Error(`no clip called ${name}`);
  const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'video/webm' }));
  const video = document.createElement('video');
  const close = () => { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); URL.revokeObjectURL(url); };
  video.muted = video.playsInline = video.disableRemotePlayback = true;
  video.preload = 'auto';
  try {
    await new Promise<void>((done, fail) => {
      const patience = setTimeout(() => fail(new Error('the clip took too long')), 4_000);
      video.oncanplay = () => { clearTimeout(patience); done(); };
      video.onerror = () => { clearTimeout(patience); fail(new Error(`this TV cannot play clips (${video.error?.message})`)); };
      video.src = url;
    });
    video.oncanplay = video.onerror = null;
    if (seeThrough) { // They all begin empty.
      const dot = document.createElement('canvas');
      dot.width = dot.height = 4;
      const pen = dot.getContext('2d', { willReadFrequently: true })!;
      pen.drawImage(video, 0, 0, 4, 4);
      if (pen.getImageData(0, 0, 4, 4).data[3]! > 200) throw new Error('this TV shows clips on black');
    }
  } catch (err) { close(); throw err; }
  return { video, close };
}
