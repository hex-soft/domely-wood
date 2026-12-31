import { env } from "cloudflare:workers";
import { fail, isAdmin, sameOrigin } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function POST(req: Request) {
  if (!sameOrigin(req) || !(await isAdmin())) return fail("Немає доступу", 403);
  if (!env.BUCKET) return fail("Сховище фото недоступне", 503);
  const size = Number(req.headers.get("content-length") || 0);
  if (size > 5_242_880) return fail("Файл завеликий", 413);
  const file = await req.arrayBuffer();
  const header = new TextDecoder().decode(file.slice(0, 16));
  if (
    file.byteLength > 5_242_880 ||
    !header.startsWith("RIFF") ||
    !header.slice(8).startsWith("WEBPVP8")
  )
    return fail("Некоректний формат зображення.");
  const id = crypto.randomUUID();
  await env.BUCKET.put(id, file, {
    httpMetadata: { contentType: "image/webp" },
  });
  return Response.json({ src: "/api/photo?id=" + id });
}
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !/^[a-f0-9-]{36}$/.test(id)) return fail("Невідоме фото", 404);
  const object = await env.BUCKET?.get(id);
  if (!object) return fail("Зображення не знайдено", 404);
  return new Response(object.body as unknown as ReadableStream, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
