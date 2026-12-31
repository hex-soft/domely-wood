import { z } from "zod";
import { db, fail, sameOrigin } from "@/lib/server";
const form = z.object({
  name: z.string().trim().min(1).max(100),
  contact: z
    .string()
    .trim()
    .max(190)
    .refine(
      (v) =>
        z.string().email().safeParse(v).success ||
        (/^[\d+() -]{7,32}$/.test(v) && v.replace(/\D/g, "").length >= 7),
    ),
  message: z.string().trim().max(2000),
  productId: z.string().max(50),
});
export async function POST(req: Request) {
  if (!sameOrigin(req) || Number(req.headers.get("content-length")) > 20000)
    return fail("Некоректний запит", 400);
  const result = form.safeParse(await req.json().catch(() => null));
  if (!result.success)
    return fail(
      "Введіть ім’я та дійсний номер телефону або електронну адресу.",
    );
  const { name, contact, message, productId } = result.data;
  const d = db();
  const p = productId
    ? await d
        .prepare("SELECT name,sku FROM products WHERE id=?")
        .bind(productId)
        .first<{ name: string; sku: string }>()
    : null;
  if (productId && !p) return fail("Цей товар уже недоступний.");
  const now = Date.now();
  const insert = await d
    .prepare(
      "INSERT INTO leads(id,created,name,contact,message,product) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM leads WHERE contact=? AND created>?)",
    )
    .bind(
      crypto.randomUUID(),
      now,
      name,
      contact,
      message,
      p ? p.name + " · " + p.sku : "",
      contact,
      now - 15000,
    )
    .run();
  if (!insert.meta.changes)
    return fail(
      "Заявку вже отримано. Зачекайте 15 секунд перед наступною.",
      429,
    );
  return Response.json({ ok: true });
}
