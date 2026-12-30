/**
 * Personal Word Vault auto-definition endpoint (/api/define).
 * Works both as a standalone Vercel Serverless Function (Web-Standard POST/OPTIONS)
 * and as a shared handler mounted by the local Express server (server.ts).
 */
import { GoogleGenAI } from '@google/genai';

export interface DefineApiResult {
  status: number;
  body: Record<string, unknown>;
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; code?: number; message?: string };
  const status =
    typeof anyErr?.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
      ? anyErr.status
      : typeof anyErr?.code === 'number' && anyErr.code >= 400 && anyErr.code < 600
        ? anyErr.code
        : 500;
  const rawMessage = anyErr?.message || 'Unable to fetch a definition right now.';

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Check GEMINI_API_KEY in your environment variables.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Rate limit reached. Please wait a moment and try again.',
    };
  }
  return { status, message: rawMessage };
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}

export async function defineWordRequest(inputBody: unknown): Promise<DefineApiResult> {
  try {
    const payload = inputBody && typeof inputBody === 'object' ? (inputBody as Record<string, unknown>) : {};
    const word = typeof payload.word === 'string' ? payload.word.trim().slice(0, 100) : '';
    const context = typeof payload.context === 'string' ? payload.context.trim().slice(0, 600) : '';
    const includeNepali = payload.includeNepali !== false;

    if (!word) {
      return {
        status: 400,
        body: { error: 'Please provide a word or short phrase to define.' },
      };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        status: 503,
        body: {
          error:
            'Gemini API key is not configured. Add GEMINI_API_KEY to your server environment variables (Settings > Secrets locally, or Project Settings > Environment Variables on Vercel).',
        },
      };
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are a clear, encouraging dictionary assistant for English fluency learners.
Given a word or short phrase (and optional context sentence), explain its meaning in plain, everyday English tailored to how it is used in the context sentence.
${includeNepali ? 'Also include an accurate, natural Nepali translation/gloss in Devanagari script followed by a short romanized reading hint in parentheses (e.g., "स्पष्ट / सहज (spashta / sahaj)").' : 'Leave nepaliGloss as an empty string.'}
Return concise, accurate fields matching the JSON schema.`,
      input: context
        ? `Word/Phrase: "${word}"\nContext sentence: "${context}"`
        : `Word/Phrase: "${word}"`,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            partOfSpeech: { type: 'string' },
            pronunciation: { type: 'string' },
            meaning: { type: 'string' },
            nepaliGloss: { type: 'string' },
            example: { type: 'string' },
            tags: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['partOfSpeech', 'pronunciation', 'meaning', 'nepaliGloss', 'example', 'tags'],
        },
      },
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      return {
        status: 502,
        body: { error: 'Empty response received from Gemini API.' },
      };
    }

    let data: Record<string, unknown>;
    try {
      data = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      console.error('[api/define] Gemini returned invalid JSON', rawJson.slice(0, 180));
      return {
        status: 502,
        body: { error: 'Dictionary service returned malformed JSON. Please retry.' },
      };
    }

    return {
      status: 200,
      body: {
        partOfSpeech: typeof data.partOfSpeech === 'string' ? data.partOfSpeech.trim() : '',
        pronunciation: typeof data.pronunciation === 'string' ? data.pronunciation.trim() : '',
        meaning: typeof data.meaning === 'string' ? data.meaning.trim() : '',
        nepaliGloss: typeof data.nepaliGloss === 'string' ? data.nepaliGloss.trim() : '',
        example: typeof data.example === 'string' ? data.example.trim() : '',
        tags: Array.isArray(data.tags) ? data.tags.filter((t): t is string => typeof t === 'string').slice(0, 3) : [],
      },
    };
  } catch (err) {
    const { status, message } = extractGeminiError(err);
    console.error('[api/define] Failed:', { status, message });
    return {
      status,
      body: { error: message },
    };
  }
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: 'POST, OPTIONS',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { error: 'Request body must be valid JSON.' });
  }

  const result = await defineWordRequest(body);
  return jsonResponse(result.status, result.body);
}
