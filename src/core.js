import { DEFAULT_SETTINGS, DEFAULT_PORTFOLIO, DEFAULT_PUBLIC_PROJECTS } from "./data.js";

const STORE = "foygios.v1";
const SESSION = "foygios.session";
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const clone = (value) => JSON.parse(JSON.stringify(value));

export const Utils = {
  uuid,
  clone,
  escape(value = "") {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  },
  money(value) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));
  },
  date(value, options = {}) {
    if (!value) return "—";
    const d = new Date(`${String(value).slice(0, 10)}T12:00:00`);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR", options);
  },
  datetime(value) {
    if (!value) return "—";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  },
  slug(value) {
    return String(value || "projeto").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "projeto";
  },
  parseTags(value) {
    if (Array.isArray(value)) return value;
    return String(value || "").split(",").map(x => x.trim()).filter(Boolean);
  },
  localDate(value = new Date()) {
    const d = new Date(value);
    const offset = d.getTimezoneOffset();
    return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10);
  },
  mondayStart(date = new Date()) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  },
  safeUrl(value) {
    try { const u = new URL(value); return ["http:", "https:", "mailto:"].includes(u.protocol) ? u.href : ""; } catch { return ""; }
  },
  isImage(file) { return Boolean(file && /^image\//.test(file.type)); },
  initials(value) { return String(value || "F").split(/\s+/).slice(0, 2).map(s => s[0] || "").join("").toUpperCase(); }
};

function emptyLocal() {
  return {
    records: [], settings: clone(DEFAULT_SETTINGS),
    portfolioDraft: clone(DEFAULT_PORTFOLIO), portfolioPublished: clone(DEFAULT_PORTFOLIO),
    portfolioProjects: clone(DEFAULT_PUBLIC_PROJECTS), capsuleContent: {}, activity: []
  };
}


function migrateLegacyWorkspace() {
  const currentRaw = localStorage.getItem(STORE);
  let current = {};
  try { current = currentRaw ? JSON.parse(currentRaw) : {}; } catch { current = {}; }
  // Merge once, rather than only when the new store is empty: users may already
  // have records in the newer release and still have valuable data in the HTML app.
  if (localStorage.getItem("foygios.legacy_migrated_at_v2")) return current;
  let legacy = null;
  let sourceKey = null;
  for (const key of ["foygios_workspace_v1", "foygios_prototype_v01"]) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) { const parsed = JSON.parse(raw); if (parsed && typeof parsed === "object") { legacy = parsed; sourceKey = key; break; } }
    } catch {}
  }
  if (!legacy) return current;

  const now = new Date().toISOString();
  const records = Array.isArray(current.records) ? [...current.records] : [];
  const seen = new Set(records.map(r => String(r.id)));
  const dateValue = value => {
    if (!value) return null;
    if (typeof value === "number") return new Date(value).toISOString();
    const raw = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? raw : parsed.toISOString();
  };
  const linkedProject = item => { const value=item.project_id || item.projectId || item.project || null; return value && typeof value === "object" ? (value.id || value.project_id || null) : value; };
  const mapLegacyFiles = list => (Array.isArray(list)?list:[]).map(file => typeof file === "string" ? {name:"arquivo",legacy_blob_id:file} : ({...file,legacy_blob_id:file?.legacy_blob_id || file?.blobId || file?.id || null,mime:file?.mime || file?.type || "application/octet-stream"}));
  const add = (type, source, mapper = x => x) => {
    for (const item of (Array.isArray(source) ? source : [])) {
      const id = String(item.id || `${type}-${Math.random().toString(36).slice(2)}`);
      if (seen.has(id)) continue;
      const payload = mapper(item) || {};
      const title = String(item.title || item.name || item.label || item.filename || "Registro importado");
      records.push({
        id, record_type: type, title, payload,
        created_at: dateValue(item.created_at || item.createdAt || item.date || item.created) || now,
        updated_at: dateValue(item.updated_at || item.updatedAt || item.modified || item.updated || item.created_at || item.createdAt || item.created) || now
      });
      seen.add(id);
    }
  };

  add("projects", legacy.projects, x => ({
    ...x, description: x.description || x.summary || "", status: x.status || "Planejamento",
    color: x.color || "#a855f7", category: x.category || x.type || "",
    start_at: dateValue(x.start_at || x.startDate || x.start), due_at: dateValue(x.due_at || x.dueDate || x.end || x.deadline),
    technologies: x.technologies || x.tags || [], years: x.years || [x.year].filter(Boolean),
    goals: x.goals || x.objectives || "", total_seconds: Number(x.total_seconds || x.totalSeconds || x.timeSeconds || 0),
    timer_started_at: x.timer_started_at || (x.timerStarted ? dateValue(x.timerStarted) : null),
    custom_fields: x.custom_fields || { logFieldSchema: x.logFieldSchema || [], docFieldSchema: x.docFieldSchema || [] },
    legacy_project_data: x
  }));
  add("tasks", legacy.tasks, x => ({
    ...x, description: x.description || x.notes || "", project_id: linkedProject(x),
    status: x.status || (x.done || x.completed ? "Concluída" : "A fazer"),
    priority: x.priority === "Média" ? "Normal" : (x.priority || "Normal"),
    due_at: dateValue(x.due_at || x.dueDate || x.due || x.date), start_at: dateValue(x.start_at || x.startDate),
    recurrence: x.recurrence || x.repeat || "Não se repete",
    subtasks: (x.subtasks || []).map(t => typeof t === "string" ? { title: t, done: false } : { ...t, title: t.title || t.name || "Subtarefa", done: Boolean(t.done || t.completed) })
  }));
  add("calendar", legacy.events, x => ({
    ...x, description: x.description || x.notes || "", project_id: linkedProject(x),
    start_at: x.start_at || x.dateTime || (x.date ? `${x.date}T${x.time || "09:00"}` : null),
    end_at: x.end_at || null, category: x.category || x.type || "", recurrence: x.recurrence || x.repeat || "Não se repete", skipped_dates: x.skipped_dates || x.skippedDates || [], color: x.color || "#a855f7"
  }));
  add("journal", legacy.entries, x => ({
    ...x, description: x.description || x.content || x.text || "", project_id: linkedProject(x),
    event_date: dateValue(x.event_date || x.date || x.created_at || x.createdAt), category: x.category || x.type || "Memória",
    tags: x.tags || [], attachments: mapLegacyFiles(x.attachments || x.images || [])
  }));
  add("goals", legacy.goals, x => ({
    ...x, description: x.description || x.notes || "", horizon: x.horizon || x.period || (x.type === "Meta" ? "Longo prazo" : x.type || "Longo prazo"),
    status: x.status || (x.done ? "Concluída" : "Em andamento"), progress: Number(x.progress || 0), due_at: dateValue(x.due_at || x.due || x.deadline), milestones: x.milestones || [], checkins: x.checkins || []
  }));
  add("habits", legacy.habits, x => ({
    ...x, description: x.description || "", frequency: x.frequency || "Diário", active: x.active !== false,
    checkins: x.checkins || x.history || x.completedDates || [], target: Number(x.target || 1)
  }));
  add("knowledge", legacy.notes, x => ({
    ...x, content: x.content || x.body || x.text || "", project_id: linkedProject(x), folder: x.folder || x.category || "",
    tags: x.tags || [], reference_url: x.reference_url || x.url || "",
    attachments: [...mapLegacyFiles(x.attachments || []), ...(x.image ? [{ ...x.image, legacy_blob_id: x.image.id, mime: x.image.type || x.image.mime }] : [])]
  }));
  add("files", legacy.files, x => ({
    ...x, description: x.description || "", folder: x.folder || "", tags: x.tags || [],
    file: x.file || { name: x.name || x.filename || "arquivo", mime: x.mime || x.type || "application/octet-stream", size: x.size || 0, legacy_blob_id: x.blobId || x.blob_id || x.id },
    legacy_file_metadata: x
  }));
  add("ideas", legacy.ideas, x => ({ ...x, description: x.description || x.notes || "", category: x.category || "Ideia", status: x.status || "Nova", reference_url: x.reference_url || x.url || "" }));
  add("wishlist", legacy.shopping, x => ({ ...x, description: x.description || x.notes || "", amount: Number(x.price || x.amount || 0), quantity: Number(x.quantity || 1), category: x.category || "Desejo", status: x.status || (x.purchased ? "Comprado" : "Quero comprar"), reference_url: x.url || x.reference_url || "" }));
  add("capsules", legacy.capsules, x => {
    const release = x.open_at || x.unlockDate || x.openDate || x.releaseDate || x.date || null;
    const openAt = release ? (String(release).length === 10 ? `${release}T23:59:00` : release) : null;
    return {
      ...x, open_at: openAt, edit_until: x.edit_until || x.deadline || x.editUntil || openAt,
      body: x.body || x.content || x.text || "", local_content: { body: x.body || x.content || x.text || "", attachments: mapLegacyFiles(x.attachments || []) },
      attachments: mapLegacyFiles(x.attachments || [])
    };
  });
  add("leisure", legacy.leisure, x => ({ ...x, description: x.notes || x.description || "", category: x.type || x.category || "Jogo", status: x.status || "Quero começar", progress: Number(x.progress || 0), creator: x.creator || x.platform || "" }));
  add("finance", legacy.transactions, x => ({ ...x, transaction_type: x.transaction_type || (x.type === "income" ? "Receita" : "Despesa"), amount: Number(x.amount || 0), transaction_date: dateValue(x.transaction_date || x.date), category: x.category || "Geral", description: x.description || x.notes || "" }));
  add("pages", legacy.customPages, x => ({ ...x, content: x.content || "", category: x.category || "Página", blocks: x.blocks || [], icon: x.icon || "◇", description: x.description || "" }));
  add("templates", legacy.projectTemplates, x => ({ ...x, template_type: x.template_type || "projects", description: x.description || "", template: x.template || x.data || x }));
  add("reviews", legacy.weeklyReviews, x => ({ ...x, week_start: x.week_start || x.start || x.weekStart || null, description: x.description || x.summary || x.content || "", highlights: x.highlights || "", challenges: x.challenges || "", next_week: x.next_week || x.nextWeek || "", details: x.details || x }));

  // In the HTML version, project sections were stored as arrays nested inside
  // each project. Split them into first-class rows while preserving the same IDs.
  const childDefinitions = [
    ["logs", "project_logs", x => ({ ...x, description: x.description || x.body || x.text || "", event_date: dateValue(x.event_date || x.date), category: x.category || "Desenvolvimento", tags: x.tags || [], attachments: [...mapLegacyFiles(x.attachments || []), ...(x.image ? [{ ...x.image, legacy_blob_id: x.image.id }] : [])] })],
    ["docs", "project_docs", x => ({ ...x, description: x.description || x.content || x.body || "", content: x.content || x.body || "", category: x.category || "Documentação", tags: x.tags || [], attachments: mapLegacyFiles(x.attachments || []) })],
    ["milestones", "project_milestones", x => ({ ...x, description: x.description || "", status: x.status || (x.done ? "Concluída" : "Não iniciada"), due_at: dateValue(x.due_at || x.date || x.due), order: Number(x.order || 0) })],
    ["decisions", "project_decisions", x => ({ ...x, description: x.description || x.body || x.text || "", event_date: dateValue(x.event_date || x.date), status: x.status || "Aprovada", tags: x.tags || [] })],
    ["versions", "project_versions", x => ({ ...x, description: x.description || x.notes || x.changes || "", version: x.version || x.name || "", release_date: dateValue(x.release_date || x.date), reference_url: x.reference_url || x.url || "" })],
    ["links", "project_links", x => ({ ...x, description: x.title || x.name || "Link", url: x.url || x.href || "", color: x.color || "", bold_words: x.bold_words || x.boldWords || "" })],
    ["memories", "memories", x => ({ ...x, project_id: null, description: x.description || x.body || x.text || "", event_date: dateValue(x.event_date || x.date), category: x.category || "Memória", attachments: [...mapLegacyFiles(x.attachments || []), ...(x.image ? [{ ...x.image, legacy_blob_id: x.image.id }] : [])], tags: x.tags || [] })],
    ["costs", "materials", x => ({ ...x, description: x.description || "", quantity: Number(x.quantity || 1), unit_price: Number(x.unit_price || x.unitPrice || x.price || 0), status: x.status || (x.purchased ? "Comprado" : "A comprar"), category: x.category || "Material", notes: x.notes || "" })],
    ["issues", "project_issues", x => ({ ...x, description: x.description || x.problem || "", solution: x.solution || "", status: x.status || "Aberto", priority: x.priority || "Normal", event_date: dateValue(x.event_date || x.date) })],
    ["timeEntries", "project_time_entries", x => ({ ...x, description: x.description || x.activity || "Sessão de trabalho", started_at: dateValue(x.started_at || x.start), ended_at: dateValue(x.ended_at || x.end), seconds: Number(x.seconds || 0), duration_minutes: Number(x.duration_minutes || x.minutes || (x.seconds ? x.seconds / 60 : 0)), category: x.category || "Desenvolvimento" })],
    ["timeSessions", "project_time_entries", x => ({ description: x.description || "Tempo dedicado (sessão antiga)", started_at: dateValue(x.started_at || x.date), ended_at: dateValue(x.ended_at || x.date), seconds: Number(x.seconds || 0), duration_minutes: Number(x.seconds || 0)/60, category: x.source || "Manual" })],
    ["attachments", "project_files", x => ({ ...x, description: x.description || x.name || "Arquivo do projeto", file: { ...x, name: x.name || x.filename || "arquivo", mime: x.mime || x.type || "application/octet-stream", legacy_blob_id: x.legacy_blob_id || x.blobId || x.blob_id || x.id }, category: x.category || "Projeto", tags: x.tags || [] })]
  ];
  for (const project of (Array.isArray(legacy.projects) ? legacy.projects : [])) {
    const projectId = String(project.id || "");
    if (!projectId) continue;
    for (const [sourceKey, type, mapper] of childDefinitions) {
      const children = Array.isArray(project[sourceKey]) ? project[sourceKey] : [];
      children.forEach((child, index) => {
        const childId = `legacy-${projectId}-${type}-${String(child?.id || index).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
        if (seen.has(childId)) return;
        const item = typeof child === "string" ? { title: child, description: child } : (child || {});
        const payload = { ...mapper(item), project_id: projectId, legacy_nested_id: item.id || null };
        const title = String(item.title || item.name || item.version || item.activity || item.date || (type === "project_links" ? "Link do projeto" : `${ENTITY_CONFIGTitle(type)} ${index + 1}`));
        const createdAt = dateValue(item.created_at || item.createdAt || item.date) || dateValue(project.created || project.start) || now;
        records.push({ id: childId, record_type: type, title, payload, created_at: createdAt, updated_at: dateValue(item.updated_at || item.updatedAt) || createdAt });
        seen.add(childId);
      });
    }
  }

  if (legacy.yearSnapshots && typeof legacy.yearSnapshots === "object") {
    for (const [year, snapshot] of Object.entries(legacy.yearSnapshots)) {
      const id = `legacy-year-${year}`;
      if (seen.has(id)) continue;
      records.push({ id, record_type: "year_snapshots", title: `Fotografia de ${year}`, payload: { year: Number(year), snapshot, counts: Object.fromEntries(Object.entries(snapshot || {}).filter(([key,value]) => typeof value === "number" && !["year"].includes(key)).map(([key,value]) => [key, value])), captured_at: snapshot?.capturedAt || snapshot?.captured_at || now, legacy: true }, created_at: now, updated_at: now });
      seen.add(id);
    }
  }

  const oldSettings = legacy.settings || {};
  const moduleAliases = { shopping: "wishlist", custom: "pages", years: "cycles", weekly: "reviews" };
  const mapModules = values => values.map(id => moduleAliases[id] || id).filter(Boolean);
  const menuOrder = Array.isArray(oldSettings.menuOrder) ? mapModules(oldSettings.menuOrder) : undefined;
  const visibleModules = Array.isArray(oldSettings.visibleModules) ? mapModules(oldSettings.visibleModules) : undefined;
  const widgetsAlias = { welcome: "today", quick: "today", tasks: "tasks", projects: "projects", calendar: "calendar", goals: "goals", ideas: "activity" };
  const mapWidgets = values => [...new Set(values.map(id => widgetsAlias[id] || id).filter(Boolean))];
  const widgets = Array.isArray(oldSettings.widgets) ? mapWidgets(oldSettings.widgets) : undefined;
  const widgetOrder = Array.isArray(oldSettings.widgetOrder) ? mapWidgets(oldSettings.widgetOrder) : undefined;
  const currentSettings=current.settings || {};
  const settings = {
    ...oldSettings, ...currentSettings,
    ...(!Array.isArray(currentSettings.menuOrder) && menuOrder ? { menuOrder } : {}),
    ...(!Array.isArray(currentSettings.visibleModules) && visibleModules ? { visibleModules } : {}),
    ...(!(Array.isArray(currentSettings.widgets) && currentSettings.widgets.length) && widgets ? { widgets } : {}),
    ...(!Array.isArray(currentSettings.widgetOrder) && widgetOrder ? { widgetOrder } : {}),
    ...(currentSettings.compact === undefined && oldSettings.compactSidebar !== undefined ? { compact: Boolean(oldSettings.compactSidebar) } : {}),
    theme: currentSettings.theme || oldSettings.theme || "dark"
  };
  const mergedCurrent = { ...emptyLocal(), ...current };
  const migrated = {
    ...mergedCurrent, records, settings,
    activity: [ ...(current.activity || []), { id: `migration-${Date.now()}`, action: "legacy_migration", title: `Dados e seções do workspace HTML (${sourceKey}) importados`, at: now } ],
    portfolioDraft: current.portfolioDraft || clone(DEFAULT_PORTFOLIO),
    portfolioPublished: current.portfolioPublished || clone(DEFAULT_PORTFOLIO),
    portfolioProjects: current.portfolioProjects || clone(DEFAULT_PUBLIC_PROJECTS)
  };
  localStorage.setItem(STORE, JSON.stringify(migrated));
  localStorage.setItem("foygios.legacy_migrated_at_v2", now);
  return migrated;
}

function ENTITY_CONFIGTitle(type) {
  return ({ project_logs: "Registro", project_docs: "Documento", project_milestones: "Etapa", project_decisions: "Decisão", project_versions: "Versão", project_links: "Link", memories: "Memória", materials: "Material", project_issues: "Problema", project_time_entries: "Sessão", project_files: "Arquivo" })[type] || "Registro";
}

export class LocalStore {
  constructor() {
    try { this.data = { ...emptyLocal(), ...migrateLegacyWorkspace() }; }
    catch { this.data = emptyLocal(); }
  }
  save() { localStorage.setItem(STORE, JSON.stringify(this.data)); }
  importLegacyWorkspace(legacy) {
    if (!legacy || typeof legacy !== "object" || !["projects","tasks","events","entries","goals","habits","notes","files","ideas","shopping","capsules","leisure","transactions","customPages","weeklyReviews"].some(key => Array.isArray(legacy[key])) && !(legacy.yearSnapshots && typeof legacy.yearSnapshots === "object")) {
      throw new Error("O arquivo não contém um workspace HTML antigo reconhecido.");
    }
    const previousKeys = Object.fromEntries(["foygios_workspace_v1","foygios_prototype_v01"].map(key => [key, localStorage.getItem(key)]));
    const before = new Set(this.data.records.map(row => String(row.id)));
    try {
      localStorage.removeItem("foygios_workspace_v1");
      localStorage.removeItem("foygios_prototype_v01");
      localStorage.removeItem("foygios.legacy_migrated_at_v2");
      localStorage.setItem("foygios_workspace_v1", JSON.stringify(legacy));
      const merged = migrateLegacyWorkspace();
      this.data = { ...emptyLocal(), ...merged };
      this.save();
      return { data: this.data, added: this.data.records.filter(row => !before.has(String(row.id))) };
    } finally {
      for (const [key, value] of Object.entries(previousKeys)) {
        if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
      }
      // Keep the new marker so the restored old browser cache is not imported twice.
      if (!localStorage.getItem("foygios.legacy_migrated_at_v2")) localStorage.setItem("foygios.legacy_migrated_at_v2", new Date().toISOString());
    }
  }
  getRecords(type) { return this.data.records.filter(r => !r.deleted_at && (!type || r.record_type === type)); }
  getTrash() { return this.data.records.filter(r => Boolean(r.deleted_at)); }
  saveRecord(type, title, payload, id = null) {
    const now = new Date().toISOString();
    let row = id ? this.data.records.find(r => r.id === id) : null;
    if (row) { row.title = title; row.payload = payload; row.updated_at = now; }
    else { row = { id: uuid(), record_type: type, title, payload, created_at: now, updated_at: now }; this.data.records.unshift(row); }
    this.data.activity.unshift({ id: uuid(), action: id ? "updated" : "created", record_type: type, title, at: now });
    this.save(); return row;
  }
  deleteRecord(id, confirmation = null) {
    const row = this.data.records.find(r => r.id === id);
    if (!row) return;
    const now = new Date().toISOString();
    if (row.record_type === "projects") {
      if (confirmation !== "EXCLUIR") throw new Error("A exclusão de projeto exige digitar EXCLUIR.");
      let unlinked = 0;
      for (const child of this.data.records) {
        if (child.payload?.project_id === id) {
          const { project_id: _projectId, ...remaining } = child.payload;
          child.payload = remaining; child.updated_at = now; unlinked++;
          this.data.activity.unshift({ id: uuid(), action: "updated", record_type: child.record_type, entity_id: child.id, title: child.title, at: now });
        }
      }
      this.data.records = this.data.records.filter(item => item.id !== id);
      this.data.activity.unshift({ id: uuid(), action: "deleted", record_type: "projects", entity_id: id, title: row.title, at: now });
      this.save(); return { deleted: true, unlinked_records: unlinked };
    }
    row.deleted_at = now; row.updated_at = now;
    this.data.activity.unshift({ id: uuid(), action: "deleted", record_type: row.record_type, entity_id: row.id, title: row.title, at: now }); this.save();
  }
  restoreRecord(id) { const row = this.data.records.find(r => r.id === id); if (row) { row.deleted_at = null; row.updated_at = new Date().toISOString(); this.data.activity.unshift({ id: uuid(), action: "restored", record_type: row.record_type, entity_id: row.id, title: row.title, at: row.updated_at }); this.save(); } return row; }
  hardDeleteRecord(id) { const row = this.data.records.find(r => r.id === id); this.data.records = this.data.records.filter(r => r.id !== id); if (row) this.data.activity.unshift({ id: uuid(), action: "permanently_deleted", record_type: row.record_type, entity_id: id, title: row.title, at: new Date().toISOString() }); this.save(); }
}

export class Backend {
  constructor(config) {
    this.url = String(config?.SUPABASE_URL || "").replace(/\/$/, "");
    this.key = config?.SUPABASE_ANON_KEY || "";
    this.enabled = Boolean(this.url && this.key);
    this.localAllowed = ["localhost", "127.0.0.1", "0.0.0.0"].includes(location.hostname) || location.protocol === "file:";
    this.local = new LocalStore();
    this.session = this.readSession();
    this.user = this.session?.user || null;
  }
  readSession() { try { return JSON.parse(localStorage.getItem(SESSION) || "null"); } catch { return null; } }
  saveSession(value) { this.session = value; this.user = value?.user || null; if (value) localStorage.setItem(SESSION, JSON.stringify(value)); else localStorage.removeItem(SESSION); }
  headers(extra = {}) {
    return { apikey: this.key, Authorization: `Bearer ${this.session?.access_token || this.key}`, "Content-Type": "application/json", ...extra };
  }
  async request(path, options = {}, auth = true, retryAuth = true) {
    if (!this.enabled) throw new Error("Supabase não está configurado.");
    const isBinaryBody = (typeof Blob !== "undefined" && options.body instanceof Blob) || (typeof FormData !== "undefined" && options.body instanceof FormData);
    const headers = {
      apikey: this.key,
      ...(auth && this.session?.access_token ? { Authorization: `Bearer ${this.session.access_token}` } : { Authorization: `Bearer ${this.key}` }),
      ...(!isBinaryBody ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    };
    const response = await fetch(`${this.url}${path}`, { ...options, headers });
    const raw = await response.text();
    let body = null;
    try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
    if (!response.ok) {
      if (response.status === 401 && auth) {
        if (retryAuth && this.session?.refresh_token) {
          await this.refreshSession();
          if (this.session?.access_token) return this.request(path, options, auth, false);
        }
        throw new Error("Sua sessão expirou. Entre novamente.");
      }
      throw new Error(body?.message || body?.msg || body?.error_description || body?.hint || `Erro ${response.status} ao acessar o Supabase.`);
    }
    return body;
  }
  async signIn(email, password) {
    const result = await this.request("/auth/v1/token?grant_type=password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }, false);
    if (!result.expires_at && result.expires_in) result.expires_at = Math.floor(Date.now()/1000) + Number(result.expires_in);
    this.saveSession(result); return result.user;
  }
  async recover(email) {
    return this.request("/auth/v1/recover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }, false);
  }
  async signOut() {
    try { if (this.enabled && this.session?.access_token) await this.request("/auth/v1/logout", { method: "POST" }); } finally { this.saveSession(null); }
  }
  async refreshSession() {
    if (!this.enabled || !this.session?.refresh_token) return null;
    const expiry = Number(this.session.expires_at || 0);
    if (expiry && expiry > Date.now() / 1000 + 120) return this.session;
    try {
      const result = await this.request("/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: this.session.refresh_token }) }, false);
      if (!result.expires_at && result.expires_in) result.expires_at = Math.floor(Date.now()/1000) + Number(result.expires_in);
      this.saveSession(result); return result;
    } catch { this.saveSession(null); return null; }
  }
  async loadRecords() {
    if (!this.enabled) return this.local.getRecords();
    return this.request("/rest/v1/app_records?select=*&deleted_at=is.null&order=updated_at.desc");
  }
  async loadTrash() {
    if (!this.enabled) return this.local.getTrash();
    return this.request("/rest/v1/app_records?select=*&deleted_at=not.is.null&order=deleted_at.desc");
  }
  async loadAuditLogs() {
    if (!this.enabled) return this.local.data.activity || [];
    return this.request("/rest/v1/audit_logs?select=*&order=created_at.desc&limit=300");
  }
  async restoreRecord(id) {
    if (!this.enabled) return this.local.restoreRecord(id);
    const rows = await this.request(`/rest/v1/app_records?id=eq.${encodeURIComponent(id)}&select=*`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ deleted_at: null }) });
    return rows?.[0];
  }
  async hardDeleteRecord(id) {
    if (!this.enabled) return this.local.hardDeleteRecord(id);
    return this.request(`/rest/v1/app_records?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  }
  async saveRecord(type, title, payload, id = null) {
    if (!this.enabled) return this.local.saveRecord(type, title, payload, id);
    if (id) {
      const rows = await this.request(`/rest/v1/app_records?id=eq.${encodeURIComponent(id)}&select=*`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ title, payload }) });
      if (!rows?.[0]) throw new Error("O registro não foi atualizado. Verifique as permissões.");
      return rows[0];
    }
    const rows = await this.request("/rest/v1/app_records?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ record_type: type, title, payload }) });
    return rows[0];
  }
  async deleteRecord(id, type, confirmation = null) {
    if (type === "projects" && confirmation !== "EXCLUIR") throw new Error("A exclusão de projeto exige digitar EXCLUIR.");
    if (!this.enabled) return this.local.deleteRecord(id, confirmation);
    if (type === "projects") {
      return this.request("/rest/v1/rpc/delete_project_confirmed", { method: "POST", body: JSON.stringify({ p_project_id: id, p_confirmation: confirmation }) });
    }
    return this.request(`/rest/v1/app_records?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ deleted_at: new Date().toISOString() }), headers: { Prefer: "return=minimal" } });
  }
  async loadSettings() {
    if (!this.enabled) return this.local.data.settings;
    const rows = await this.request("/rest/v1/app_settings?select=settings&limit=1");
    return { ...clone(DEFAULT_SETTINGS), ...(rows?.[0]?.settings || {}) };
  }
  async saveSettings(settings) {
    if (!this.enabled) { this.local.data.settings = settings; this.local.save(); return settings; }
    const rows = await this.request("/rest/v1/app_settings?select=id", { method: "GET" });
    const body = { settings };
    if (rows?.length) await this.request(`/rest/v1/app_settings?id=eq.${rows[0].id}`, { method: "PATCH", body: JSON.stringify(body), headers: { Prefer: "return=minimal" } });
    else await this.request("/rest/v1/app_settings", { method: "POST", body: JSON.stringify(body), headers: { Prefer: "return=minimal" } });
    return settings;
  }
  async publicSite() {
    if (!this.enabled) return this.local.data.portfolioPublished || clone(DEFAULT_PORTFOLIO);
    const rows = await this.request("/rest/v1/portfolio_published?select=content&limit=1", {}, false);
    return rows?.[0]?.content || clone(DEFAULT_PORTFOLIO);
  }
  async publicProjects() {
    if (!this.enabled) return (this.local.data.portfolioProjects || clone(DEFAULT_PUBLIC_PROJECTS)).filter(x => x.is_published !== false);
    const rows = await this.request("/rest/v1/portfolio_projects?select=id,slug,data,is_published,pin_order&is_published=eq.true&order=pin_order.asc.nullslast,created_at.desc", {}, false);
    return rows || [];
  }
  async loadPortfolioDraft() {
    if (!this.enabled) return { content: this.local.data.portfolioDraft, versions: this.local.data.portfolioVersions || [] };
    const rows = await this.request("/rest/v1/portfolio_drafts?select=content,versions&limit=1");
    return rows?.[0] || { content: clone(DEFAULT_PORTFOLIO), versions: [] };
  }
  async savePortfolioDraft(content, versions = []) {
    if (!this.enabled) { this.local.data.portfolioDraft = content; this.local.data.portfolioVersions = versions; this.local.save(); return; }
    const rows = await this.request("/rest/v1/portfolio_drafts?select=id", { method: "GET" });
    const body = { content, versions };
    if (rows?.length) await this.request(`/rest/v1/portfolio_drafts?id=eq.${rows[0].id}`, { method: "PATCH", body: JSON.stringify(body), headers: { Prefer: "return=minimal" } });
    else await this.request("/rest/v1/portfolio_drafts", { method: "POST", body: JSON.stringify(body), headers: { Prefer: "return=minimal" } });
  }
  async publishPortfolio(content) {
    if (!this.enabled) { this.local.data.portfolioPublished = content; this.local.save(); return; }
    const rows = await this.request("/rest/v1/portfolio_published?select=id", { method: "GET" });
    if (rows?.length) await this.request(`/rest/v1/portfolio_published?id=eq.${rows[0].id}`, { method: "PATCH", body: JSON.stringify({ content, published_at: new Date().toISOString() }), headers: { Prefer: "return=minimal" } });
    else await this.request("/rest/v1/portfolio_published", { method: "POST", body: JSON.stringify({ content }), headers: { Prefer: "return=minimal" } });
  }
  async listPortfolioProjects() {
    if (!this.enabled) return this.local.data.portfolioProjects;
    return this.request("/rest/v1/portfolio_projects?select=*&order=created_at.desc");
  }
  async savePortfolioProject(project, id = null) {
    if (!this.enabled) {
      const list = this.local.data.portfolioProjects;
      if (id) { const index = list.findIndex(x => x.id === id); if (index >= 0) list[index] = { ...list[index], ...project }; }
      else list.unshift({ id: uuid(), ...project, created_at: new Date().toISOString() });
      this.local.save(); return list.find(x => x.id === (id || list[0].id));
    }
    if (id) return (await this.request(`/rest/v1/portfolio_projects?id=eq.${id}&select=*`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(project) }))[0];
    return (await this.request("/rest/v1/portfolio_projects?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(project) }))[0];
  }
  async deletePortfolioProject(id) {
    if (!this.enabled) { this.local.data.portfolioProjects = this.local.data.portfolioProjects.filter(x => x.id !== id); this.local.save(); return; }
    return this.request(`/rest/v1/portfolio_projects?id=eq.${id}`, { method: "DELETE" });
  }
  async upload(file, folder = "uploads", bucket = "private-files") {
    if (!this.enabled) {
      const dataUrl = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      return { name: file.name, path: `local/${uuid()}`, size: file.size, mime: file.type, data_url: dataUrl, local: true };
    }
    const userId = this.user?.id;
    if (!userId) throw new Error("Faça login para enviar arquivos.");
    const path = `${userId}/${folder}/${uuid()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    await this.request(`/storage/v1/object/${bucket}/${path}`, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream", "x-upsert": "false" }, body: file });
    return { name: file.name, path, size: file.size, mime: file.type, bucket, public_url: bucket === "portfolio-media" ? `${this.url}/storage/v1/object/public/${bucket}/${path}` : undefined };
  }
  async signedUrl(path, expires = 3600, bucket = "private-files") {
    if (!this.enabled) return "";
    const result = await this.request(`/storage/v1/object/sign/${encodeURIComponent(bucket)}/${path.split("/").map(encodeURIComponent).join("/")}`, { method: "POST", body: JSON.stringify({ expiresIn: expires }) });
    return `${this.url}/storage/v1${result.signedURL}`;
  }
  async listCapsules() {
    if (!this.enabled) return this.local.getRecords("capsules");
    return this.request("/rest/v1/time_capsules?select=*&order=open_at.asc");
  }
  async saveCapsule(meta, content, id = null) {
    if (!this.enabled) {
      const existing = id ? this.local.getRecords("capsules").find(x=>x.id===id) : null;
      if (existing && Date.now() >= new Date(existing.payload?.edit_until).getTime()) throw new Error("O prazo de edição desta cápsula terminou.");
      if (!existing && Date.now() >= new Date(meta.edit_until).getTime()) throw new Error("O prazo de edição deve estar no futuro.");
      const payload = { ...meta, local_content: content };
      return this.local.saveRecord("capsules", meta.title, payload, id);
    }
    let capsule;
    if (id) capsule = (await this.request(`/rest/v1/time_capsules?id=eq.${id}&select=*`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(meta) }))[0];
    else capsule = (await this.request("/rest/v1/time_capsules?select=*", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(meta) }))[0];
    if (content !== undefined && content !== null) {
      const rows = await this.request(`/rest/v1/time_capsule_content?capsule_id=eq.${capsule.id}&select=capsule_id`, { method: "GET" });
      if (rows?.length) await this.request(`/rest/v1/time_capsule_content?capsule_id=eq.${capsule.id}`, { method: "PATCH", body: JSON.stringify({ content }), headers: { Prefer: "return=minimal" } });
      else await this.request("/rest/v1/time_capsule_content", { method: "POST", body: JSON.stringify({ capsule_id: capsule.id, content }), headers: { Prefer: "return=minimal" } });
    }
    return capsule;
  }
  async capsuleContent(id) {
    if (!this.enabled) {
      const capsule = this.local.getRecords("capsules").find(x => x.id === id);
      if (!capsule) throw new Error("Cápsula não encontrada.");
      const now = Date.now(); const editUntil = new Date(capsule.payload?.edit_until).getTime(); const openAt = new Date(capsule.payload?.open_at).getTime();
      if (now >= editUntil && now < openAt) throw new Error("O conteúdo está bloqueado até a data de abertura.");
      return capsule.payload?.local_content || {};
    }
    const rows = await this.request(`/rest/v1/time_capsule_content?capsule_id=eq.${id}&select=content`);
    return rows?.[0]?.content || {};
  }
}

export async function loadRuntimeConfig() {
  let config = window.FOYGIOS_CONFIG || {};
  try {
    const response = await fetch("/api/config", { cache: "no-store" });
    if (response.ok) config = { ...config, ...(await response.json()) };
  } catch { /* arquivo local / servidor estático sem Pages Functions */ }
  return config;
}
