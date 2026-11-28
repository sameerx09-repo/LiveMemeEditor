/**
 * Upload a single carousel slide (JPEG) to R2.
 * Returns { key } — the R2 object key, used by the carousel-publish endpoint.
 */
import type { NextApiRequest, NextApiResponse } from "next";
import crypto from "crypto";
import { requireAuth } from "@/lib/supabase-server";
import { checkApiRateLimit } from "@/lib/api-rate-limit";
import { getR2Client, R2_BUCKET } from "@/lib/r2";
import { PutObjectCommand } from "@aws-sdk/client-s3";

export const config = { api: { bodyParser: false, responseLimit: false } };

const MAX_SLIDE_BYTES = 4 * 1024 * 1024; // 4 MB — well under Vercel's 4.5 MB limit

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const user = await requireAuth(req, res);
  if (!user) return;
  if (!await checkApiRateLimit(user.id, "upload", res)) return;
  res.setHeader("Cache-Control", "no-store");

  const r2 = getR2Client();
  if (!r2) return res.status(503).json({ error: "R2 not configured" });

  const contentType = (req.headers["content-type"] || "").split(";")[0].trim();
  if (contentType !== "image/jpeg" && contentType !== "image/png") {
    return res.status(415).json({ error: "Only JPEG or PNG slides are accepted" });
  }

  const body = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;
    req.on("data", (c: Buffer) => {
      received += c.length;
      if (received > MAX_SLIDE_BYTES) { req.destroy(); reject(new Error("Slide exceeds 4 MB")); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

  // Minimal header validation
  const isJpeg = body[0] === 0xff && body[1] === 0xd8;
  const isPng = body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47;
  if (!isJpeg && !isPng) return res.status(415).json({ error: "Invalid image file" });

  const ext = isJpeg ? "jpg" : "png";
  const key = `social/carousel/${user.id}/${crypto.randomBytes(16).toString("hex")}.${ext}`;

  await r2.send(new PutObjectCommand({
    Bucket: R2_BUCKET,
    Key: key,
    Body: body,
    ContentType: contentType,
  }));

  return res.status(200).json({ key });
}
