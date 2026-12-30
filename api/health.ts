/**
 * Health check endpoint (/api/health) for Vercel deployment verification.
 */
export async function GET(): Promise<Response> {
  return new Response(
    JSON.stringify({
      ok: true,
      hasGemini: Boolean(process.env.GEMINI_API_KEY),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    }
  );
}
