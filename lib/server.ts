import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import {
  type Category,
  type Product,
  type Settings,
  type Catalog,
  type Lead,
} from "./catalog";

export function db() {
  if (!env.DB) throw Error("DB unavailable");
  return env.DB;
}

export async function isAdmin() {
  if (
    import.meta.env.DEV &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(
      (await headers()).get("host") || "",
    )
  )
    return true;
  const visitor = await getChatGPTUser();
  return (
    !!visitor &&
    !!env.CATALOG_OWNER_EMAIL &&
    visitor.email.toLowerCase() === env.CATALOG_OWNER_EMAIL.trim().toLowerCase()
  );
}
export function sameOrigin(req: Request) {
  // Accept only explicit JS writes, including in a reverse-proxied Sites preview.
  return (
    req.headers.get("x-domely-request") === "1" &&
    !["cross-site", "same-site"].includes(
      req.headers.get("sec-fetch-site") || "",
    )
  );
}
export const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
async function initialize() {
  const d = db();
  // The settings row is a permanent marker, even after deleting all samples.
  if (await d.prepare("SELECT id FROM settings WHERE id=1").first()) return;
  await d.batch([
    d
      .prepare(
        "INSERT INTO categories(id,name,description,image) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM settings WHERE id=1)",
      )
      .bind(
        "boards",
        "Кухонні дошки",
        "Дошки з натурального дерева для нарізання продуктів і подачі страв.",
        "/category.webp",
      ),
    d
      .prepare(
        "INSERT INTO products(id,categoryId,sku,skuKey,name,description,material,size,price,stock,photos) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM settings WHERE id=1)",
      )
      .bind(
        "oak",
        "boards",
        "DW-001",
        "dw001",
        "Дубова дошка з ручкою",
        "Дошка з масиву дуба для нарізання овочів, хліба й подачі закусок. За петлю на ручці її зручно підвісити після миття.",
        "Дуб",
        "38 × 20 × 2 см",
        65000,
        "В наявності",
        '["/board.webp"]',
      ),
    d.prepare("INSERT OR IGNORE INTO settings(id) VALUES (1)"),
  ]);
}
export async function getCatalog(): Promise<Catalog> {
  await initialize();
  const d = db();
  const [c, p, s] = await d.batch([
    d.prepare("SELECT * FROM categories ORDER BY rowid DESC"),
    d.prepare(
      "SELECT id,categoryId,sku,name,description,material,size,price,stock,photos,version FROM products ORDER BY rowid DESC",
    ),
    d.prepare("SELECT phone,email,version FROM settings WHERE id=1"),
  ]);
  return {
    categories: c.results as Category[],
    products: (
      p.results as unknown as (Omit<Product, "photos"> & { photos: string })[]
    ).map((row) => ({ ...row, photos: JSON.parse(row.photos) })),
    settings: s.results[0] as Settings,
    admin: await isAdmin(),
  };
}
export async function getLeads() {
  if (!(await isAdmin())) throw Error("Unauthorized");
  return (
    await db().prepare("SELECT * FROM leads ORDER BY created DESC").all<Lead>()
  ).results;
}
