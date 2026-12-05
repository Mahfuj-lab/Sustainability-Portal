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

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'] as const;

// Priority order for model fallback when primary model fails
const MODEL_PRIORITY = {
  'gemini-2.5-flash': ['gemini-2.5-flash-lite', 'gemini-2.0-flash'],
  'gemini-2.5-flash-lite': ['gemini-2.0-flash'],
  'gemini-2.0-flash': []
};

interface GeminiPayload {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  error?: { code?: number; message?: string; status?: string };
  message?: string;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const apiKey = (process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '').trim();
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
  const requestBody = JSON.stringify({
    ...(body.systemInstruction ? { systemInstruction: { parts: [{ text: body.systemInstruction }] } } : {}),
    contents,
    generationConfig: { temperature: body.task === 'extract_audit_cap' ? 0.1 : 0.7, maxOutputTokens: 4096 },
  });

  let lastStatus = 502;
  let lastError = 'Gemini request failed.';
  let lastDetails: unknown = undefined;

  for (const model of GEMINI_MODELS) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: requestBody,
      });
      const rawText = await response.text();
      let payload: GeminiPayload = {};
      if (rawText) {
        try {
          payload = JSON.parse(rawText) as GeminiPayload;
        } catch {
          payload = { message: rawText };
        }
      }

      if (!response.ok) {
        const upstreamMessage = payload?.error?.message || payload?.message || response.statusText || 'Gemini request failed.';
        lastStatus = response.status;
        lastError = `Gemini API (${response.status}): ${upstreamMessage}`;
        lastDetails = payload;
        continue;
      }

      const reply = (payload.candidates?.[0]?.content?.parts || []).map(part => part.text || '').join('').trim();
      if (!reply) {
        lastStatus = 502;
        lastError = `Gemini API (502): ${model} returned an empty response.`;
        lastDetails = payload;
        continue;
      }

      return res.status(200).json({ reply, model });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      lastStatus = 502;
      lastError = `Gemini API (502): ${message}`;
      lastDetails = undefined;
    }
  }

  return res.status(lastStatus).json({ error: lastError, ...(lastDetails !== undefined ? { details: lastDetails } : {}) });
}
