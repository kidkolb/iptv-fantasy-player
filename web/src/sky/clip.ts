// Short films with an alpha channel, made beforehand by dev/tv-media and played by the browser itself.
/** Gets a clip ready to play. Fails where the browser cannot play it, or would show it on black. */
export async function playable(address: string, seeThrough: boolean): Promise<{ video: HTMLVideoElement; close: () => void }> {
  const res = await fetch(address);
  if (!res.ok) throw new Error('no such clip');
  const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'video/webm' }));
  const video = document.createElement('video');
  const close = () => { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); URL.revokeObjectURL(url); };
  video.muted = video.playsInline = video.disableRemotePlayback = true;
  video.preload = 'auto';
  try {
    await new Promise<void>((done, fail) => {
      const patience = setTimeout(() => fail(new Error('the clip took too long')), 4_000);
      video.oncanplay = () => { clearTimeout(patience); done(); };
      video.onerror = () => { clearTimeout(patience); fail(new Error(`this device cannot play clips (${video.error?.message})`)); };
      video.src = url;
    });
    video.oncanplay = video.onerror = null;
    if (seeThrough) { // They all begin empty.
      const dot = document.createElement('canvas');
      dot.width = dot.height = 4;
      const pen = dot.getContext('2d', { willReadFrequently: true })!;
      pen.drawImage(video, 0, 0, 4, 4);
      if (pen.getImageData(0, 0, 4, 4).data[3]! > 200) throw new Error('this device shows clips on black');
    }
  } catch (err) { close(); throw err; }
  return { video, close };
}
