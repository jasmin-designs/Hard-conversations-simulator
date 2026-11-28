// Turns the learner's recorded voice into text (ElevenLabs speech-to-text).
// More reliable than the browser's built-in listening, especially on iPhones.
// Uses the same ELEVENLABS_API_KEY as Jordan's voice; the key needs
// "Speech to Text" access. If it's unavailable, the browser falls back to
// its built-in listening.

const MAX_BASE64 = 4_000_000; // about 3 MB of audio, several minutes of speech

export default async function handler(req, res) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (req.method === "GET") {
    res.status(200).json({ enabled: Boolean(key) && process.env.TRANSCRIBE !== "off" });
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Use GET or POST." });
    return;
  }
  if (!key) {
    res.status(404).json({ error: "Speech-to-text isn't set up.", code: "not_setup" });
    return;
  }
  const audio = typeof req.body?.audio === "string" ? req.body.audio : "";
  const type = typeof req.body?.type === "string" && /^audio\/[\w.+-]+/.test(req.body.type) ? req.body.type.split(";")[0] : "audio/webm";
  if (!audio || audio.length > MAX_BASE64) {
    res.status(400).json({ error: "The recording was empty or too long.", code: "bad_audio" });
    return;
  }

  try {
    const bytes = Buffer.from(audio, "base64");
    const ext = type.includes("mp4") || type.includes("m4a") || type.includes("aac") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
    const form = new FormData();
    form.append("file", new Blob([bytes], { type }), `speech.${ext}`);
    form.append("model_id", process.env.ELEVENLABS_STT_MODEL || "scribe_v1");
    form.append("language_code", "en");
    form.append("tag_audio_events", "false");

    const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: { "xi-api-key": key },
      body: form,
    });
    if (r.status === 401 || r.status === 403) {
      console.error("ElevenLabs speech-to-text not allowed", r.status, (await r.text()).slice(0, 300));
      res.status(403).json({ error: "Speech-to-text isn't allowed for this key.", code: "no_permission" });
      return;
    }
    if (!r.ok) {
      console.error("ElevenLabs speech-to-text error", r.status, (await r.text()).slice(0, 300));
      res.status(502).json({ error: "The speech service had a problem.", code: "service_error" });
      return;
    }
    const data = await r.json();
    res.status(200).json({ text: typeof data.text === "string" ? data.text.trim() : "" });
  } catch (error) {
    console.error("ElevenLabs speech-to-text failed", error);
    res.status(502).json({ error: "The speech service couldn't be reached.", code: "service_error" });
  }
}
