import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { Database } from "../../../src/integrations/supabase/types.ts";
import { corsHeaders, json } from "../_shared/plans.ts";
import { hashClientAddress, getClientAddress } from "../_shared/rateLimit.ts";

const DEMO_EMAIL = "demo@vtcmanager.demo";
const RESET_MINUTES = 30;

async function checked<TData>(
  operation: string,
  query: PromiseLike<{ data: TData; error: { message: string } | null }>,
): Promise<{ data: TData; error: { message: string } | null }> {
  const result = await query;
  if (result.error) throw new Error(`${operation}: ${result.error.message}`);
  return result;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const daysAhead = (n: number) => daysAgo(-n);

async function seed(admin: SupabaseClient<Database>, uid: string) {
  for (const t of ["documents", "invoices", "recurring_expenses", "maintenance", "expenses", "incomes", "shifts"] as const) {
    await checked(`clear ${t}`, admin.from(t).delete().eq("user_id", uid));
  }
  await checked("detach demo drivers", admin.from("drivers").update({ assigned_vehicle_id: null }).eq("user_id", uid));
  await checked("detach demo vehicles", admin.from("vehicles").update({ assigned_driver_id: null }).eq("user_id", uid));
  await checked("delete demo drivers", admin.from("drivers").delete().eq("user_id", uid));
  await checked("delete demo vehicles", admin.from("vehicles").delete().eq("user_id", uid));

  const { data: vehicles } = await checked("insert demo vehicles", admin.from("vehicles").insert([
    { user_id: uid, model: "Toyota Corolla 2019", plate_number: "1234 AB 01", mileage: 84250, next_oil_change: 85000, insurance_expiry: iso(daysAhead(12)), technical_inspection_expiry: iso(daysAhead(95)), purchase_price: 7500000, monthly_insurance_cost: 45000 },
    { user_id: uid, model: "Hyundai Accent 2020", plate_number: "5678 CD 01", mileage: 61300, next_oil_change: 65000, insurance_expiry: iso(daysAhead(140)), technical_inspection_expiry: iso(daysAhead(20)), purchase_price: 6800000, monthly_insurance_cost: 40000 },
    { user_id: uid, model: "Suzuki Dzire 2022", plate_number: "9012 EF 01", mileage: 32800, next_oil_change: 35000, insurance_expiry: iso(daysAhead(210)), technical_inspection_expiry: iso(daysAhead(300)), monthly_lease_cost: 180000, monthly_insurance_cost: 35000 },
  ]).select());
  if (!vehicles || vehicles.length !== 3) throw new Error("Demo vehicle seed returned an unexpected row count");
  const v = vehicles;
  const { data: drivers } = await checked("insert demo drivers", admin.from("drivers").insert([
    { user_id: uid, first_name: "Koffi", last_name: "Démo", phone: "+225 00 00 00 01", license_number: "DEMO-001", license_expiry: iso(daysAhead(400)), assigned_vehicle_id: v[0].id },
    { user_id: uid, first_name: "Awa", last_name: "Exemple", phone: "+225 00 00 00 02", license_number: "DEMO-002", license_expiry: iso(daysAhead(25)), assigned_vehicle_id: v[1].id },
    { user_id: uid, first_name: "Moussa", last_name: "Fictif", phone: "+225 00 00 00 03", license_number: "DEMO-003", license_expiry: iso(daysAhead(700)), assigned_vehicle_id: v[2].id },
  ]).select());
  if (!drivers || drivers.length !== 3) throw new Error("Demo driver seed returned an unexpected row count");
  const d = drivers;
  for (let i = 0; i < 3; i++) await checked("assign demo driver", admin.from("vehicles").update({ assigned_driver_id: d[i].id }).eq("id", v[i].id));

  const incomes: Array<{ user_id: string; vehicle_id: string; date: string; amount: number; payment_method: string; notes: string }> = [];
  const expenses: Array<{ user_id: string; vehicle_id: string; date: string; category: string; amount: number; description: string }> = [];
  const methods = ["cash", "mobile_money", "cash", "card"];
  for (let day = 0; day < 60; day++) {
    v.forEach((veh, i) => {
      if ((day + i) % 7 === 6) return; // jour de repos
      const base = [42000, 38000, 35000][i];
      const amount = Math.round((base + ((day * 7919 + i * 104729) % 15000) - 5000) / 500) * 500;
      incomes.push({ user_id: uid, vehicle_id: veh.id, date: iso(daysAgo(day)), amount, payment_method: methods[(day + i) % 4], notes: "Courses du jour" });
      expenses.push({ user_id: uid, vehicle_id: veh.id, date: iso(daysAgo(day)), category: "fuel", amount: Math.round(amount * 0.28 / 500) * 500, description: "Carburant" });
      if (day % 10 === i) expenses.push({ user_id: uid, vehicle_id: veh.id, date: iso(daysAgo(day)), category: "tolls", amount: 2000, description: "Péage autoroute du Nord" });
      if (day % 7 === i) expenses.push({ user_id: uid, vehicle_id: veh.id, date: iso(daysAgo(day)), category: "yango", amount: Math.round(amount * 0.8), description: "Commission plateforme hebdo" });
    });
  }
  await checked("insert demo incomes", admin.from("incomes").insert(incomes));
  await checked("insert demo expenses", admin.from("expenses").insert(expenses));

  await checked("insert demo shifts", admin.from("shifts").insert([
    { user_id: uid, driver_id: d[0].id, vehicle_id: v[0].id, start_time: daysAgo(1).toISOString(), end_time: daysAgo(1).toISOString(), start_mileage: 84020, end_mileage: 84250, total_revenue: 45500, fuel_cost: 13000, status: "completed" },
    { user_id: uid, driver_id: d[1].id, vehicle_id: v[1].id, start_time: new Date().toISOString(), start_mileage: 61300, total_revenue: 0, fuel_cost: 0, status: "active" },
  ]));
  await checked("insert demo maintenance", admin.from("maintenance").insert([
    { user_id: uid, vehicle_id: v[0].id, type: "Vidange", cost: 25000, date: iso(daysAgo(40)), status: "completed", last_oil_change_km: 80000, oil_change_interval: 5000, next_oil_change_km: 85000 },
    { user_id: uid, vehicle_id: v[1].id, type: "Plaquettes de frein", cost: 35000, date: iso(daysAgo(15)), status: "completed" },
    { user_id: uid, vehicle_id: v[2].id, type: "Pneus avant", cost: 70000, date: iso(daysAhead(5)), status: "pending" },
  ]));
  await checked("insert demo recurring expenses", admin.from("recurring_expenses").insert([
    { user_id: uid, vehicle_id: v[2].id, category: "other", amount: 180000, description: "Leasing Suzuki Dzire", frequency: "monthly", start_date: iso(daysAgo(55)), next_due_date: iso(daysAhead(5)), skip_before: iso(daysAhead(1)) },
    { user_id: uid, vehicle_id: v[0].id, category: "insurance", amount: 45000, description: "Assurance mensuelle", frequency: "monthly", start_date: iso(daysAgo(57)), next_due_date: iso(daysAhead(3)), skip_before: iso(daysAhead(1)) },
  ]));
  const items = [{ description: "Transport de personnel - mois précédent", quantity: 22, unit_price: 25000, total: 550000 }];
  await checked("insert demo invoices", admin.from("invoices").insert([
    { user_id: uid, invoice_number: "FAC-DEMO-001", client_name: "Société Exemple SARL", client_address: "Abidjan (adresse fictive)", client_email: "contact@exemple.demo", client_rccm: "CI-ABJ-DEMO-B-0001", client_ncc: "DEMO0001", issue_date: iso(daysAgo(20)), due_date: iso(daysAgo(5)), items, subtotal: 550000, tax_rate: 18, tax_amount: 99000, total: 649000, status: "paid" },
    { user_id: uid, invoice_number: "FAC-DEMO-002", client_name: "Entreprise Fictive SA", client_address: "Abidjan (adresse fictive)", client_rccm: "CI-ABJ-DEMO-B-0002", client_ncc: "DEMO0002", issue_date: iso(daysAgo(3)), due_date: iso(daysAhead(27)), items: [{ description: "Navettes aéroport", quantity: 8, unit_price: 20000, total: 160000 }], subtotal: 160000, tax_rate: 18, tax_amount: 28800, total: 188800, status: "sent" },
  ]));
  await checked("upsert demo subscription", admin.from("subscriptions").upsert({ user_id: uid, plan: "flotte", status: "active", current_period_end: daysAhead(3650).toISOString() }, { onConflict: "user_id" }));
  await checked("record demo reset", admin.from("app_runtime_config").upsert({ key: "demo_last_reset", value: new Date().toISOString() }, { onConflict: "key" }));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceRoleKey) return json({ error: "Démo indisponible" }, 503);

    const admin = createClient<Database>(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const clientAddress = getClientAddress(req.headers);
    const addressHash = await hashClientAddress(clientAddress, serviceRoleKey);
    const { data: allowed, error: rateLimitError } = await admin.rpc("consume_demo_login_rate_limit", {
      p_key_hash: addressHash,
      p_limit: 30,
      p_window_seconds: 600,
    });
    if (rateLimitError) {
      console.error("Demo login rate limit unavailable:", rateLimitError.message);
      return json({ error: "Démo temporairement indisponible" }, 503);
    }
    if (allowed !== true) return json({ error: "Trop de demandes. Réessayez dans quelques minutes." }, 429);

    // The demo account has one shared password. Serialize resets and sign-ins
    // so concurrent visitors cannot invalidate each other's credentials.
    const lockToken = crypto.randomUUID();
    const { data: lockAcquired, error: lockError } = await admin.rpc("acquire_demo_login_lock", {
      p_lock_token: lockToken,
      p_lease_seconds: 180,
    });
    if (lockError) {
      console.error("Demo login lock unavailable:", lockError.message);
      return json({ error: "Démo temporairement indisponible" }, 503);
    }
    if (lockAcquired !== true) {
      return json({ error: "Une connexion démo est en cours. Réessayez dans quelques secondes." }, 429);
    }

    try {
      const password = crypto.randomUUID() + "Aa1!";

      let user;
      for (let page = 1; page <= 20; page++) {
        const { data: list, error: listError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (listError) throw listError;
        const found = list.users.find((u: { email?: string }) => u.email === DEMO_EMAIL);
        if (found) {
          user = found;
          break;
        }
        if (list.users.length < 1000) break;
      }
      if (!user) {
        const { data, error } = await admin.auth.admin.createUser({
          email: DEMO_EMAIL, password, email_confirm: true,
          user_metadata: { first_name: "Compte", last_name: "Démo" },
        });
        if (error) throw error;
        user = data.user;
      } else {
        const { error } = await admin.auth.admin.updateUserById(user.id, { password });
        if (error) throw error;
      }
      // Never grant admin to the demo account: admin can read every user's data.
      const { error: roleError } = await admin.from("user_roles").delete().eq("user_id", user.id).eq("role", "admin");
      if (roleError) throw roleError;

      const { data: last, error: lastError } = await admin.from("app_runtime_config").select("value").eq("key", "demo_last_reset").maybeSingle();
      if (lastError) throw lastError;
      if (!last || Date.now() - new Date(last.value).getTime() > RESET_MINUTES * 60000) {
        await seed(admin, user.id);
      }

      const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
      if (!anonKey) throw new Error("Supabase anon key is not configured");
      const anon = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: s, error } = await anon.auth.signInWithPassword({ email: DEMO_EMAIL, password });
      if (error) throw error;
      if (!s.session) throw new Error("Demo sign-in did not return a session");
      return json({ access_token: s.session.access_token, refresh_token: s.session.refresh_token });
    } finally {
      const { error: unlockError } = await admin.rpc("release_demo_login_lock", {
        p_lock_token: lockToken,
      });
      if (unlockError) console.error("Demo login lock release failed:", unlockError.message);
    }
  } catch (e) {
    console.error(e);
    return json({ error: "Démo indisponible" }, 500);
  }
});
