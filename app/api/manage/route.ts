import { z } from "zod";
import { env } from "cloudflare:workers";
import {
  db,
  fail,
  getCatalog,
  getLeads,
  isAdmin,
  sameOrigin,
} from "@/lib/server";
import { availability, normalize } from "@/lib/catalog";

export const dynamic = "force-dynamic";
const str = (n: number, min = 0) => z.string().trim().min(min).max(n);
const image = z
  .string()
  .regex(/^\/(?:board\.webp|category\.webp|api\/photo\?id=[a-f0-9-]{36})$/);
const item = {
  id: str(50),
  version: z.number().int().nonnegative(),
  name: str(150, 1),
  description: str(5000),
};
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("category"),
    ...item,
    image: image.or(z.literal("")),
  }),
  z.object({
    action: z.literal("product"),
    ...item,
    categoryId: str(50, 1),
    sku: str(80, 1).refine((v) => !!normalize(v)),
    material: str(150),
    size: str(150),
    price: z.number().int().nonnegative().max(99999999999).nullable(),
    stock: str(40).refine((v) => availability.includes(v)),
    photos: z.array(image).max(6),
  }),
  z.object({
    action: z.literal("remove"),
    type: z.enum(["category", "product", "lead"]),
    id: str(50, 1),
    version: z.number().int().nonnegative(),
  }),
  z.object({ action: z.literal("lead"), id: str(50, 1), done: z.boolean() }),
  z.object({
    action: z.literal("settings"),
    version: z.number().int(),
    phone: z
      .string()
      .trim()
      .regex(/^[+\d ()-]{7,32}$/)
      .or(z.literal("")),
    email: z.string().trim().max(190).email().or(z.literal("")),
  }),
]);
async function snapshot() {
  return Response.json(
    { catalog: await getCatalog(), leads: await getLeads() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function GET() {
  if (!(await isAdmin())) return fail("Немає доступу", 403);
  return snapshot();
}
export async function POST(req: Request) {
  if (!sameOrigin(req) || !(await isAdmin())) return fail("Немає доступу", 403);
  if (Number(req.headers.get("content-length")) > 100000)
    return fail("Завеликий запит", 413);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return fail("Перевірте обов’язкові поля, формат і довжину даних.");
  const v = parsed.data;
  const d = db();
  try {
    let stmt: D1PreparedStatement;
    if (v.action === "category" || v.action === "product") {
      const photos = v.action === "category" ? [v.image] : v.photos;
      for (const src of photos) {
        if (
          src.startsWith("/api/photo?id=") &&
          !(await env.BUCKET?.head(src.slice(14)))
        )
          return fail("Фото не знайдено. Завантажте його ще раз.");
      }
      if (v.action === "category") {
        const values = [v.name, v.description, v.image];
        stmt = v.id
          ? d
              .prepare(
                "UPDATE categories SET name=?,description=?,image=?,version=version+1 WHERE id=? AND version=?",
              )
              .bind(...values, v.id, v.version)
          : d
              .prepare(
                "INSERT INTO categories(name,description,image,id) VALUES (?,?,?,?)",
              )
              .bind(...values, crypto.randomUUID());
      } else {
        if (
          !(await d
            .prepare("SELECT id FROM categories WHERE id=?")
            .bind(v.categoryId)
            .first())
        )
          return fail("Оберіть наявну категорію.");
        const values = [
          v.categoryId,
          v.sku,
          normalize(v.sku),
          v.name,
          v.description,
          v.material,
          v.size,
          v.price,
          v.stock,
          JSON.stringify(v.photos),
        ];
        stmt = v.id
          ? d
              .prepare(
                "UPDATE products SET categoryId=?,sku=?,skuKey=?,name=?,description=?,material=?,size=?,price=?,stock=?,photos=?,version=version+1 WHERE id=? AND version=?",
              )
              .bind(...values, v.id, v.version)
          : d
              .prepare(
                "INSERT INTO products(categoryId,sku,skuKey,name,description,material,size,price,stock,photos,id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
              )
              .bind(...values, crypto.randomUUID());
      }
    } else if (v.action === "remove") {
      if (
        v.type === "category" &&
        (await d
          .prepare("SELECT id FROM products WHERE categoryId=?")
          .bind(v.id)
          .first())
      )
        return fail(
          "Спочатку перенесіть товари в іншу категорію або видаліть їх.",
          409,
        );
      stmt =
        v.type === "lead"
          ? d.prepare("DELETE FROM leads WHERE id=?").bind(v.id)
          : d
              .prepare(
                v.type === "product"
                  ? "DELETE FROM products WHERE id=? AND version=?"
                  : "DELETE FROM categories WHERE id=? AND version=?",
              )
              .bind(v.id, v.version);
    } else if (v.action === "lead") {
      stmt = d
        .prepare("UPDATE leads SET done=? WHERE id=?")
        .bind(v.done ? 1 : 0, v.id);
    } else {
      stmt = d
        .prepare(
          "UPDATE settings SET phone=?,email=?,version=version+1 WHERE id=1 AND version=?",
        )
        .bind(v.phone, v.email, v.version);
    }
    const written = await stmt.run();
    if (!written.meta.changes)
      return fail("Запис уже змінили або видалили. Оновіть сторінку.", 409);
    return await snapshot();
  } catch (error) {
    const message = String(error);
    if (message.includes("UNIQUE"))
      return fail(
        v.action === "product"
          ? "Такий артикул уже є. Вкажіть інший."
          : "Категорія з такою назвою вже існує.",
        409,
      );
    if (message.includes("FOREIGN KEY"))
      return fail("Перевірте категорію і прив’язані до неї товари.", 409);
    console.error(error);
    return fail(
      "Не вдалося зберегти дані. Оновіть сторінку й повторіть спробу.",
      500,
    );
  }
}
