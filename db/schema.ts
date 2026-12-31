import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  version: integer("version").notNull().default(1),
});
export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description").notNull(),
  image: text("image").notNull(),
  version: integer("version").notNull().default(1),
});
export const products = sqliteTable("products", {
  id: text("id").primaryKey(),
  categoryId: text("categoryId")
    .notNull()
    .references(() => categories.id),
  sku: text("sku").notNull(),
  skuKey: text("skuKey").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  material: text("material").notNull(),
  size: text("size").notNull(),
  price: integer("price"),
  stock: text("stock").notNull(),
  photos: text("photos").notNull(),
  version: integer("version").notNull().default(1),
});
export const leads = sqliteTable("leads", {
  id: text("id").primaryKey(),
  created: integer("created").notNull(),
  name: text("name").notNull(),
  contact: text("contact").notNull(),
  message: text("message").notNull(),
  product: text("product").notNull(),
  done: integer("done").notNull().default(0),
});
