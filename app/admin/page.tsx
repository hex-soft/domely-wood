import { getCatalog, getLeads, isAdmin } from "@/lib/server";
import { requireChatGPTUser } from "../chatgpt-auth";
import Admin from "./admin";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Адмінпанель · domely-wood",
  robots: { index: false },
};
export default async function AdminPage() {
  if (!(await isAdmin())) {
    await requireChatGPTUser("/admin");
    return (
      <main className="wrap empty">
        <h1>Доступ обмежено</h1>
        <p>Адмінпанель доступна лише власнику сайту.</p>
        <a className="btn" href="/">
          На головну
        </a>
      </main>
    );
  }
  return <Admin initial={await getCatalog()} requests={await getLeads()} />;
}
