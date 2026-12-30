/**
 * Native Grammar & Prosody Chunking endpoint (/api/chunk).
 * Works both as a standalone Vercel Serverless Function (Web-Standard POST/OPTIONS)
 * and as a shared handler mounted by the local Express server (server.ts).
 */
import { GoogleGenAI } from '@google/genai';

export interface ChunkApiResult {
  status: number;
  body: Record<string, unknown>;
}

const MAX_CHUNK_INPUT_CHARS = 12000;
const VALID_ROLES = new Set(['subject', 'verb', 'object', 'modifier', 'connector', 'clause']);
const VALID_PAUSES = new Set(['none', 'short', 'full']);

function extractGeminiError(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; code?: number; message?: string };
  const status =
    typeof anyErr?.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
      ? anyErr.status
      : typeof anyErr?.code === 'number' && anyErr.code >= 400 && anyErr.code < 600
        ? anyErr.code
        : 500;
  const rawMessage = anyErr?.message || 'Unable to complete prosody analysis right now.';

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

export async function analyzeChunkRequest(inputBody: unknown): Promise<ChunkApiResult> {
  try {
    const payload = inputBody && typeof inputBody === 'object' ? (inputBody as Record<string, unknown>) : {};
    const rawText = typeof payload.text === 'string' ? payload.text.trim() : '';
    const mode = payload.mode === 'simple' ? 'simple' : 'native';

    if (!rawText) {
      return {
        status: 400,
        body: { error: 'Please provide text to analyze.' },
      };
    }

    if (rawText.length > MAX_CHUNK_INPUT_CHARS) {
      return {
        status: 400,
        body: {
          error: `Please analyze one chapter or section at a time (up to ${MAX_CHUNK_INPUT_CHARS.toLocaleString()} characters).`,
        },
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

    const systemInstruction =
      mode === 'simple'
        ? `You are a reading fluency specialist. Segment the exact input text into easy, natural thought groups of 3 to 7 words each so a reader stops reading word-by-word.
Rules:
1. Preserve EVERY word, punctuation mark, and paragraph boundary in the exact original order without omitting, paraphrasing, or adding words. Never split contractions (e.g., shouldn't, don't, can't, won't, it's), possessives, or hyphenated words (e.g., well-known, long-term) across chunks.
2. Assign paragraphIndex starting at 0, incrementing for each blank-line paragraph break.
3. For pause: use "short" for natural mid-sentence breath breaks (commas, clauses, prepositional shifts), "full" at the end of a sentence (. ? !), and "none" only when two chunks flow directly together.
4. Keep stressWords empty or to 1 key word, and linking empty.
5. Return strictly valid JSON matching the schema.`
        : `You are an expert English prosody coach and linguist specializing in fluent native phrasing, thought groups, connected speech, and intonation.
Analyze the exact input text and segment it into natural "thought groups" (meaningful syntactic phrases read in one eye span and breath).
Rules:
1. Preserve EVERY word, punctuation mark, and paragraph order EXACTLY as written — do NOT omit, rewrite, or invent words. Never split contractions (e.g., shouldn't, don't, can't, won't, it's), possessives, or hyphenated compound words (e.g., well-known, long-term) across thought groups, and preserve apostrophes intact. If you concatenate all "text" fields inside each paragraph with single spaces, it must faithfully reconstruct the original passage.
2. Keep thought groups naturally balanced (typically 2 to 8 words): noun phrases, verb phrases, prepositional phrases, short clauses, discourse markers.
3. Assign "paragraphIndex" starting at 0, matching each paragraph separated by blank lines.
4. Assign grammatical "role": one of "subject", "verb", "object", "modifier", "connector", "clause".
5. Assign "pause":
   - "short" (renders as / ) for brief natural phrasing pauses (commas, clause edges, before long modifiers)
   - "full" (renders as // ) for full sentence stops (. ? ! : ;)
   - "none" when tightly linked to the next group without breath
6. Populate "stressWords" with 1 to 2 content words (nouns, main verbs, adjectives, adverbs, contrastive words) inside the group that carry natural spoken sentence stress. Match the word spelling as it appears in the text.
7. Populate "linking" with 0 to 2 genuine connected-speech hints inside that group (consonant-to-vowel linking, weak forms, reductions like "want to -> wanna", "going to -> gonna", "read it -> rea-dit", "of the -> əv ðə"). Leave empty if none naturally apply.
8. Add a concise, friendly "note" (max 10 words) only when helpful (e.g., "Rising pitch before list", "Contrastive stress on never"). Otherwise use "".`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: `Analyze this passage into natural thought groups:\n\n${rawText}`,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: {
              type: 'string',
              description: 'One brief sentence describing the rhythm or reading tip for this passage.',
            },
            groups: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  paragraphIndex: { type: 'integer' },
                  role: {
                    type: 'string',
                    enum: ['subject', 'verb', 'object', 'modifier', 'connector', 'clause'],
                  },
                  pause: {
                    type: 'string',
                    enum: ['none', 'short', 'full'],
                  },
                  stressWords: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  linking: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        from: { type: 'string' },
                        to: { type: 'string' },
                        hint: { type: 'string' },
                      },
                      required: ['from', 'to', 'hint'],
                    },
                  },
                  note: { type: 'string' },
                },
                required: ['text', 'paragraphIndex', 'role', 'pause', 'stressWords', 'linking', 'note'],
              },
            },
          },
          required: ['summary', 'groups'],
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

    let parsed: {
      summary?: string;
      groups?: Array<{
        text: string;
        paragraphIndex: number;
        role: string;
        pause: string;
        stressWords?: string[];
        linking?: Array<{ from: string; to: string; hint: string }>;
        note?: string;
      }>;
    };
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      console.error('[api/chunk] Gemini returned invalid JSON', rawJson.slice(0, 180));
      return {
        status: 502,
        body: { error: 'Prosody service returned malformed JSON. Please retry.' },
      };
    }

    const groups = (parsed.groups ?? [])
      .filter((g) => typeof g?.text === 'string' && g.text.trim().length > 0)
      .map((g, index) => ({
        id: `g-${Date.now()}-${index}`,
        text: g.text.trim(),
        paragraphIndex:
          typeof g.paragraphIndex === 'number' && g.paragraphIndex >= 0 ? g.paragraphIndex : 0,
        role: VALID_ROLES.has(g.role) ? g.role : 'clause',
        pause: VALID_PAUSES.has(g.pause) ? g.pause : 'none',
        stressWords: Array.isArray(g.stressWords)
          ? g.stressWords.filter((w) => typeof w === 'string').slice(0, 4)
          : [],
        linking: Array.isArray(g.linking)
          ? g.linking
              .filter(
                (l) =>
                  l && typeof l.from === 'string' && typeof l.to === 'string' && typeof l.hint === 'string'
              )
              .slice(0, 3)
          : [],
        note: typeof g.note === 'string' ? g.note.trim().slice(0, 120) : '',
      }));

    return {
      status: 200,
      body: {
        summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
        groups,
        source: 'gemini',
        model: 'gemini-helium',
      },
    };
  } catch (err) {
    const { status, message } = extractGeminiError(err);
    console.error('[api/chunk] Failed:', { status, message });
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

  const result = await analyzeChunkRequest(body);
  return jsonResponse(result.status, result.body);
}
