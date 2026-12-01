/**
 * FlotteManager multi-company demo tenant lifecycle.
 *
 * Safe by default: without --apply/--cleanup this script only checks readiness.
 * Requires a trusted local environment with SUPABASE_SERVICE_ROLE_KEY.
 * Never expose the service-role key to a browser or commit it to the repository.
 *
 * DENO:
 *   deno run --allow-env --allow-net scripts/demo-tenants.ts
 *   deno run --allow-env --allow-net scripts/demo-tenants.ts --apply
 *   deno run --allow-env --allow-net scripts/demo-tenants.ts --cleanup
 */
import { createClient } from "npm:@supabase/supabase-js@2";

const SEED = "flottemanager-multitenant-v1";
const COMPANY_MARKERS = [
  "DEMO:flottemanager-multitenant-v1:CI-A",
  "DEMO:flottemanager-multitenant-v1:CI-B",
] as const;

type Role = "admin" | "manager" | "fleet_manager" | "driver";
type DemoUser = { key: string; email: string; role: Role; first: string; last: string; company?: "A" | "B" };
const USERS: DemoUser[] = [
  { key: "platform_admin", email: "demo-platform-admin@flottemanager.test", role: "admin", first: "Admin", last: "Démo" },
  { key: "manager_a", email: "demo-manager-a@flottemanager.test", role: "manager", first: "Gestionnaire", last: "Société A", company: "A" },
  { key: "fleet_a", email: "demo-fleet-a@flottemanager.test", role: "fleet_manager", first: "Gestionnaire flotte", last: "A", company: "A" },
  { key: "driver_a", email: "demo-driver-a@flottemanager.test", role: "driver", first: "Chauffeur", last: "A", company: "A" },
  { key: "manager_b", email: "demo-manager-b@flottemanager.test", role: "manager", first: "Gestionnaire", last: "Société B", company: "B" },
  { key: "fleet_b", email: "demo-fleet-b@flottemanager.test", role: "fleet_manager", first: "Gestionnaire flotte", last: "B", company: "B" },
  { key: "driver_b", email: "demo-driver-b@flottemanager.test", role: "driver", first: "Chauffeur", last: "B", company: "B" },
];

const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const targetEnv = Deno.env.get("DEMO_TARGET_ENV");
const apply = Deno.args.includes("--apply");
const cleanup = Deno.args.includes("--cleanup");

if (!url || !serviceKey) throw new Error("SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis dans l'environnement local.");
if (apply && cleanup) throw new Error("Choisir --apply ou --cleanup, pas les deux.");
if ((apply || cleanup) && !targetEnv) throw new Error("Définir DEMO_TARGET_ENV=staging ou production avant toute écriture.");
if (targetEnv && !["staging", "production"].includes(targetEnv)) throw new Error("DEMO_TARGET_ENV doit valoir staging ou production.");
if ((apply || cleanup) && targetEnv === "production" && Deno.env.get("DEMO_ALLOW_PRODUCTION") !== "true") {
  throw new Error("Écriture production bloquée. Définir DEMO_ALLOW_PRODUCTION=true après validation explicite des migrations.");
}

const projectRef = new URL(url).hostname.split(".")[0];
const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function checked<T>(label: string, request: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await request;
  if (error) throw new Error(label + ": " + error.message);
  return data;
}

async function readiness() {
  await checked("companies schema", db.from("companies").select("id,registration_number").limit(1));
  await checked("fleets schema", db.from("fleets").select("id,company_id,code").limit(1));
  await checked("company memberships schema", db.from("company_memberships").select("id,company_id,user_id").limit(1));
  await checked("fleet memberships schema", db.from("fleet_memberships").select("id,company_id,fleet_id,user_id").limit(1));
  await checked("tenant vehicles schema", db.from("vehicles").select("id,company_id,fleet_id").limit(1));
  await checked("tenant drivers schema", db.from("drivers").select("id,company_id,fleet_id,auth_user_id").limit(1));
  await checked("tenant shifts schema", db.from("shifts").select("id,company_id,fleet_id").limit(1));
}

async function listAuthUsers() {
  const users: Array<{ id: string; email?: string; app_metadata?: Record<string, unknown> }> = [];
  for (let page = 1; ; page++) {
    const result = await db.auth.admin.listUsers({ page, perPage: 500 });
    if (result.error) throw result.error;
    users.push(...result.data.users);
    if (result.data.users.length < 500) break;
  }
  return users;
}

async function listTaggedUsers() {
  return (await listAuthUsers()).filter((user) => user.app_metadata?.demo_seed === SEED);
}

async function ensureUser(spec: DemoUser) {
  const existing = (await listAuthUsers()).find((u) => u.email?.toLowerCase() === spec.email.toLowerCase());
  const password = crypto.randomUUID() + crypto.randomUUID();
  if (existing && existing.app_metadata?.demo_seed !== SEED) {
    throw new Error("L'adresse " + spec.email + " existe déjà mais n'est pas marquée comme compte de démonstration. Aucun compte existant n'a été modifié.");
  }
  if (existing) {
    const result = await db.auth.admin.updateUserById(existing.id, {
      password,
      app_metadata: { ...(existing.app_metadata ?? {}), demo_seed: SEED, demo_role: spec.role },
      email_confirm: true,
    });
    if (result.error) throw result.error;
    return { id: existing.id, password };
  }
  const result = await db.auth.admin.createUser({
    email: spec.email,
    password,
    email_confirm: true,
    app_metadata: { demo_seed: SEED, demo_role: spec.role },
    user_metadata: { first_name: spec.first, last_name: spec.last, demo_account: true },
  });
  if (result.error || !result.data.user) throw result.error ?? new Error("Création Auth sans utilisateur retourné");
  return { id: result.data.user.id, password };
}

async function tenantId(marker: string) {
  const row = await checked("lookup demo company", db.from("companies").select("id").eq("registration_number", marker).maybeSingle());
  return row?.id as string | undefined;
}

async function deleteTenantRows(companyIds: string[]) {
  if (!companyIds.length) return;
  const tables = [
    "vehicle_gps_points", "vehicle_gps_imports", "vehicle_gps_devices",
    "documents", "invoices", "subscription_payments", "subscriptions",
    "notification_log", "notification_preferences", "user_alert_settings",
    "recurring_expenses", "maintenance", "expenses", "incomes", "shifts",
  ];
  for (const table of tables) {
    await checked("delete " + table, db.from(table).delete().in("company_id", companyIds));
  }
  await checked("detach drivers", db.from("drivers").update({ assigned_vehicle_id: null }).in("company_id", companyIds));
  await checked("detach vehicles", db.from("vehicles").update({ assigned_driver_id: null }).in("company_id", companyIds));
  await checked("delete drivers", db.from("drivers").delete().in("company_id", companyIds));
  await checked("delete vehicles", db.from("vehicles").delete().in("company_id", companyIds));
}

async function ensureCompany(companyKey: "A" | "B", managerId: string) {
  const marker = COMPANY_MARKERS[companyKey === "A" ? 0 : 1];
  const existingId = await tenantId(marker);
  const values = {
    name: companyKey === "A" ? "[DÉMO] Ivoire Mobilité A" : "[DÉMO] Ivoire Mobilité B",
    legal_name: companyKey === "A" ? "Ivoire Mobilité A - données fictives" : "Ivoire Mobilité B - données fictives",
    registration_number: marker,
    email: companyKey === "A" ? "contact-a@flottemanager.test" : "contact-b@flottemanager.test",
    phone: "+225000000000",
    address: "Abidjan — adresse de démonstration",
    country_code: "CI",
    status: "active",
    created_by: managerId,
  };
  if (existingId) {
    await checked("refresh demo company", db.from("companies").update(values).eq("id", existingId));
    return existingId;
  }
  const row = await checked("create demo company", db.from("companies").insert(values).select("id").single());
  if (!row) throw new Error("La société de démonstration n'a pas été retournée après création.");
  return row.id as string;
}

async function ensureFleet(companyId: string, name: string, code: string) {
  const row = await checked("upsert demo fleet", db.from("fleets").upsert({
    company_id: companyId, name, code, description: "Flotte fictive réservée aux scénarios de démonstration", status: "active",
  }, { onConflict: "company_id,code" }).select("id").single());
  if (!row) throw new Error("La flotte de démonstration n'a pas été retournée après création.");
  return row.id as string;
}

async function seedCompany(companyKey: "A" | "B", ids: Record<string, string>, companyId: string) {
  const suffix = companyKey;
  const managerId = ids["manager_" + suffix];
  const fleetManagerId = ids["fleet_" + suffix];
  const driverUserId = ids["driver_" + suffix];

  await checked("company manager membership", db.from("company_memberships").upsert({
    company_id: companyId, user_id: managerId,
  }, { onConflict: "user_id" }));
  const primaryFleetId = await ensureFleet(companyId, "Flotte principale " + suffix, "DEMO-" + suffix + "-01");
  const secondaryFleetId = await ensureFleet(companyId, "Flotte secondaire " + suffix, "DEMO-" + suffix + "-02");
  await checked("fleet manager membership", db.from("fleet_memberships").upsert({
    company_id: companyId, fleet_id: primaryFleetId, user_id: fleetManagerId,
  }, { onConflict: "fleet_id,user_id" }));

  // Give the demo manager a fleet plan so the vehicle-limit trigger permits
  // multiple vehicles even when the seed runs through the service-role API.
  await checked("demo company fleet subscription", db.from("subscriptions").upsert({
    user_id: managerId, company_id: companyId, plan: "flotte", status: "active",
    current_period_end: "2035-12-31T23:59:59.000Z",
  }, { onConflict: "user_id" }));

  const driver = await checked("upsert linked demo driver", db.from("drivers").upsert({
    user_id: managerId, auth_user_id: driverUserId, company_id: companyId, fleet_id: primaryFleetId,
    first_name: suffix === "A" ? "Koffi" : "Awa", last_name: "Chauffeur Démo",
    email: USERS.find((u) => u.key === "driver_" + suffix)!.email,
    phone: suffix === "A" ? "+2250100000001" : "+2250100000002",
    license_number: "DEMO-PERMIS-" + suffix, license_expiry: "2030-12-31",
  }, { onConflict: "auth_user_id" }).select("id").single());
  if (!driver) throw new Error("Le chauffeur de démonstration n'a pas été retourné après création.");
  const vehicle = await checked("create demo vehicle", db.from("vehicles").insert({
    user_id: managerId, company_id: companyId, fleet_id: primaryFleetId,
    model: suffix === "A" ? "Toyota Corolla Démo" : "Hyundai Accent Démo",
    plate_number: "DEMO-" + suffix + "-001", mileage: suffix === "A" ? 84250 : 61300,
    next_oil_change: 90000, assigned_driver_id: driver.id,
  }).select("id").single());
  if (!vehicle) throw new Error("Le véhicule de démonstration n'a pas été retourné après création.");
  await checked("create secondary fleet vehicle", db.from("vehicles").insert({
    user_id: managerId, company_id: companyId, fleet_id: secondaryFleetId,
    model: suffix === "A" ? "Suzuki Dzire Démo" : "Kia Rio Démo",
    plate_number: "DEMO-" + suffix + "-002", mileage: 32800, next_oil_change: 35000,
  }));

  await checked("create demo completed shift", db.from("shifts").insert({
    user_id: managerId, driver_id: driver.id, vehicle_id: vehicle.id,
    company_id: companyId, fleet_id: primaryFleetId,
    start_time: new Date(Date.now() - 86_400_000).toISOString(),
    end_time: new Date(Date.now() - 82_800_000).toISOString(),
    start_mileage: suffix === "A" ? 84020 : 61080, end_mileage: suffix === "A" ? 84250 : 61300,
    total_revenue: 45500, fuel_cost: 13000, status: "completed",
    notes: "Trajet fictif — compte de démonstration",
  }));
  await checked("create demo income", db.from("incomes").insert({
    user_id: managerId, company_id: companyId, fleet_id: primaryFleetId,
    vehicle_id: vehicle.id, date: new Date().toISOString().slice(0, 10),
    amount: 45500, payment_method: "cash", notes: "Recette fictive de démonstration",
  }));
  await checked("create demo expense", db.from("expenses").insert({
    user_id: managerId, company_id: companyId, fleet_id: primaryFleetId,
    vehicle_id: vehicle.id, date: new Date().toISOString().slice(0, 10),
    category: "fuel", amount: 13000, description: "Carburant fictif — démonstration",
  }));
}

async function provision() {
  await readiness();
  const credentials: Array<{ email: string; role: Role; password: string }> = [];
  const ids: Record<string, string> = {};
  for (const spec of USERS) {
    const user = await ensureUser(spec);
    ids[spec.key] = user.id;
    credentials.push({ email: spec.email, role: spec.role, password: user.password });
    await checked("upsert profile " + spec.key, db.from("profiles").upsert({
      user_id: user.id, first_name: spec.first, last_name: spec.last,
    }, { onConflict: "user_id" }));
    await checked("assign role " + spec.key, db.from("user_roles").upsert({
      user_id: user.id, role: spec.role,
    }, { onConflict: "user_id,role" }));
    if (spec.role !== "driver") {
      await checked("remove default driver role " + spec.key, db.from("user_roles")
        .delete().eq("user_id", user.id).eq("role", "driver"));
    }
  }

  const companyA = await ensureCompany("A", ids.manager_a);
  const companyB = await ensureCompany("B", ids.manager_b);
  await deleteTenantRows([companyA, companyB]);
  await seedCompany("A", ids, companyA);
  await seedCompany("B", ids, companyB);

  console.log(JSON.stringify({
    status: "provisioned",
    environment: targetEnv,
    project_ref: projectRef,
    seed: SEED,
    credentials,
    warning: "Ces mots de passe temporaires ne seront plus récupérables après fermeture de cette sortie. Les comptes portent app_metadata.demo_seed.",
  }, null, 2));
}

async function removeDemo() {
  await readiness();
  const users = await listTaggedUsers();
  const ids = await Promise.all(COMPANY_MARKERS.map(tenantId));
  const companyIds = ids.filter((id): id is string => Boolean(id));
  await deleteTenantRows(companyIds);
  if (companyIds.length) {
    await checked("delete demo companies", db.from("companies").delete().in("id", companyIds));
  }
  for (const user of users) {
    const result = await db.auth.admin.deleteUser(user.id);
    if (result.error) throw result.error;
  }
  console.log(JSON.stringify({
    status: "demo-data-removed",
    environment: targetEnv,
    project_ref: projectRef,
    removed_auth_users: users.length,
    removed_demo_companies: companyIds.length,
    protected: "Tout utilisateur sans app_metadata.demo_seed=" + SEED + " est ignoré.",
  }, null, 2));
}

if (!apply && !cleanup) {
  await readiness();
  console.log(JSON.stringify({
    status: "ready-check-passed",
    project_ref: projectRef,
    target_environment: targetEnv ?? "not-set",
    planned_accounts: USERS.map(({ email, role, company }) => ({ email, role, company: company ?? null })),
    next_step: "Ajouter --apply pour provisionner ou --cleanup pour supprimer exclusivement ce jeu de démonstration.",
  }, null, 2));
} else if (apply) {
  await provision();
} else {
  await removeDemo();
}
