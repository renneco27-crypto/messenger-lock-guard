/**
 * Offscreen document for silent single-frame webcam capture.
 * Uses only Web APIs + chrome.runtime messaging (MV3 offscreen rules).
 */

async function captureFrame() {
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
      audio: false
    });

    const video = document.getElementById('video');
    const canvas = document.getElementById('canvas');
    video.srcObject = stream;

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Camera timeout')), 4000);
      video.onloadeddata = () => {
        clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('Video element error'));
      };
    });

    await video.play();
    // Brief warm-up so auto-exposure cameras don't return a dark frame
    await new Promise((resolve) => setTimeout(resolve, 250));

    const width = video.videoWidth || 320;
    const height = video.videoHeight || 240;
    const targetWidth = Math.min(320, width);
    const targetHeight = Math.round((height / width) * targetWidth) || 240;

    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    return { ok: true, photo: dataUrl };
  } catch (err) {
    return { ok: false, error: err?.message || 'Camera capture failed' };
  } finally {
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    const video = document.getElementById('video');
    if (video) {
      video.srcObject = null;
    }
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target !== 'offscreen' || message?.type !== 'CAPTURE_SNAPSHOT') {
    return false;
  }

  (async () => {
    const result = await captureFrame();
    sendResponse(result);
  })();

  return true;
});
