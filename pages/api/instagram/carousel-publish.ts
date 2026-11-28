/**
 * Publish a multi-slide image carousel to Instagram.
 *
 * Body: { keys: string[], caption: string, igAccountId?: string }
 *   keys — R2 object keys returned by /api/carousel/upload-slide (2–10 items)
 *   caption — post caption (max 2 200 chars)
 *   igAccountId — optional; defaults to user's primary connected account
 */
import type { NextApiRequest, NextApiResponse } from "next";
import { requireAuth } from "@/lib/supabase-server";
import { requireInstagramPro } from "@/lib/membership-server";
import { checkApiRateLimit } from "@/lib/api-rate-limit";
import {
  getDefaultInstagramAccount,
  createAdminClient,
} from "@/lib/instagram";
import { getInstagramStorageDownloadUrl } from "@/lib/instagram-storage";

export const config = { maxDuration: 300 };

const GRAPH_VERSION = process.env.INSTAGRAM_GRAPH_VERSION || "v24.0";
function graphBase() { return `https://graph.instagram.com/${GRAPH_VERSION}`; }

async function waitForContainer(accessToken: string, containerId: string): Promise<void> {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const params = new URLSearchParams({ access_token: accessToken, fields: "status_code,status" });
    const r = await fetch(`${graphBase()}/${containerId}?${params}`, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) { await new Promise(res => setTimeout(res, 3000)); continue; }
    const d = await r.json();
    if (d.status_code === "FINISHED") return;
    if (d.status_code === "ERROR" || d.status_code === "EXPIRED") {
      throw new Error(`Container ${containerId} ${d.status_code}: ${d.status || ""}`);
    }
    await new Promise(res => setTimeout(res, 3000));
  }
  throw new Error(`Container ${containerId} timed out`);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const user = await requireAuth(req, res);
  if (!user) return;
  if (!await requireInstagramPro(user.id, res)) return;
  if (!await checkApiRateLimit(user.id, "publish", res)) return;
  res.setHeader("Cache-Control", "no-store");

  const { keys, caption, igAccountId } = req.body || {};

  if (!Array.isArray(keys) || keys.length < 2 || keys.length > 10) {
    return res.status(400).json({ error: "Provide 2–10 slide keys" });
  }
  for (const k of keys) {
    if (typeof k !== "string" || !k.startsWith(`social/carousel/${user.id}/`)) {
      return res.status(400).json({ error: "Invalid slide key" });
    }
  }
  if (typeof caption !== "string" || caption.length > 2200) {
    return res.status(400).json({ error: "Caption must be at most 2 200 characters" });
  }

  // Resolve Instagram account
  const admin = createAdminClient();
  let account: { accessToken: string; igUserId: string } | null = null;
  if (igAccountId) {
    const { data } = await admin
      .from("social_accounts")
      .select("access_token, ig_user_id")
      .eq("user_id", user.id)
      .eq("id", igAccountId)
      .single();
    if (data) account = { accessToken: data.access_token, igUserId: data.ig_user_id };
  }
  if (!account) account = await getDefaultInstagramAccount(user.id);
  if (!account) return res.status(409).json({ error: "No connected Instagram account" });

  const { accessToken, igUserId } = account;

  // Build child container IDs
  const childIds: string[] = [];
  for (const key of keys) {
    const imageUrl = await getInstagramStorageDownloadUrl(key);
    const params = new URLSearchParams({
      access_token: accessToken,
      image_url: imageUrl,
      is_carousel_item: "true",
    });
    const r = await fetch(`${graphBase()}/${igUserId}/media`, {
      method: "POST",
      body: params,
      signal: AbortSignal.timeout(15_000),
    });
    const d = await r.json();
    if (!r.ok || !d.id) {
      return res.status(502).json({ error: d?.error?.message || "Child container creation failed" });
    }
    childIds.push(String(d.id));
  }

  // Create carousel container
  const carouselParams = new URLSearchParams({
    access_token: accessToken,
    media_type: "CAROUSEL",
    caption,
    children: childIds.join(","),
  });
  const cr = await fetch(`${graphBase()}/${igUserId}/media`, {
    method: "POST",
    body: carouselParams,
    signal: AbortSignal.timeout(15_000),
  });
  const cd = await cr.json();
  if (!cr.ok || !cd.id) {
    return res.status(502).json({ error: cd?.error?.message || "Carousel container creation failed" });
  }

  await waitForContainer(accessToken, String(cd.id));

  // Publish
  const pr = await fetch(`${graphBase()}/${igUserId}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({ access_token: accessToken, creation_id: cd.id }),
    signal: AbortSignal.timeout(15_000),
  });
  const pd = await pr.json();
  if (!pr.ok || !pd.id) {
    return res.status(502).json({ error: pd?.error?.message || "Carousel publish failed" });
  }

  return res.status(200).json({ mediaId: pd.id as string, creationId: cd.id as string });
}
