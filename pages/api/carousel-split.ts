import type { NextApiRequest, NextApiResponse } from "next";
import { requireAuth } from "@/lib/supabase-server";
import { checkApiRateLimit } from "@/lib/api-rate-limit";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const user = await requireAuth(req, res);
  if (!user) return;
  if (!await checkApiRateLimit(user.id, "process", res)) return;
  res.setHeader("Cache-Control", "no-store");

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "AI text splitting is not configured on this deployment" });

  const { text, slideCount } = req.body || {};
  if (!text || typeof text !== "string" || text.trim().length < 10) {
    return res.status(400).json({ error: "Provide at least 10 characters of text to split" });
  }
  const count = Math.max(2, Math.min(10, Number(slideCount) || 5));

  const systemPrompt = `You are a social-media carousel copywriter.
Split the given text into exactly ${count} punchy, self-contained slide captions for an Instagram carousel.
Rules:
- Each slide should be 1–3 short sentences or a headline + sub-line (keep each under 120 characters if possible).
- Preserve the original meaning and order of ideas.
- Use plain language; avoid hashtags or emojis.
- Return a valid JSON object with a single key "slides" whose value is an array of exactly ${count} strings.
Example: {"slides":["Line one","Line two",...]}`;

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.APP_URL || "https://www.instantmemeeditandpost.online",
        "X-Title": "ClipMemeEditor Carousel Split",
      },
      body: JSON.stringify({
        model: "nvidia/nemotron-3-ultra-550b-a55b:free",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: text.slice(0, 8000) },
        ],
        temperature: 0.4,
        max_tokens: 1024,
      }),
      signal: AbortSignal.timeout(55000),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      const msg = err?.error?.message || err?.message || `OpenRouter ${response.status}`;
      return res.status(502).json({ error: msg });
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content ?? "";
    if (!content) return res.status(502).json({ error: "Empty response from AI" });

    // Extract JSON from the response — handle markdown code fences and thinking tokens
    const jsonMatch = content.match(/\{[\s\S]*"slides"[\s\S]*\}/);
    if (!jsonMatch) return res.status(502).json({ error: "AI did not return slide JSON" });

    let parsed: { slides?: unknown };
    try { parsed = JSON.parse(jsonMatch[0]); }
    catch { return res.status(502).json({ error: "AI returned invalid JSON" }); }

    if (!Array.isArray(parsed.slides) || parsed.slides.length === 0) {
      return res.status(502).json({ error: "AI did not return slide array" });
    }

    const slides = parsed.slides.slice(0, 10).map((s) => String(s).trim()).filter(Boolean);
    return res.status(200).json({ slides });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      return res.status(504).json({ error: "AI service timed out" });
    }
    return res.status(500).json({ error: "AI split failed" });
  }
}
