import type { IncomingMessage, ServerResponse } from 'node:http';

interface GeminiRequest {
  task?: string;
  prompt?: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  fileBase64?: string;
  mimeType?: string;
}

interface ApiRequest extends IncomingMessage {
  body?: GeminiRequest;
}

interface ApiResponse extends ServerResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'The server-side Gemini API key is not configured.' });
  const body = req.body || {};
  if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
    return res.status(400).json({ error: 'A non-empty prompt is required.' });
  }
  const userParts: Array<Record<string, unknown>> = [{ text: body.prompt }];
  if (body.fileBase64 && body.mimeType) {
    userParts.push({ inlineData: { mimeType: body.mimeType, data: body.fileBase64.replace(/^data:[^,]+,/, '') } });
  }
  const contents = [
    ...(Array.isArray(body.history) ? body.history : []),
    { role: 'user', parts: userParts },
  ];
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(body.systemInstruction ? { systemInstruction: { parts: [{ text: body.systemInstruction }] } } : {}),
        contents,
        generationConfig: { temperature: body.task === 'extract_audit_cap' ? 0.1 : 0.7, maxOutputTokens: 4096 },
      }),
    });
    const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Gemini request failed.', details: payload });
    }
    const reply = (payload.candidates?.[0]?.content?.parts || []).map(part => part.text || '').join('').trim();
    if (!reply) return res.status(502).json({ error: 'Gemini returned an empty response.' });
    return res.status(200).json({ reply });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(502).json({ error: `Gemini request failed: ${message}` });
  }
}
