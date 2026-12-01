/** Convert browser-supported media to WAV for the Python audio pipeline. */
export const MAX_BYTES = 20 * 1024 * 1024;

function encodeMonoWav(buffer) {
  const output = new ArrayBuffer(44 + 2 * buffer.length);
  const view = new DataView(output);
  const writeText = (offset, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, "RIFF");
  view.setUint32(4, output.byteLength - 8, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM encoding
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, 2 * buffer.sampleRate, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, 2 * buffer.length, true);

  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  for (let frame = 0; frame < buffer.length; frame++) {
    let sample = 0;
    for (const channel of channels) sample += channel[frame];
    sample = Math.max(-1, Math.min(1, sample / channels.length));
    view.setInt16(44 + 2 * frame, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return output;
}

export async function prepareAudio(file) {
  if (file.size > MAX_BYTES) throw new Error("Choose an audio file no larger than 20 MB.");
  const bytes = await file.arrayBuffer();
  const decoder = new TextDecoder();
  const container = decoder.decode(bytes.slice(0, 4));
  const format = decoder.decode(bytes.slice(8, 12));
  if (["RIFF", "RIFX", "RF64"].includes(container) && format === "WAVE") return bytes;

  let buffer;
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) throw new Error("This browser can only upload WAV audio.");
  const context = new AudioContext({ sampleRate: 48000 });
  try {
    buffer = await context.decodeAudioData(bytes);
  } catch {
    throw new Error("This browser could not read that audio format. Try a PCM WAV file.");
  } finally {
    await context.close();
  }
  if (buffer.duration < 0.25 || buffer.duration > 60) {
    throw new Error("Audio must be between 0.25 and 60 seconds long.");
  }
  return encodeMonoWav(buffer);
}

export async function startRecording(onComplete, onError) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    throw new Error("Voice recording needs browser microphone access on localhost or HTTPS.");
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    if (error.name === "NotAllowedError") throw new Error("Microphone access was denied. Allow it in browser settings or upload a file.");
    if (error.name === "NotFoundError") throw new Error("No microphone was found. Connect one or upload an audio file.");
    throw new Error("The microphone could not start. Check whether another application is using it.");
  }

  const stopTracks = () => stream.getTracks().forEach((track) => track.stop());
  try {
    const recorder = new MediaRecorder(stream);
    const chunks = [];
    let failed = false;
    let timer;
    recorder.addEventListener("dataavailable", ({ data }) => {
      if (data.size) chunks.push(data);
    });
    recorder.addEventListener("stop", () => {
      clearTimeout(timer);
      stopTracks();
      if (!failed) onComplete(new Blob(chunks, { type: recorder.mimeType }));
    }, { once: true });
    recorder.addEventListener("error", () => {
      failed = true;
      clearTimeout(timer);
      stopTracks();
      onError(new Error("The recording could not be completed. Try again or upload an audio file."));
    }, { once: true });
    recorder.start();
    // Leave room for recorder finalization within the 60-second upload limit.
    timer = setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, 59_000);
    return recorder;
  } catch {
    stopTracks();
    throw new Error("This browser could not start recording. Try uploading an audio file.");
  }
}

export function audioObjectUrl(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const decoded = atob(base64);
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}
