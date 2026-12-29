/* One frame out of a film, as a picture: the last frame of a clip (to keep, or to start the next shot from). */
export function grabFrame(src: string, t: number, height = 720): Promise<Blob | null> {
  return new Promise((done) => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.playsInline = true; v.crossOrigin = 'anonymous';
    let over = false;
    const end = (b: Blob | null) => { if (over) return; over = true; window.clearTimeout(timer); v.removeAttribute('src'); done(b); };
    const timer = window.setTimeout(() => end(null), 6000);
    v.onerror = () => end(null);
    v.onseeked = () => {
      try {
        const w = Math.max(1, Math.round(height * (v.videoWidth / (v.videoHeight || 1))));
        const c = document.createElement('canvas');
        c.width = w; c.height = height;
        c.getContext('2d')?.drawImage(v, 0, 0, w, height);
        c.toBlob((b) => end(b), 'image/jpeg', 0.9);
      } catch { end(null); }
    };
    v.onloadedmetadata = () => { try { v.currentTime = Math.max(0, Math.min(t, (v.duration || t) - 0.05)); } catch { end(null); } };
    v.src = src;
  });
}
