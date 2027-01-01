import { Backend, Utils, loadRuntimeConfig } from "./core.js";
import { DEFAULT_PORTFOLIO, DEFAULT_PUBLIC_PROJECTS, DEFAULT_SETTINGS, MODULES, ENTITY_CONFIG, WIDGETS } from "./data.js";
import { buildPdf, buildZip, buildProjectExport, buildRetrospective, readStoredZip } from "./exports.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const E = Utils.escape;
const app = document.getElementById("app");
const state = {
  backend: null, records: [], settings: structuredClone(DEFAULT_SETTINGS),
  currentModule: "dashboard", projectId: null, projectTab: "overview", projectSearch: "",
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  calendarView: "month", calendarSelectedDate: Utils.localDate(), cycleYear: new Date().getFullYear(),
  trash: [], auditLogs: [], modal: null, portfolioDraft: structuredClone(DEFAULT_PORTFOLIO), portfolioVersions: [], portfolioProjects: [],
  capsules: [], capsuleContent: {}, pendingIdeaId: null, searchOpen: false, searchTerm: "", loading: false,
  archiveView: "active", archiveSelection: new Set(), imagePickerTarget: null, retrospectiveYear: new Date().getFullYear(), customPageId: null, taskFilter: "all", taskSearch: ""
};

function toast(message, kind = "success") {
  const host = $("#toast-host");
  if (!host) return;
  const node = document.createElement("div");
  node.className = `toast toast-${kind}`; node.textContent = message; host.append(node);
  setTimeout(() => node.remove(), 4200);
}
function bodyClass(name) { document.body.className = name; }
function pathToModule(path = location.pathname) {
  const base = path.replace(/^\/foygios\/?/, "").split("/").filter(Boolean);
  if (base[0] === "projects" && base[1]) return { module: "projects", projectId: base[1] };
  return { module: MODULES.some(x => x.id === base[0]) ? base[0] : "dashboard", projectId: null };
}
function navigate(path, replace = false) {
  if (replace) history.replaceState({}, "", path); else history.pushState({}, "", path);
  route();
}
function appPath(module = "dashboard") { return `/foygios/${module === "dashboard" ? "" : module}`; }
function recordById(id) { return state.records.find(r => r.id === id); }
function moduleRecords(type) { return state.records.filter(r => r.record_type === type); }
function labelFor(id) { return MODULES.find(m => m.id === id)?.label || id; }
function todayTasks() { return moduleRecords("tasks").filter(t => t.payload?.status !== "Concluída"); }
function isLocalSession() { return Boolean(state.backend?.session?.local); }
function dateOnly(date = new Date()) { return Utils.localDate(date); }
function toIsoFromLocal(value) { return value ? new Date(value).toISOString() : null; }
function toDateTimeLocal(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function brandMarkup() { return `<span class="brand-fyg">FYG</span><span class="brand-dotdev">.DEV</span>`; }
function publicImage(path) {
  if (!path) return "";
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  return `/${String(path).replace(/^\//, "")}`;
}
function formatStatus(value) {
  const status = String(value || "Sem status");
  const cls = /conclu|comprado|ativo/i.test(status) ? "good" : /urgente|atras|pausado|bloqueado/i.test(status) ? "warn" : "neutral";
  return `<span class="status-pill ${cls}">${E(status)}</span>`;
}
function markdown(value) {
  let html = E(value || "");
  html = html.replace(/^### (.+)$/gm, "<h4>$1</h4>").replace(/^## (.+)$/gm, "<h3>$1</h3>").replace(/^# (.+)$/gm, "<h2>$1</h2>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>");
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\n/g, "<br>");
  return html;
}
function titleForRecord(row) { return row?.title || row?.payload?.name || "Sem título"; }

async function init() {
  const config = await loadRuntimeConfig();
  state.backend = new Backend(config);
  await state.backend.refreshSession();
  await route();
  window.addEventListener("popstate", route);
  document.addEventListener("click", handleClick);
  document.addEventListener("submit", handleSubmit);
  document.addEventListener("change", handleChange);
  document.addEventListener("input", handleInput);
  document.addEventListener("keydown", handleKeydown);
  document.addEventListener("dragstart", handleDragStart);
  document.addEventListener("dragover", e => { if (e.target.closest("[data-widget]")) e.preventDefault(); });
  document.addEventListener("drop", handleDrop);
}

async function route() {
  if (!state.backend) return;
  const path = location.pathname;
  if (path === "/" || path === "/index.html") return renderPublicPortfolio();
  if (path === "/projects" || path === "/projects/") return renderPublicProjects();
  if (!path.startsWith("/foygios")) { return renderPublicPortfolio(); }
  if (path.replace(/\/$/, "") === "/foygios/login") {
    if (!state.backend.enabled && !state.backend.localAllowed) return renderMissingConfig();
    if (state.backend.session && (state.backend.enabled || state.backend.session.local)) return navigate(appPath(), true);
    return renderLogin();
  }
  if (!state.backend.enabled && !state.backend.localAllowed) return renderMissingConfig();
  if (!state.backend.session) return renderLogin();
  const routeData = pathToModule(path);
  state.currentModule = routeData.module;
  state.projectId = routeData.projectId;
  if (state.loading) return;
  state.loading = true;
  try {
    const [records, settings, draft, projects, capsules, trash, auditLogs] = await Promise.all([
      state.backend.loadRecords(), state.backend.loadSettings(), state.backend.loadPortfolioDraft(),
      state.backend.listPortfolioProjects(), state.backend.listCapsules(), state.backend.loadTrash(), state.backend.loadAuditLogs()
    ]);
    state.records = records || [];
    state.settings = { ...structuredClone(DEFAULT_SETTINGS), ...(settings || {}) };
    state.portfolioDraft = draft?.content && Object.keys(draft.content).length ? draft.content : structuredClone(DEFAULT_PORTFOLIO);
    state.portfolioVersions = draft?.versions || [];
    state.portfolioProjects = projects || [];
    if (state.backend.enabled && !state.portfolioProjects.length && !state.settings.portfolioSeeded) {
      for (const seed of DEFAULT_PUBLIC_PROJECTS) { const { id: _ignored, ...row } = seed; await state.backend.savePortfolioProject(row); }
      state.settings.portfolioSeeded = true; await state.backend.saveSettings(state.settings);
      state.portfolioProjects = await state.backend.listPortfolioProjects();
    }
    state.capsules = capsules || [];
    state.trash = trash || [];
    state.auditLogs = auditLogs || [];
    if (state.currentModule === "dashboard") await ensurePreviousWeekReview();
  } catch (error) {
    toast(error.message || "Não foi possível carregar os dados.", "error");
  } finally { state.loading = false; }
  renderShell();
}

function renderMissingConfig() {
  bodyClass("app-page");
  app.innerHTML = `<div class="setup-screen"><div class="setup-card"><div class="brand-mark">F<span>OS</span></div><p class="eyebrow">AMBIENTE NÃO CONFIGURADO</p><h1>Conecte o FoygiOS ao Supabase.</h1><p>Esta publicação ainda não possui as variáveis de ambiente necessárias. Configure <code>SUPABASE_URL</code> e <code>SUPABASE_ANON_KEY</code> no Cloudflare Pages e execute o schema SQL incluído no projeto.</p><a class="btn primary" href="/">Voltar ao portfólio</a></div></div>`;
}

function renderLogin() {
  bodyClass("app-page");
  const localAvailable = state.backend.localAllowed;
  app.innerHTML = `<div class="login-layout"><div class="login-art"><a class="brand-mark" href="/">F<span>OS</span></a><div><p class="eyebrow">PERSONAL OPERATING SYSTEM</p><h1>Um lugar para<br><span>todas as suas ideias.</span></h1><p>Projetos, conhecimento, rotina e memória em um único ambiente.</p></div><div class="login-art-footer">foygi.dev / private workspace</div></div><div class="login-panel"><div class="login-form-wrap"><a href="/" class="back-link">← Voltar ao site</a><p class="eyebrow">ACESSO PRIVADO</p><h2>Bem-vindo de volta.</h2><p class="muted">Entre com o e-mail e a senha da conta autorizada.</p><form id="login-form" class="form-stack"><label>E-mail<input name="email" type="email" required autocomplete="username" placeholder="voce@email.com"></label><label>Senha<input name="password" type="password" required autocomplete="current-password" placeholder="Sua senha"></label><button class="btn primary full" type="submit">Entrar no FoygiOS <span>→</span></button><button class="text-button" type="button" data-action="recover-password">Esqueci minha senha</button></form>${localAvailable ? `<div class="local-access"><div class="local-label">AMBIENTE LOCAL</div><p>Sem Supabase: os dados ficam somente neste navegador e não são sincronizados entre dispositivos.</p><button class="btn secondary full" data-action="local-login">Entrar no modo local</button></div>` : ""}<div class="login-footnote">Cadastro público desativado · Acesso pessoal</div></div></div></div><div id="toast-host"></div>`;
}

async function login(email, password) {
  try { await state.backend.signIn(email, password); toast("Login realizado."); navigate(appPath(), true); }
  catch (error) { toast(error.message || "Falha no login.", "error"); }
}

function renderPublicPortfolio() {
  bodyClass("public-page");
  Promise.all([state.backend.publicSite(), state.backend.publicProjects()]).then(([content, projects]) => {
    if (location.pathname !== "/" && location.pathname !== "/index.html") return;
    app.innerHTML = portfolioMarkup(content || DEFAULT_PORTFOLIO, projects || []);
    bindPortfolioMenu();
  }).catch(() => {
    app.innerHTML = portfolioMarkup(DEFAULT_PORTFOLIO, DEFAULT_PUBLIC_PROJECTS);
    bindPortfolioMenu();
  });
}
function bindPortfolioMenu() {
  const button = $(".menu-button"); const nav = $(".nav");
  button?.addEventListener("click", () => nav.classList.toggle("open"));
  $$(".nav a").forEach(link => link.addEventListener("click", () => nav.classList.remove("open")));
}
function portfolioMarkup(c, projectRows) {
  const facts = (c.facts || []).slice(0, 4).map(x => `<li><strong>${E(x.value)}</strong><span>${E(x.label)}</span></li>`).join("");
  const interests = (c.interests || []).map(x => `<div><span>${E(x.number)}</span><strong>${E(x.title)}</strong><small>${E(x.detail)}</small></div>`).join("");
  const photos = (c.photos || []).map(x => `<div class="mini-photo"><img src="${E(publicImage(x.src))}" alt="${E(x.alt || x.caption || "")}" loading="lazy"></div>`).join("");
  const captions = (c.photos || []).map(x => `<p><i>${E(x.caption || "")}</i></p>`).join("");
  const projects = (projectRows || []).filter(p => p.is_published !== false && p.pin_order !== null && p.pin_order !== undefined).sort((a,b) => (a.pin_order || 99) - (b.pin_order || 99)).slice(0, 3);
  const cards = projects.map((p, i) => projectCardMarkup(p, i)).join("");
  const socials = (c.socials || []).map(x => `<a href="${E(Utils.safeUrl(x.url) || "#")}" target="_blank" rel="noopener noreferrer" aria-label="${E(x.label)}">${E(x.label)}</a>`).join("");
  return `<div class="portfolio-site">
    <header class="header"><a class="logo" href="#home" aria-label="Foygi.dev home">${brandMarkup()}</a><nav class="nav" aria-label="Main navigation"><ul><li><a href="#home">Home</a></li><li><a href="#about">About</a></li><li><a href="#projects">Projects</a></li><li><a href="#awards">Awards</a></li><li><a href="#contact">Contact</a></li></ul></nav><button class="menu-button" aria-label="Open menu">☰</button></header>
    <main><section id="home" class="home section"><div class="home-text"><p class="eyebrow">${E(c.eyebrow || "WELCOME TO FOYGI.DEV")}</p><h1>${E(c.firstName || "Mauricio")}<br><span>${E(c.lastName || "Kappke")}</span></h1><p class="intro">${E(c.intro || "")}</p><ul class="facts">${facts}</ul><a class="primary-button" href="#projects">View my projects <span>→</span></a></div><div class="home-image"><div class="image-frame"><div class="image-placeholder"><img src="${E(publicImage(c.homeImage || "images/realMe1.jpeg"))}" alt="Foto de ${E(c.firstName || "Mauricio")}" /></div><div class="corner top-left"></div><div class="corner bottom-right"></div></div><p class="image-caption">// foygi.dev / 01</p></div></section>
    <section id="about" class="about section"><div class="section-heading"><span class="number">01</span><h2>About <span>Me</span></h2></div><div class="about-grid"><div class="about-copy"><p class="lead">${E(c.aboutLead || "")}</p>${(c.aboutParagraphs || []).map(p => `<p>${E(p)}</p>`).join("")}</div><div class="about-stats">${interests}</div></div><div class="about-photos">${photos}${captions}</div></section>
    <section id="projects" class="projects section"><div class="section-heading"><span class="number">02</span><h2>My <span>Projects</span></h2></div><div class="project-grid">${cards || `<p class="intro">New projects coming soon.</p>`}</div><div class="all-projects-link"><a href="/projects">View all projects <span>→</span></a></div></section>
    <section id="awards" class="awards section"><div class="section-heading"><span class="number">03</span><h2>Awards <span>&amp; Recognition</span></h2></div><div class="awards-grid">${(c.awards || []).map((a,i) => `<article class="award-card">${a.image ? `<div class="award-image"><img src="${E(publicImage(a.image))}" alt="${E(a.title || "Award")}" loading="lazy"></div>` : `<div class="award-symbol">✦</div>`}<div class="award-copy"><div class="award-top"><span>${String(i+1).padStart(2,"0")} / RECOGNITION</span>${E(a.year || "")}</div><h3>${E(a.title || "Recognition")}</h3><p class="award-org">${E(a.organization || "")}</p><p>${E(a.description || "")}</p>${a.distinction ? `<strong class="award-distinction">${E(a.distinction)}</strong>` : ""}</div></article>`).join("") || `<p class="intro">Awards and recognitions will appear here.</p>`}</div></section>
    <section id="contact" class="contact section"><div class="section-heading"><span class="number">04</span><h2>${E(c.contactTitle || "Let's Connect")}</h2></div><div class="contact-box"><div><p class="eyebrow">HAVE AN IDEA?</p><h3>${E((c.contactLead || "Let's build something.").split("\n")[0])}<br><span>${E((c.contactLead || "Let's build something.").split("\n")[1] || "something.")}</span></h3></div><a class="email-button" href="mailto:${E(c.email || "")}">${E(c.email || "")} <span>↗</span></a></div><div class="socials">${socials}</div></section></main>
    <footer class="footer"><a class="logo" href="#home">${brandMarkup()}</a><p>${E(c.footer || "Built with curiosity.")}</p><a href="#home" class="back-top">Back to top ↑</a></footer>
    </div>`;
}
function projectCardMarkup(row, index = 0) {
  const d = row.data || row.payload || {};
  const link = (d.links || [])[0]?.url || d.url || "#";
  const title = (d.links || [])[0]?.title || "More info";
  return `<article class="project-card"><div class="project-image"><img src="${E(publicImage(d.image || "images/FGYdev.jpg"))}" alt="${E(d.name || row.title || "Project")}" loading="lazy"></div><div class="project-content"><div class="project-top"><span>${String(index + 1).padStart(2, "0")} / ${E(d.category || "PROJECT")}</span><span>${E(d.year || "")}</span></div><h3>${E(d.name || row.title || "Untitled")}</h3><p>${E(d.description || "")}</p><a class="project-button" target="_blank" rel="noopener noreferrer" href="${E(Utils.safeUrl(link) || "#")}">${E(title)} <span>↗</span></a></div></article>`;
}

async function renderPublicProjects() {
  bodyClass("public-page");
  let projects = [];
  try { projects = (await state.backend.publicProjects()).filter(p => p.is_published !== false); } catch { projects = DEFAULT_PUBLIC_PROJECTS; }
  app.innerHTML = `<div class="portfolio-site catalog-site"><header class="header"><a class="logo" href="/">${brandMarkup()}</a><nav class="nav"><ul><li><a href="/">Home</a></li><li><a href="/#about">About</a></li><li><a href="/projects">Projects</a></li><li><a href="/#contact">Contact</a></li></ul></nav><a class="catalog-back" href="/">← Back</a></header><main class="catalog-main"><p class="eyebrow">FOYGI.DEV / PROJECT ARCHIVE</p><h1>All <span>Projects</span></h1><p class="catalog-intro">A collection of projects, experiments and things built along the way.</p><div class="catalog-tools"><input id="catalog-search" type="search" placeholder="Search projects..." aria-label="Search projects"><select id="catalog-filter"><option value="all">All categories</option>${[...new Set(projects.map(p => (p.data || {}).category).filter(Boolean))].map(x => `<option value="${E(x)}">${E(x)}</option>`).join("")}</select><select id="catalog-sort"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="az">Name A–Z</option></select></div><div id="catalog-count" class="catalog-count"></div><div id="catalog-grid" class="project-grid">${projects.map((p,i) => projectCardMarkup(p,i)).join("") || `<p class="intro">No public projects yet.</p>`}</div></main><footer class="footer"><a class="logo" href="/">${brandMarkup()}</a><p>Built with curiosity. © 2026 Mauricio Kappke.</p><a href="#" class="back-top">Back to top ↑</a></footer></div>`;
  const search = $("#catalog-search"), filter = $("#catalog-filter"), sort = $("#catalog-sort");
  const update = () => {
    const term = search.value.toLowerCase(); const category = filter.value; const direction = sort.value;
    let rows = projects.filter(p => { const d = p.data || {}; return `${d.name} ${d.description} ${(d.technologies || []).join(" ")}`.toLowerCase().includes(term) && (category === "all" || d.category === category); });
    if (direction === "az") rows.sort((a,b) => String(a.data?.name).localeCompare(String(b.data?.name)));
    else rows.sort((a,b) => direction === "newest" ? Number(b.data?.year || 0) - Number(a.data?.year || 0) : Number(a.data?.year || 0) - Number(b.data?.year || 0));
    $("#catalog-grid").innerHTML = rows.map((p,i) => projectCardMarkup(p,i)).join("") || `<p class="intro">No projects match your search.</p>`;
    $("#catalog-count").textContent = `${rows.length} project${rows.length === 1 ? "" : "s"}`;
  };
  [search, filter, sort].forEach(x => x.addEventListener("input", update)); update();
}

function renderShell() {
  bodyClass("app-page");
  const activeModule = state.currentModule;
  const moduleOrder = Array.isArray(state.settings.menuOrder) ? state.settings.menuOrder : [];
  const orderedModules = [...MODULES].sort((a,b) => { const ai = moduleOrder.indexOf(a.id), bi = moduleOrder.indexOf(b.id); return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi); });
  const hidden = Array.isArray(state.settings.visibleModules) ? MODULES.map(x=>x.id).filter(id=>!state.settings.visibleModules.includes(id)) : (state.settings.hiddenModules || []);
  const grouped = [...new Set(orderedModules.map(x => x.group))];
  const nav = grouped.map(group => `<div class="nav-group"><div class="nav-group-label">${E(group)}</div>${orderedModules.filter(m => m.group === group && !hidden.includes(m.id)).map(m => `<button class="nav-item ${activeModule === m.id ? "active" : ""}" data-nav="${m.id}"><span class="nav-icon">${m.icon}</span><span>${E(state.settings.menuLabels?.[m.id] || m.label)}</span>${m.id === "tasks" && todayTasks().length ? `<small>${todayTasks().length}</small>` : ""}</button>`).join("")}</div>`).join("");
  app.innerHTML = `<div class="app-layout"><aside class="sidebar" id="sidebar"><div class="sidebar-brand"><a href="/foygios/" class="brand-mark">F<span>OS</span></a><span class="brand-caption">FOYGI OPERATING SYSTEM</span><button class="sidebar-close" data-action="close-sidebar">×</button></div><div class="sidebar-scroll">${nav}</div><div class="sidebar-bottom"><button class="nav-item" data-nav="settings"><span class="nav-icon">⚙</span><span>Configurações</span></button><div class="user-chip"><div class="avatar">${E(Utils.initials(state.backend.user?.email || "Foygi"))}</div><div><strong>${E(state.backend.user?.email?.split("@")[0] || "Local")}</strong><small>${state.backend.enabled ? "Conta privada" : "Modo local"}</small></div><button data-action="logout" title="Sair">↗</button></div></div></aside><div class="app-main"><header class="topbar"><button class="icon-button mobile-menu" data-action="open-sidebar">☰</button><div class="breadcrumbs"><span>FoygiOS</span><b>/</b><strong>${E(state.projectId ? "Projeto" : labelFor(activeModule))}</strong></div><div class="topbar-actions"><button class="search-trigger" data-action="open-search"><span>⌕</span> Pesquisar <kbd>Ctrl K</kbd></button><button class="icon-button" data-action="open-search" title="Central de comandos">⌘</button><a class="site-link" href="/" target="_blank" rel="noopener noreferrer">Ver site ↗</a></div></header><main class="workspace">${state.projectId ? renderProjectDetail() : renderModule(activeModule)}</main><footer class="app-footer"><span>FOYGIOS / PERSONAL OPERATING SYSTEM</span><span>${state.backend.enabled ? "SINCRONIZADO COM SUPABASE" : "ARMAZENAMENTO LOCAL"}</span></footer></div></div><div id="modal-root"></div><div id="search-root"></div><div id="asset-picker-root"></div><div id="toast-host" aria-live="polite"></div>`;
  applySettings();
  attachWidgetResize();
}

function applySettings() {
  document.documentElement.style.setProperty("--accent", state.settings.accent || "#a855f7");
  document.body.classList.toggle("compact-mode", Boolean(state.settings.compact));
  document.body.dataset.theme = state.settings.theme || "dark";
}

function renderModule(id) {
  switch (id) {
    case "dashboard": return renderDashboard();
    case "calendar": return renderCalendar();
    case "tasks": return renderTasks();
    case "goals": return renderGoals();
    case "portfolio": return renderPortfolioAdmin();
    case "pages": return renderCustomPages();
    case "habits": return renderHabitsModule();
    case "settings": return renderSettings();
    case "stats": return renderStats();
    case "reviews": return renderReviews();
    case "cycles": return renderCycles();
    case "retrospective": return renderAnnualRetrospective();
    case "activity": return renderActivity();
    case "archive": return renderArchive();
    case "integrations": return renderIntegrations();
    case "connections": return renderConnections();
    case "history": return renderHistory();
    case "trash": return renderTrash();
    case "capsules": return renderCapsules();
    default: return renderGenericModule(id);
  }
}

function activeDashboardProfile() {
  state.settings.dashboardProfiles = Array.isArray(state.settings.dashboardProfiles) ? state.settings.dashboardProfiles : [];
  if (!state.settings.dashboardProfiles.length) state.settings.dashboardProfiles.push({ id:"default", title:"Meu painel", widgets:[...(state.settings.widgets || DEFAULT_SETTINGS.widgets)], widgetSizes:structuredClone(state.settings.widgetSizes || {}) });
  let profile = state.settings.dashboardProfiles.find(x=>x.id === state.settings.activeDashboardProfile);
  if (!profile) { profile = state.settings.dashboardProfiles[0]; state.settings.activeDashboardProfile = profile.id; }
  profile.widgets = Array.isArray(profile.widgets) ? profile.widgets : [...(state.settings.widgets || DEFAULT_SETTINGS.widgets)];
  profile.widgetSizes = profile.widgetSizes || {};
  state.settings.widgets = profile.widgets; state.settings.widgetSizes = profile.widgetSizes;
  return profile;
}
function saveActiveDashboardProfile() { const profile = activeDashboardProfile(); profile.widgets = [...(state.settings.widgets || [])]; profile.widgetSizes = structuredClone(state.settings.widgetSizes || {}); }
function createDashboardProfile() {
  const title=prompt("Nome do novo painel:",`Painel ${state.settings.dashboardProfiles.length+1}`);
  if(!title || !title.trim()) return;
  saveActiveDashboardProfile();
  const profile={id:Utils.uuid(),title:title.trim(),widgets:[...(state.settings.widgets||[])],widgetSizes:structuredClone(state.settings.widgetSizes||{})};
  state.settings.dashboardProfiles.push(profile);state.settings.activeDashboardProfile=profile.id;state.settings.widgets=[...profile.widgets];state.settings.widgetSizes=structuredClone(profile.widgetSizes);persistSettingsAndRender();
}
function manageDashboardProfile() {
  const profile=activeDashboardProfile();
  state.modal={type:"dashboard-profile"};
  $("#modal-root").innerHTML=`<div class="modal-backdrop" data-action="close-modal"><section class="modal-card narrow-modal" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">DASHBOARD</p><h2>${E(profile.title)}</h2></div><button class="icon-button" data-action="close-modal">×</button></div><div class="quick-create-grid"><button data-action="rename-dashboard-profile"><span>✎</span><strong>Renomear</strong><small>Alterar o título deste painel</small></button><button data-action="duplicate-dashboard-profile"><span>▣</span><strong>Duplicar</strong><small>Criar uma cópia independente</small></button><button data-action="delete-dashboard-profile"><span>×</span><strong>Excluir</strong><small>Remover este painel</small></button></div></section></div>`;
}
function renameDashboardProfile() {
  const profile=activeDashboardProfile();const title=prompt("Novo nome do painel:",profile.title);if(!title||!title.trim())return;
  profile.title=title.trim();state.backend.saveSettings(state.settings).then(()=>{closeModal();renderShell();toast("Painel renomeado.");}).catch(e=>toast(e.message||"Erro ao renomear painel.","error"));
}
function duplicateDashboardProfile() {
  const profile=activeDashboardProfile();const title=prompt("Nome da cópia:",`${profile.title} (cópia)`);if(!title||!title.trim())return;
  const copy={id:Utils.uuid(),title:title.trim(),widgets:[...(profile.widgets||[])],widgetSizes:structuredClone(profile.widgetSizes||{})};state.settings.dashboardProfiles.push(copy);state.settings.activeDashboardProfile=copy.id;state.settings.widgets=[...copy.widgets];state.settings.widgetSizes=structuredClone(copy.widgetSizes);persistSettingsAndRender().then(()=>{closeModal();renderShell();toast("Painel duplicado.");});
}
function deleteDashboardProfile() {
  const profile=activeDashboardProfile();const profiles=state.settings.dashboardProfiles||[];if(profiles.length<=1)return toast("Mantenha ao menos um painel.","error");
  if(!confirm(`Excluir o painel “${profile.title}”? Os registros pessoais não serão apagados.`))return;
  state.settings.dashboardProfiles=profiles.filter(x=>x.id!==profile.id);state.settings.activeDashboardProfile=state.settings.dashboardProfiles[0].id;state.settings.widgets=[...state.settings.dashboardProfiles[0].widgets];state.settings.widgetSizes=structuredClone(state.settings.dashboardProfiles[0].widgetSizes||{});persistSettingsAndRender().then(()=>{closeModal();renderShell();toast("Painel removido.");});
}

function renderDashboard() {
  const profile = activeDashboardProfile();
  const tasks = todayTasks(); const projects = moduleRecords("projects").filter(p => p.payload?.status !== "Concluído" && p.payload?.status !== "Arquivado");
  const completed = moduleRecords("tasks").filter(t => t.payload?.status === "Concluída");
  const goals = moduleRecords("goals"); const habits = moduleRecords("habits").filter(h => h.payload?.active !== false);
  return `<div class="page-heading"><div><p class="eyebrow">PAINEL PESSOAL / ${dateOnly().split("-").reverse().join(".")}</p><h1>${E(state.settings.dashboardTitle || "Seu espaço, do seu jeito")}</h1><p class="page-subtitle">${E(profile.title || "Meu painel")} · organize o que merece estar à vista.</p></div><div class="heading-actions"><select id="dashboard-profile" class="dashboard-profile-select" aria-label="Selecionar painel">${state.settings.dashboardProfiles.map(p=>`<option value="${E(p.id)}" ${p.id===profile.id?"selected":""}>${E(p.title)}</option>`).join("")}</select><button class="btn secondary" data-action="create-dashboard-profile">＋ Painel</button><button class="btn secondary" data-action="manage-dashboard-profile">•••</button><button class="btn secondary" data-action="add-widget">＋ Widget</button><button class="btn primary" data-action="quick-create">＋ Criar</button></div></div><div class="metric-row"><div class="metric-card"><span class="metric-label">TAREFAS ABERTAS</span><strong>${tasks.length}</strong><small>${completed.length} concluídas no total</small></div><div class="metric-card"><span class="metric-label">PROJETOS ATIVOS</span><strong>${projects.length}</strong><small>${moduleRecords("projects").length} cadastrados</small></div><div class="metric-card"><span class="metric-label">METAS</span><strong>${goals.length}</strong><small>${goals.filter(g => g.payload?.status === "Concluída").length} concluídas</small></div><div class="metric-card"><span class="metric-label">HÁBITOS ATIVOS</span><strong>${habits.length}</strong><small>${habits.filter(h => (h.payload?.checkins || []).includes(dateOnly())).length} marcados hoje</small></div></div><div class="widget-grid">${profile.widgets.map(id => renderWidget(id)).join("")}</div>`;
}
function renderWidget(id) {
  const sizes = state.settings.widgetSizes || {};
  let body = ""; let title = WIDGETS.find(x => x.id === id)?.title || id;
  if (id === "today") body = `<div class="widget-date">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</div><p class="muted">${todayTasks().filter(t => t.payload?.due_at === dateOnly()).length} tarefas com prazo para hoje.</p><button class="inline-action" data-nav="calendar">Abrir calendário →</button>`;
  if (id === "tasks") body = `<div class="widget-big-number">${todayTasks().length}</div><p class="muted">tarefas ainda abertas</p><div class="mini-list">${todayTasks().slice(0, 3).map(t => `<div><span class="mini-dot"></span>${E(t.title)}</div>`).join("") || `<p class="muted">Tudo em dia por aqui.</p>`}</div><button class="inline-action" data-nav="tasks">Ver tarefas →</button>`;
  if (id === "projects") body = `<div class="mini-list">${moduleRecords("projects").slice(0, 4).map(p => `<div><span class="color-dot" style="--dot:${E(p.payload?.color || "#a855f7")}"></span><span>${E(p.title)}</span>${formatStatus(p.payload?.status)}</div>`).join("") || `<p class="muted">Nenhum projeto cadastrado.</p>`}</div><button class="inline-action" data-nav="projects">Abrir projetos →</button>`;
  if (id === "calendar") {
    const events = moduleRecords("calendar").filter(e => (e.payload?.start_at || "").slice(0, 10) >= dateOnly()).sort((a,b) => String(a.payload.start_at).localeCompare(String(b.payload.start_at))).slice(0, 3);
    body = `<div class="mini-list">${events.map(e => `<div><span class="event-time">${E(Utils.date(e.payload.start_at))}</span><span>${E(e.title)}</span></div>`).join("") || `<p class="muted">Nenhum evento próximo.</p>`}</div><button class="inline-action" data-nav="calendar">Abrir agenda →</button>`;
  }
  if (id === "habits") body = `<div class="mini-list">${moduleRecords("habits").filter(h => h.payload?.active !== false).slice(0, 4).map(h => { const done = (h.payload?.checkins || []).includes(dateOnly()); return `<div><span>${E(h.title)}</span><button class="habit-check ${done ? "done" : ""}" data-action="habit-checkin" data-id="${h.id}">${done ? "✓" : "+"}</button></div>`; }).join("") || `<p class="muted">Cadastre seus hábitos.</p>`}</div><button class="inline-action" data-nav="habits">Ver hábitos →</button>`;
  if (id === "activity") body = `<div class="mini-list">${[...state.records].sort((a,b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 4).map(r => `<div><span class="activity-icon">${E(ENTITY_CONFIG[r.record_type]?.icon || "·")}</span><span>${E(r.title)}</span><small>${E(Utils.date(r.updated_at))}</small></div>`).join("") || `<p class="muted">Sua atividade recente aparecerá aqui.</p>`}</div>`;
  if (id === "goals") body = `<div class="mini-list">${moduleRecords("goals").slice(0, 4).map(g => `<div class="goal-mini"><span>${E(g.title)}</span><div class="progress-track"><i style="width:${Math.max(0,Math.min(100,Number(g.payload?.progress)||0))}%"></i></div><small>${Math.max(0,Math.min(100,Number(g.payload?.progress)||0))}%</small></div>`).join("") || `<p class="muted">Nenhuma meta ainda.</p>`}</div><button class="inline-action" data-nav="goals">Ver metas →</button>`;
  if (id === "finance") {
    const income = moduleRecords("finance").filter(x => x.payload?.transaction_type === "Receita").reduce((s,x) => s + Number(x.payload?.amount || 0), 0);
    const expense = moduleRecords("finance").filter(x => x.payload?.transaction_type !== "Receita").reduce((s,x) => s + Number(x.payload?.amount || 0), 0);
    body = `<div class="finance-widget"><span>Saldo registrado</span><strong>${Utils.money(income - expense)}</strong><small>Entradas ${Utils.money(income)} · Saídas ${Utils.money(expense)}</small></div><button class="inline-action" data-nav="finance">Abrir financeiro →</button>`;
  }
  return `<section class="widget-card" data-widget="${E(id)}" draggable="true" style="${sizes[id]?.width ? `width:${sizes[id].width}px;` : ""}${sizes[id]?.height ? `height:${sizes[id].height}px;` : ""}"><div class="widget-head"><span class="widget-grip">⠿</span><h3>${E(title)}</h3><button class="widget-menu" data-action="remove-widget" data-id="${E(id)}" title="Remover widget">×</button></div><div class="widget-body">${body}</div></section>`;
}
function attachWidgetResize() {
  if (!("ResizeObserver" in window)) return;
  $$("[data-widget]").forEach(node => {
    let timer;
    const observer = new ResizeObserver(entries => {
      clearTimeout(timer); timer = setTimeout(() => {
        const rect = entries[0].contentRect;
        state.settings.widgetSizes = state.settings.widgetSizes || {};
        state.settings.widgetSizes[node.dataset.widget] = { width: Math.round(rect.width), height: Math.round(rect.height) };
        saveActiveDashboardProfile(); state.backend.saveSettings(state.settings).catch(() => {});
      }, 800);
    });
    observer.observe(node);
  });
}


function renderCustomPages() {
  const rows=moduleRecords("pages").filter(r=>!r.payload?.archived);
  const page=rows.find(r=>r.id===state.customPageId);
  if(page){const blocks=page.payload?.blocks||[];const blockMarkup=blocks.map((b,i)=>{
    const title=E(b.title||b.text||`Bloco ${i+1}`);const content=E(b.content||"");let body="";
    if(b.type==="heading")body=`<h2>${title}</h2>`;
    else if(b.type==="checklist")body=`<h3>${title}</h3>${(b.items||[]).map((item,j)=>`<label class="check-row"><input type="checkbox" data-custom-check="${page.id}" data-block="${i}" data-item="${j}" ${item.done?"checked":""}><span>${E(item.text||item)}</span></label>`).join("")}`;
    else if(b.type==="list")body=`<h3>${title}</h3><ul>${(b.items||[]).map(x=>`<li>${E(x.text||x)}</li>`).join("")}</ul>`;
    else if(b.type==="link")body=`<h3>${title}</h3><a href="${E(Utils.safeUrl(b.url)||"#")}" target="_blank" rel="noopener noreferrer">${E(b.label||b.url||"Abrir link")} ↗</a>`;
    else if(b.type==="image")body=`<h3>${title}</h3>${b.url?`<img class="custom-page-image" src="${E(b.url)}" alt="${title}">`:""}<p>${E(b.caption||"")}</p>`;
    else body=`<h3>${title}</h3><div class="markdown-preview">${markdown(b.content||b.text||"")}</div>`;
    return `<section class="custom-content-block"><div class="custom-block-actions"><small>${E(b.type||"texto")}</small><button class="text-button" data-action="move-custom-block" data-page="${page.id}" data-index="${i}" data-dir="up" ${i===0?"disabled":""}>↑</button><button class="text-button" data-action="move-custom-block" data-page="${page.id}" data-index="${i}" data-dir="down" ${i===blocks.length-1?"disabled":""}>↓</button><button class="text-button danger-text" data-action="delete-custom-block" data-page="${page.id}" data-index="${i}">Remover</button></div>${body}</section>`;
  }).join("");
  return `<div class="page-heading"><div><button class="back-link" data-action="close-custom-page">← Páginas</button><p class="eyebrow">FOYGIOS / PÁGINA PERSONALIZADA</p><h1>${E(page.title)}</h1><p class="page-subtitle">${E(page.payload?.description||"")}</p></div><div class="heading-actions"><button class="btn secondary" data-edit-record="${page.id}">Editar página</button><button class="btn primary" data-action="add-custom-block" data-id="${page.id}">＋ Adicionar bloco</button></div></div><div class="custom-page-blocks">${page.payload?.content?`<div class="custom-content-block markdown-preview">${markdown(page.payload.content)}</div>`:""}${blockMarkup||(!page.payload?.content?`<div class="empty-state"><h3>Página vazia</h3><p>Adicione títulos, textos, listas, checklists, imagens e links.</p></div>`:"")}</div>`;
  }
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / ESPAÇO FLEXÍVEL</p><h1>Páginas personalizadas</h1><p class="page-subtitle">Crie áreas independentes com blocos de conteúdo organizados do seu jeito.</p></div><div class="heading-actions"><button class="btn primary" data-action="new-record" data-type="pages">＋ Nova página</button></div></div><div class="records-grid">${rows.map(r=>`<article class="record-card"><div class="record-card-top"><span class="record-kicker">${E(r.payload?.category||"PÁGINA")}</span><span class="status-pill neutral">${(r.payload?.blocks||[]).length} bloco(s)</span></div><h3>${E(r.title)}</h3><p>${E(r.payload?.description||"")}</p><div class="record-actions"><button class="btn secondary small" data-action="open-custom-page" data-id="${r.id}">Abrir página →</button><button class="icon-button" data-edit-record="${r.id}">✎</button><button class="icon-button danger" data-delete-record="${r.id}">×</button></div></article>`).join("")||`<div class="empty-state wide"><h3>Nenhuma página criada</h3><p>Crie uma página e adicione seus próprios blocos.</p></div>`}</div>`;
}
function openCustomBlockForm(id) {
  const row=recordById(id);if(!row)return;
  state.modal={type:"custom-block",pageId:id};
  $("#modal-root").innerHTML=`<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">PÁGINA PERSONALIZADA</p><h2>Adicionar bloco</h2></div><button class="icon-button" data-action="close-modal">×</button></div><form id="custom-block-form"><label>Tipo<select name="type"><option value="text">Texto / Markdown</option><option value="heading">Título</option><option value="list">Lista</option><option value="checklist">Checklist</option><option value="link">Link externo</option><option value="image">Imagem</option></select></label><label>Título<input name="title" placeholder="Título do bloco"></label><label>Conteúdo<textarea name="content" rows="5" placeholder="Texto ou um item por linha"></textarea></label><label>URL (para link/imagem)<input name="url" type="url" placeholder="https://..."></label><label>Texto de exibição / legenda<input name="label"></label><div class="modal-actions"><button class="btn secondary" type="button" data-action="close-modal">Cancelar</button><button class="btn primary" type="submit">Adicionar bloco</button></div></form></section></div>`;
}
async function saveCustomBlock(form) {
  const fd=new FormData(form);const id=state.modal.pageId;const row=recordById(id);if(!row)return;
  const type=String(fd.get("type"));const lines=String(fd.get("content")||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const block={type,title:String(fd.get("title")||"").trim(),content:String(fd.get("content")||"").trim(),url:String(fd.get("url")||"").trim(),label:String(fd.get("label")||"").trim()};
  if(["list","checklist"].includes(type))block.items=lines.map(text=>({text,done:false}));
  if(type==="link"&&!Utils.safeUrl(block.url))return toast("Informe um endereço http(s) válido.","error");
  if(type==="image"&&!/^https?:|^data:image\//i.test(block.url))return toast("Informe uma URL de imagem válida.","error");
  try{await state.backend.saveRecord("pages",row.title,{...row.payload,blocks:[...(row.payload?.blocks||[]),block]},row.id);closeModal();await reloadRecords();renderShell();toast("Bloco adicionado.");}catch(error){toast(error.message||"Não foi possível salvar o bloco.","error");}
}
async function toggleCustomCheck(pageId,blockIndex,itemIndex,checked){const row=recordById(pageId);if(!row)return;const blocks=structuredClone(row.payload?.blocks||[]);const item=blocks[blockIndex]?.items?.[itemIndex];if(!item)return;item.done=checked;try{await state.backend.saveRecord("pages",row.title,{...row.payload,blocks},row.id);await reloadRecords();renderShell();}catch(error){toast(error.message||"Falha ao atualizar checklist.","error");}}

function renderHabitsModule() {
  const rows=moduleRecords("habits").filter(h=>h.payload?.active!==false).sort((a,b)=>a.title.localeCompare(b.title));
  const weekStart=Utils.mondayStart(new Date());const days=Array.from({length:7},(_,i)=>{const d=new Date(weekStart);d.setDate(d.getDate()+i);return dateOnly(d);});
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / CONSISTÊNCIA</p><h1>Hábitos</h1><p class="page-subtitle">Acompanhe sua frequência, marque cada dia e consulte o histórico sem perder registros anteriores.</p></div><div class="heading-actions"><button class="btn primary" data-action="new-record" data-type="habits">＋ Novo hábito</button></div></div><div class="habit-week-board"><div class="habit-week-head"><span>Hábito</span>${days.map(d=>`<span>${new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR",{weekday:"short"})}<small>${d.slice(8,10)}</small></span>`).join("")}</div>${rows.map(row=>`<div class="habit-week-row"><div><strong>${E(row.title)}</strong><small>${E(row.payload?.frequency||"Frequência livre")} · ${(row.payload?.checkins||[]).length} marcações</small></div>${days.map(d=>{const done=(row.payload?.checkins||[]).includes(d);return `<button class="habit-day ${done?"done":""}" data-action="toggle-habit-date" data-id="${row.id}" data-date="${d}" title="${Utils.date(d)}">${done?"✓":"·"}</button>`;}).join("")}<button class="icon-button" data-edit-record="${row.id}" title="Editar hábito">✎</button></div>`).join("")||`<div class="empty-state"><h3>Nenhum hábito ativo</h3><p>Cadastre um hábito para começar seu acompanhamento.</p></div>`}</div><div class="records-grid">${rows.map(row=>recordCard("habits",row)).join("")}</div>`;
}
async function toggleHabitDate(id,key) {
  const row=recordById(id);if(!row)return;const checkins=[...(row.payload?.checkins||[])];const i=checkins.indexOf(key);if(i>=0)checkins.splice(i,1);else checkins.push(key);
  try{await state.backend.saveRecord("habits",row.title,{...row.payload,checkins:checkins.sort()},row.id);await reloadRecords();renderShell();}catch(error){toast(error.message||"Não foi possível registrar o hábito.","error");}
}
function renderTasks() {
  const all = moduleRecords("tasks").filter(r => !r.payload?.archived);
  const now = dateOnly();
  const next = new Date(); next.setDate(next.getDate()+7); const nextKey=dateOnly(next);
  const counts = {
    all: all.length,
    open: all.filter(r=>r.payload?.status!=="Concluída").length,
    today: all.filter(r=>r.payload?.status!=="Concluída" && String(r.payload?.due_at||"").slice(0,10)===now).length,
    week: all.filter(r=>r.payload?.status!=="Concluída" && String(r.payload?.due_at||"").slice(0,10)>=now && String(r.payload?.due_at||"").slice(0,10)<=nextKey).length,
    done: all.filter(r=>r.payload?.status==="Concluída").length
  };
  const modes=[["all","Todas"],["open","Pendentes"],["today","Hoje"],["week","Próximos 7 dias"],["done","Concluídas"]];
  const term=String(state.taskSearch||"").trim().toLowerCase();
  let rows=all.filter(r=>{
    const p=r.payload||{}; const due=String(p.due_at||"").slice(0,10); const done=p.status==="Concluída";
    const pass=state.taskFilter==="all" || (state.taskFilter==="open"&&!done) || (state.taskFilter==="done"&&done) || (state.taskFilter==="today"&&!done&&due===now) || (state.taskFilter==="week"&&!done&&due>=now&&due<=nextKey);
    return pass && (!term || `${r.title} ${JSON.stringify(p)}`.toLowerCase().includes(term));
  }).sort((a,b)=>{
    const ad=String(a.payload?.due_at||"9999-12-31").slice(0,10), bd=String(b.payload?.due_at||"9999-12-31").slice(0,10);
    return ad.localeCompare(bd) || String(b.updated_at).localeCompare(String(a.updated_at));
  });
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / EXECUÇÃO</p><h1>Tarefas & produtividade</h1><p class="page-subtitle">Organize atividades, prazos, prioridades, recorrências e subtarefas sem perder o contexto do projeto.</p></div><div class="heading-actions"><button class="btn secondary" data-nav="archive">Arquivo / ações em massa</button><button class="btn primary" data-action="new-record" data-type="tasks">＋ Nova tarefa</button></div></div><div class="task-filter-bar">${modes.map(([id,label])=>`<button class="filter-chip ${state.taskFilter===id?"active":""}" data-action="task-filter" data-filter="${id}">${label}<span>${counts[id]}</span></button>`).join("")}<label class="small-search"><span>⌕</span><input id="module-search" type="search" placeholder="Filtrar tarefas…" value="${E(state.taskSearch)}"></label></div><div class="records-grid">${rows.map(r=>recordCard("tasks",r)).join("") || `<div class="empty-state wide"><h3>Nenhuma tarefa nesta visualização</h3><p>Altere o filtro ou crie uma nova tarefa.</p></div>`}</div>`;
}
function renderGoals() {
  const rows=moduleRecords("goals").sort((a,b)=>String(a.payload?.due_at||"9999").localeCompare(String(b.payload?.due_at||"9999")));
  const checkins=rows.flatMap(r=>(r.payload?.checkins||[]).map(date=>({id:r.id,title:r.title,date}))).sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,16);
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / DIREÇÃO</p><h1>Metas & objetivos</h1><p class="page-subtitle">Acompanhe o progresso, registre pequenos avanços e mantenha o histórico de check-ins.</p></div><div class="heading-actions"><button class="btn primary" data-action="new-record" data-type="goals">＋ Nova meta</button></div></div><div class="goal-grid">${rows.map(row=>{const p=row.payload||{};const progress=Math.max(0,Math.min(100,Number(p.progress||0)));const checked=(p.checkins||[]).includes(dateOnly());return `<article class="goal-card"><div class="record-card-top"><span class="record-kicker">${E(p.horizon||"Meta")}</span>${formatStatus(p.status||"Em andamento")}</div><h3>${E(row.title)}</h3><p>${E(p.description||"")}</p><div class="goal-progress-head"><span>Progresso</span><strong>${progress}%</strong></div><div class="progress-track"><i style="width:${progress}%"></i></div><div class="goal-card-meta"><span>Prazo: ${E(Utils.date(p.due_at))}</span><span>${(p.checkins||[]).length} check-in(s)</span></div><div class="goal-actions"><button class="btn secondary small" data-action="goal-progress" data-id="${row.id}" data-delta="-5">−5%</button><button class="btn secondary small" data-action="goal-progress" data-id="${row.id}" data-delta="5">+5%</button><button class="btn ${checked?"success":"primary"} small" data-action="goal-checkin" data-id="${row.id}">${checked?"✓ Registrado hoje":"✓ Registrar hoje"}</button><button class="icon-button" data-edit-record="${row.id}" title="Editar meta">✎</button></div></article>`;}).join("")||`<div class="empty-state wide"><h3>Nenhuma meta cadastrada</h3><p>Defina um objetivo para acompanhar sua evolução.</p></div>`}</div><section class="chart-panel goal-history"><div class="panel-heading"><div><p class="eyebrow">HISTÓRICO</p><h2>Check-ins recentes</h2></div><span class="muted">${checkins.length} registros exibidos</span></div>${checkins.map(c=>`<div class="agenda-item"><span>${Utils.date(c.date)}</span><strong>${E(c.title)}</strong><span class="status-pill good">Concluído</span></div>`).join("")||`<p class="muted">Seus check-ins aparecerão aqui.</p>`}</section>`;
}
async function updateGoalProgress(id,delta) {
  const row=recordById(id); if(!row)return; const progress=Math.max(0,Math.min(100,Number(row.payload?.progress||0)+Number(delta||0)));
  try{await state.backend.saveRecord("goals",row.title,{...row.payload,progress,status:progress>=100?"Concluída":(row.payload?.status==="Concluída"?"Em andamento":row.payload?.status)},id);await reloadRecords();renderShell();}
  catch(error){toast(error.message||"Não foi possível atualizar o progresso.","error");}
}
async function checkinGoal(id) {
  const row=recordById(id);if(!row)return;const key=dateOnly();const checkins=[...(row.payload?.checkins||[])];if(!checkins.includes(key))checkins.push(key);
  try{await state.backend.saveRecord("goals",row.title,{...row.payload,checkins:checkins.sort()},id);await reloadRecords();renderShell();toast("Check-in da meta registrado.");}
  catch(error){toast(error.message||"Não foi possível registrar o check-in.","error");}
}

function renderGenericModule(id) {
  const config = ENTITY_CONFIG[id];
  if (!config) return `<div class="empty-state"><h2>Módulo em preparação</h2><p>Este espaço ainda não tem uma estrutura definida.</p></div>`;
  let rows = moduleRecords(id);
  if (state.projectId) rows = rows.filter(r => r.payload?.project_id === state.projectId);
  const term = state.projectSearch.toLowerCase();
  if (term) rows = rows.filter(r => `${r.title} ${JSON.stringify(r.payload)}`.toLowerCase().includes(term));
  const sorted = rows.sort((a,b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const financeSummary = id === "finance" ? financeSummaryMarkup() : "";
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / ${E(id.toUpperCase())}</p><h1>${E(config.plural)}</h1><p class="page-subtitle">${moduleDescription(id)}</p></div><div class="heading-actions"><label class="small-search"><span>⌕</span><input id="module-search" type="search" placeholder="Filtrar registros..." value="${E(state.projectSearch)}"></label><button class="btn primary" data-action="new-record" data-type="${id}">＋ ${config.title}</button></div></div>${financeSummary}<div class="records-grid">${sorted.map(row => recordCard(id, row)).join("") || `<div class="empty-state wide"><div class="empty-orbit">${config.icon}</div><h3>${E(config.empty)}</h3><p>Use o botão acima para criar seu primeiro registro.</p></div>`}</div>`;
}
function moduleDescription(id) {
  const map = { projects: "Desenvolva suas ideias, acompanhe etapas e reúna tudo o que pertence a cada projeto.", tasks: "Uma lista clara do que precisa acontecer, com prioridades e prazos.", journal: "Registros, lembranças e acontecimentos organizados ao longo do tempo.", finance: "Acompanhe entradas, despesas e orçamento com os valores que você registrar.", knowledge: "Notas, referências e conhecimento para encontrar quando precisar.", files: "Seus documentos e anexos, com organização por pastas e etiquetas.", habits: "Acompanhe frequência e consistência sem perder o histórico.", ideas: "Capture ideias rapidamente e desenvolva as que fizerem sentido." };
  return map[id] || "Registros pessoais organizados em um só lugar.";
}
function financeSummaryMarkup() {
  const entries = moduleRecords("finance");
  const income = entries.filter(x => x.payload?.transaction_type === "Receita").reduce((s,x) => s + Number(x.payload?.amount || 0), 0);
  const expense = entries.filter(x => x.payload?.transaction_type !== "Receita").reduce((s,x) => s + Number(x.payload?.amount || 0), 0);
  const month = dateOnly().slice(0, 7);
  const monthRows = entries.filter(x => String(x.payload?.transaction_date || "").startsWith(month));
  const monthTotal = monthRows.reduce((s,x) => s + (x.payload?.transaction_type === "Receita" ? 1 : -1) * Number(x.payload?.amount || 0), 0);
  return `<div class="finance-summary"><div><span>Saldo total registrado</span><strong>${Utils.money(income-expense)}</strong></div><div><span>Receitas</span><strong class="positive">${Utils.money(income)}</strong></div><div><span>Despesas</span><strong class="negative">${Utils.money(expense)}</strong></div><div><span>Saldo do mês</span><strong>${Utils.money(monthTotal)}</strong></div></div>`;
}
function recordCard(type, row) {
  const p = row.payload || {}; const config = ENTITY_CONFIG[type];
  if (type === "projects") {
    const color = p.color || "#9b4dff";
    const image = Utils.safeUrl(p.image || "");
    return `<article class="record-card project-record" style="--record-accent:${E(color)}">${image ? `<img class="project-record-cover" src="${E(image)}" alt="Capa de ${E(row.title)}" loading="lazy">` : ""}<div class="record-card-top"><span class="record-kicker">${E(p.category || "PROJETO")}</span>${formatStatus(p.status || "Planejamento")}</div><h3>${E(row.title)}</h3><p>${E(p.description || "Sem descrição.")}</p><div class="record-meta"><span>${E(p.priority || "Prioridade normal")}</span><span>${p.due_at ? `Até ${E(Utils.date(p.due_at))}` : "Sem prazo"}</span></div><div class="progress-track"><i style="width:${p.status === "Concluído" ? 100 : p.status === "Em andamento" ? 45 : 8}%"></i></div><div class="record-actions"><button class="btn secondary small" data-open-project="${row.id}">Abrir projeto →</button><button class="icon-button" data-edit-record="${row.id}" title="Editar">✎</button><button class="icon-button danger" data-delete-record="${row.id}" title="Excluir">×</button></div></article>`;
  }
  if (type === "tasks") {
    const done = p.status === "Concluída"; const subtasks = Array.isArray(p.subtasks) ? p.subtasks : [];
    return `<article class="record-card task-record ${done ? "is-done" : ""}"><div class="task-main"><button class="task-toggle ${done ? "checked" : ""}" data-action="toggle-task" data-id="${row.id}" title="Marcar como ${done ? "pendente" : "concluída"}">${done ? "✓" : ""}</button><div><h3>${E(row.title)}</h3><p>${E(p.description || "")}</p></div></div>${subtasks.length ? `<div class="subtask-list">${subtasks.slice(0,4).map((item,index)=>`<button class="subtask-item ${item.done ? "done" : ""}" data-action="toggle-subtask" data-id="${row.id}" data-index="${index}"><i>${item.done ? "✓" : ""}</i><span>${E(item.title)}</span></button>`).join("")}${subtasks.length>4?`<small class="muted">+${subtasks.length-4} subtarefa(s)</small>`:""}</div>` : ""}<div class="record-meta"><span>${formatStatus(p.status || "A fazer")}</span><span class="priority-${E((p.priority || "normal").toLowerCase())}">${E(p.priority || "Normal")}</span><span>${p.due_at ? Utils.date(p.due_at) : "Sem prazo"}</span>${subtasks.length?`<span>${subtasks.filter(x=>x.done).length}/${subtasks.length} subtarefas</span>`:""}</div><div class="record-actions"><button class="icon-button" data-edit-record="${row.id}">✎</button><button class="icon-button danger" data-delete-record="${row.id}">×</button></div></article>`;
  }
  if (type === "files" || type === "project_files") {
    const file=p.file||p;
    return `<article class="record-card"><div class="record-card-top"><span class="record-kicker">${E(p.category||"ARQUIVO")}</span><span class="status-pill neutral">${E(file.mime||file.type||"Documento")}</span></div><h3>${E(row.title)}</h3><p>${E(p.description||file.name||"")}</p><div class="record-meta"><span>${E(file.name||"Arquivo")}</span><span>${file.size?`${Math.round(Number(file.size)/1024)} KB`:""}</span></div><div class="record-actions"><button class="btn secondary small" data-action="download-file" data-id="${row.id}">Abrir / baixar</button><button class="icon-button" data-edit-record="${row.id}">✎</button><button class="icon-button danger" data-delete-record="${row.id}">×</button></div></article>`;
  }
  if (type === "templates") {
    return `<article class="record-card"><div class="record-card-top"><span class="record-kicker">${E(p.template_type || "MODELO")}</span><span class="status-pill neutral">Reutilizável</span></div><h3>${E(row.title)}</h3><p>${E(p.description || "")}</p><div class="record-actions"><button class="btn secondary small" data-action="use-template" data-id="${row.id}">Usar modelo →</button><button class="icon-button" data-edit-record="${row.id}">✎</button><button class="icon-button danger" data-delete-record="${row.id}">×</button></div></article>`;
  }
  if (type === "ideas") {
    return `<article class="record-card"><div class="record-card-top"><span class="record-kicker">${E(p.category || "IDEIA")}</span>${formatStatus(p.status || "Nova")}</div><h3>${E(row.title)}</h3><p>${E(p.description || "")}</p><div class="record-actions"><button class="btn secondary small" data-action="idea-to-project" data-id="${row.id}">Transformar em projeto →</button>${p.reference_url ? `<a class="text-button" href="${E(Utils.safeUrl(p.reference_url))}" target="_blank" rel="noopener noreferrer">Abrir link ↗</a>` : ""}<button class="icon-button" data-edit-record="${row.id}">✎</button><button class="icon-button danger" data-delete-record="${row.id}">×</button></div></article>`;
  }
  if (type === "habits") {
    const checked = (p.checkins || []).includes(dateOnly());
    return `<article class="record-card habit-record"><div class="record-card-top"><span class="record-kicker">${E(p.frequency || "Frequência não definida")}</span>${formatStatus(p.active === false ? "Inativo" : "Ativo")}</div><h3>${E(row.title)}</h3><p>${E(p.description || "")}</p><div class="habit-streak"><strong>${(p.checkins || []).length}</strong><span>registros realizados</span></div><div class="record-actions"><button class="btn ${checked ? "secondary" : "primary"} small" data-action="habit-checkin" data-id="${row.id}">${checked ? "✓ Feito hoje" : "＋ Marcar hoje"}</button><button class="icon-button" data-edit-record="${row.id}">✎</button><button class="icon-button danger" data-delete-record="${row.id}">×</button></div></article>`;
  }
  if (type === "materials") {
    const total = Number(p.quantity || 0) * Number(p.unit_price || 0);
    return `<article class="record-card"><div class="record-card-top">${formatStatus(p.status)}</div><h3>${E(row.title)}</h3><p>${E(p.description || "")}</p><div class="record-meta"><span>${E(p.quantity || 0)} × ${Utils.money(p.unit_price)}</span><strong>${Utils.money(total)}</strong></div><div class="record-actions"><button class="icon-button" data-edit-record="${row.id}">✎</button><button class="icon-button danger" data-delete-record="${row.id}">×</button></div></article>`;
  }
  if (type === "files") {
    const file = p.file;
    return `<article class="record-card file-record"><div class="file-symbol">${file?.mime?.startsWith("image/") ? "▧" : "▱"}</div><div class="record-card-top"><span class="record-kicker">${E(p.folder || "Sem pasta")}</span>${formatStatus(file ? "Armazenado" : "Sem arquivo")}</div><h3>${E(row.title)}</h3><p>${E(p.description || file?.name || "")}</p><div class="record-meta"><span>${E(file?.name || "Arquivo não anexado")}</span><span>${file?.size ? `${(file.size/1024).toFixed(0)} KB` : ""}</span></div><div class="record-actions">${file ? `<button class="btn secondary small" data-action="download-file" data-id="${row.id}">↓ Abrir arquivo</button>` : ""}${(p.file_versions||[]).length ? `<button class="text-button" data-action="show-file-versions" data-id="${row.id}">Versões (${p.file_versions.length})</button>` : ""}<button class="icon-button" data-edit-record="${row.id}">✎</button><button class="icon-button danger" data-delete-record="${row.id}">×</button></div></article>`;
  }
  if (type === "knowledge" && p.reference_url) {
    return `<article class="record-card"><div class="record-card-top"><span class="record-kicker">${E(p.folder || "Nota")}</span>${formatStatus("Referência")}</div><h3>${E(row.title)}</h3><div class="markdown-preview">${markdown(p.content || "")}</div><div class="record-meta"><span>${E((p.tags || []).join(" · "))}</span></div><div class="record-actions"><a class="btn secondary small" href="${E(Utils.safeUrl(p.reference_url))}" target="_blank" rel="noopener noreferrer">Abrir referência ↗</a><button class="icon-button" data-edit-record="${row.id}">✎</button><button class="icon-button danger" data-delete-record="${row.id}">×</button></div></article>`;
  }
  const content = p.description || p.content || p.notes || p.highlights || "";
  const date = p.event_date || p.due_at || p.transaction_date || p.desired_at || p.start_at;
  const extra = type === "finance" ? `<strong class="finance-value ${p.transaction_type === "Receita" ? "positive" : "negative"}">${p.transaction_type === "Receita" ? "+" : "−"}${Utils.money(p.amount)}</strong>` : type === "wishlist" ? `<strong>${Utils.money(p.price)}</strong>` : "";
  const attachments = (p.attachments || []).filter(x => x.data_url).slice(0, 3).map(x => `<img class="attachment-thumb" src="${E(x.data_url)}" alt="${E(x.name)}">`).join("");
  return `<article class="record-card"><div class="record-card-top"><span class="record-kicker">${E(p.category || p.kind || p.template_type || type)}</span>${p.status ? formatStatus(p.status) : ""}</div><h3>${E(row.title)}</h3>${content ? `<p>${E(content).slice(0, 260)}${content.length > 260 ? "…" : ""}</p>` : ""}${attachments ? `<div class="attachment-strip">${attachments}</div>` : ""}<div class="record-meta"><span>${date ? E(Utils.date(date)) : "Atualizado"}</span>${extra}</div><div class="record-actions">${p.reference_url ? `<a class="btn secondary small" href="${E(Utils.safeUrl(p.reference_url))}" target="_blank" rel="noopener noreferrer">Abrir link ↗</a>` : ""}<button class="icon-button" data-edit-record="${row.id}" title="Editar">✎</button><button class="icon-button danger" data-delete-record="${row.id}" title="Excluir">×</button></div></article>`;
}


function eventOccursOn(row, key) {
  const p=row.payload||{};const start=String(p.start_at||p.due_at||"").slice(0,10);if(!start)return false;
  if((p.skipped_dates||[]).includes(key))return false;
  if(start===key)return true;
  const recurrence=p.recurrence||p.repeat||"Não se repete";if(!recurrence||recurrence==="Não se repete")return false;
  const a=new Date(`${start}T12:00:00`),b=new Date(`${key}T12:00:00`);if(Number.isNaN(a.getTime())||Number.isNaN(b.getTime())||b<a)return false;
  const diff=Math.round((b-a)/86400000);
  if(recurrence==="Diária"||recurrence==="daily")return true;
  if(recurrence==="Semanal"||recurrence==="weekly")return diff%7===0;
  if(recurrence==="Mensal"||recurrence==="monthly")return a.getDate()===b.getDate();
  if(recurrence==="Anual"||recurrence==="yearly")return a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();
  return false;
}
function upcomingOccurrences(rows, from=dateOnly(), count=8) {
  const result=[];const start=new Date(`${from}T12:00:00`);
  for(let i=0;i<180&&result.length<count;i++){const d=new Date(start);d.setDate(d.getDate()+i);const key=dateOnly(d);for(const row of rows){if(row.record_type==="tasks"){if(String(row.payload?.due_at||"").slice(0,10)===key)result.push({...row,eventDate:key,eventType:"tasks"});}else if(eventOccursOn(row,key))result.push({...row,eventDate:key,eventType:"calendar"});}}
  return result.sort((a,b)=>a.eventDate.localeCompare(b.eventDate)||String(a.payload?.start_at||"").localeCompare(String(b.payload?.start_at||""))).slice(0,count);
}
function renderCalendar() {
  const year = state.month.getFullYear(), month = state.month.getMonth();
  const selectedKey = state.calendarSelectedDate || dateOnly();
  const selected = new Date(`${selectedKey}T12:00:00`);
  const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const eventRows = [...moduleRecords("calendar"), ...moduleRecords("tasks")];
  const forDate = key => eventRows.filter(e => e.record_type === "tasks" ? String(e.payload?.due_at||"").slice(0,10)===key : eventOccursOn(e,key)).map(e=>({...e,eventDate:key,eventType:e.record_type})).sort((a,b)=>String(a.payload?.start_at||a.title).localeCompare(String(b.payload?.start_at||b.title)));
  const dayButton = (d, compact = false) => {
    const key = dateOnly(d); const rows = forDate(key);
    return `<button class="calendar-day ${compact ? "compact-day" : ""} ${key === dateOnly() ? "today" : ""} ${key === selectedKey ? "selected-day" : ""}" data-calendar-date="${key}" title="${Utils.date(key)} · ${rows.length} registro(s)"><span>${d.getDate()}</span><div>${rows.slice(0,3).map(e=>`<i class="calendar-dot ${e.eventType === "tasks" ? "task-dot" : ""}" title="${E(e.title)}"></i>`).join("")}</div>${rows.length && !compact ? `<small>${rows.length}</small>` : ""}</button>`;
  };
  const monthGrid = (y,m,compact=false) => {
    const first = new Date(y,m,1); const offset=(first.getDay()+6)%7; const total=new Date(y,m+1,0).getDate();
    const count=Math.ceil((offset+total)/7)*7;
    return `<div class="calendar-grid ${compact ? "mini-calendar-grid" : ""}">${weekdays.map(d=>`<div class="calendar-weekday">${d}</div>`).join("")}${Array.from({length:count},(_,i)=>{const day=i-offset+1;if(day<1||day>total)return `<span class="calendar-day outside" aria-hidden="true"></span>`;return dayButton(new Date(y,m,day),compact);}).join("")}</div>`;
  };
  let heading = ""; let view = "";
  if (state.calendarView === "month") {
    heading = state.month.toLocaleDateString("pt-BR",{month:"long",year:"numeric"});
    view = monthGrid(year,month);
  } else if (state.calendarView === "week") {
    const monday=Utils.mondayStart(selected);
    const dates=Array.from({length:7},(_,i)=>{const d=new Date(monday);d.setDate(d.getDate()+i);return d;});
    heading = `Semana de ${Utils.date(dateOnly(dates[0]))} a ${Utils.date(dateOnly(dates[6]))}`;
    view = `<div class="calendar-week-view">${dates.map(d=>{const key=dateOnly(d);const rows=forDate(key);return `<section class="calendar-week-column ${key===dateOnly()?"today-column":""}"><button class="calendar-week-date" data-calendar-date="${key}"><strong>${weekdays[(d.getDay()+6)%7]}</strong><span>${d.getDate()}</span><small>${d.toLocaleDateString("pt-BR",{month:"short"})}</small></button><div class="calendar-week-events">${rows.map(r=>`<button class="calendar-event-chip ${r.eventType === "tasks" ? "task-chip" : ""}" data-edit-record="${r.id}"><strong>${E(r.title)}</strong><small>${E(r.eventType === "tasks" ? "Tarefa" : "Evento recorrente")}</small></button>`).join("") || `<span class="muted">—</span>`}</div></section>`;}).join("")}</div>`;
  } else if (state.calendarView === "day") {
    const rows=forDate(selectedKey);
    heading = selected.toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    view = `<div class="calendar-day-view"><div class="day-view-date"><strong>${selected.getDate()}</strong><span>${E(heading)}</span></div><div class="day-view-events">${rows.map(r=>`<article class="agenda-item"><span>${r.payload?.start_at ? E(new Date(r.payload.start_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})) : "Dia todo"}</span><strong>${E(r.title)}</strong>${formatStatus(r.payload?.status || (r.eventType === "tasks" ? "Tarefa" : "Agendado"))}<button class="text-button" data-edit-record="${r.id}">Abrir</button>${r.eventType === "calendar" && String(r.payload?.start_at||"").slice(0,10)!==selectedKey ? `<button class="text-button" data-action="skip-event-date" data-id="${r.id}" data-date="${selectedKey}">Ignorar nesta data</button>` : ""}</article>`).join("") || `<div class="empty-state"><h3>Nenhum compromisso neste dia</h3><p>Use “Novo evento” ou selecione uma data no calendário.</p></div>`}</div></div>`;
  } else {
    heading = String(year);
    view = `<div class="calendar-year-grid">${Array.from({length:12},(_,m)=>`<section class="calendar-month-mini"><h3>${new Date(year,m,1).toLocaleDateString("pt-BR",{month:"long"})}</h3>${monthGrid(year,m,true)}</section>`).join("")}</div>`;
  }
  const upcoming = upcomingOccurrences(eventRows,dateOnly(),8);
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / PLANEJAMENTO</p><h1>Calendário</h1><p class="page-subtitle">Visualização mensal, semanal, diária e anual, com semanas iniciando na segunda-feira.</p></div><div class="heading-actions"><button class="btn primary" data-action="new-record" data-type="calendar">＋ Evento</button></div></div><section class="calendar-panel"><div class="calendar-toolbar"><button class="icon-button" data-action="calendar-prev" aria-label="Anterior">←</button><h2>${E(heading.charAt(0).toUpperCase()+heading.slice(1))}</h2><button class="icon-button" data-action="calendar-next" aria-label="Próximo">→</button><button class="btn secondary small" data-action="calendar-today">Hoje</button><label class="calendar-view-select"><span>Visualização</span><select id="calendar-view"><option value="month" ${state.calendarView==="month"?"selected":""}>Mês</option><option value="week" ${state.calendarView==="week"?"selected":""}>Semana</option><option value="day" ${state.calendarView==="day"?"selected":""}>Dia</option><option value="year" ${state.calendarView==="year"?"selected":""}>Ano</option></select></label><div class="calendar-legend"><span><i></i> Evento</span><span><i class="task-dot"></i> Tarefa</span></div></div>${view}</section><section class="calendar-agenda"><h3>Próximos compromissos</h3>${upcoming.map(e=>`<div class="agenda-item"><span>${E(Utils.date(e.eventDate))}</span><strong>${E(e.title)}</strong>${formatStatus(e.payload?.status || (e.eventType === "tasks" ? "Tarefa" : "Agendado"))}<button class="text-button" data-edit-record="${e.id}">Abrir</button></div>`).join("") || `<p class="muted">Nada agendado para os próximos dias.</p>`}</section>`;
}

function renderProjectDetail() {
  const project = recordById(state.projectId);
  if (!project) return `<div class="empty-state"><h2>Projeto não encontrado</h2><button class="btn secondary" data-nav="projects">Voltar aos projetos</button></div>`;
  const p = project.payload || {}; const linked = type => state.records.filter(r => r.record_type === type && r.payload?.project_id === project.id);
  const tasks = linked("tasks"); const materials = linked("materials"); const docs = linked("project_docs"); const memories = linked("memories"); const links = linked("project_links");
  const logs = linked("project_logs"), milestones = linked("project_milestones"), versions = linked("project_versions"), decisions = linked("project_decisions"), issues = linked("project_issues"), files = linked("project_files"), timeEntries = linked("project_time_entries");
  const tabs = [["overview","Visão geral"],["tasks","Tarefas"],["schedule","Cronograma"],["milestones","Etapas"],["materials","Materiais e custos"],["timeline","Memórias"],["journal","Diário"],["docs","Documentação"],["decisions","Decisões"],["issues","Problemas"],["versions","Versões"],["files","Arquivos"],["time","Tempo"],["links","Links"]];
  let tabBody = "";
  if (state.projectTab === "overview") {
    const elapsed = p.timer_started_at ? Math.max(0, Math.floor((Date.now() - new Date(p.timer_started_at).getTime()) / 1000)) : 0;
    const seconds = Number(p.total_seconds || 0) + elapsed;
    const duration = `${Math.floor(seconds/3600)}h ${Math.floor((seconds%3600)/60)}min`;
    tabBody = `<div class="project-overview-grid"><section class="detail-panel"><p class="eyebrow">DESCRIÇÃO</p><p>${E(p.description || "Sem descrição adicionada.")}</p><div class="detail-fields"><div><small>Categoria</small><strong>${E(p.category || "—")}</strong></div><div><small>Status</small><strong>${E(p.status || "Planejamento")}</strong></div><div><small>Prioridade</small><strong>${E(p.priority || "Normal")}</strong></div><div><small>Início</small><strong>${E(Utils.date(p.start_at))}</strong></div><div><small>Previsão</small><strong>${E(Utils.date(p.due_at))}</strong></div><div><small>Tempo dedicado</small><strong>${E(duration)}</strong></div></div><div class="timer-controls">${p.timer_started_at ? `<span class="status-pill good">Cronômetro iniciado ${Utils.datetime(p.timer_started_at)}</span><button class="btn secondary small" data-action="stop-project-timer" data-id="${project.id}">■ Parar e salvar tempo</button>` : `<button class="btn secondary small" data-action="start-project-timer" data-id="${project.id}">▶ Iniciar cronômetro</button>`}</div></section><section class="detail-panel"><p class="eyebrow">OBJETIVOS E ETAPAS</p><p>${E(p.goals || "Nenhum objetivo descrito.")}</p><div class="tech-tags">${(p.technologies || []).map(t => `<span>${E(t)}</span>`).join("")}</div></section><section class="detail-panel"><p class="eyebrow">RESUMO DO PROJETO</p><div class="detail-counts"><div><strong>${tasks.length}</strong><span>Tarefas</span></div><div><strong>${materials.length}</strong><span>Materiais</span></div><div><strong>${docs.length}</strong><span>Documentos</span></div><div><strong>${memories.length}</strong><span>Memórias</span></div><div><strong>${milestones.length}</strong><span>Etapas</span></div></div></section><section class="detail-panel"><p class="eyebrow">ETAPAS / MARCOS</p><div class="mini-list">${milestones.slice().sort((a,b)=>Number(a.payload?.order||0)-Number(b.payload?.order||0)).map(m=>`<div><span>${E(m.title)}</span>${formatStatus(m.payload?.status||"Não iniciada")}</div>`).join("") || `<p class="muted">Nenhuma etapa cadastrada.</p>`}</div><button class="inline-action" data-project-tab="milestones">Gerenciar etapas →</button></section></div>`;
  }
  if (state.projectTab === "tasks") tabBody = `<div class="detail-toolbar"><p>As tarefas criadas aqui permanecem nesta página após salvar ou concluir.</p><button class="btn primary" data-action="new-record" data-type="tasks" data-project="${project.id}">＋ Tarefa</button></div><div class="records-grid">${tasks.map(t => recordCard("tasks", t)).join("") || `<div class="empty-state wide"><h3>Nenhuma tarefa vinculada</h3><p>Crie uma tarefa para este projeto.</p></div>`}</div>`;
  if (state.projectTab === "schedule") {
    const scheduled = tasks.filter(t => t.payload?.start_at || t.payload?.due_at).sort((a,b)=>String(a.payload?.start_at || a.payload?.due_at).localeCompare(String(b.payload?.start_at || b.payload?.due_at)));
    const dated = scheduled.map(t=>({ row:t, start:new Date(`${String(t.payload?.start_at || t.payload?.due_at).slice(0,10)}T12:00:00`), end:new Date(`${String(t.payload?.due_at || t.payload?.start_at).slice(0,10)}T12:00:00`) }));
    const min = dated.length ? Math.min(...dated.map(x=>x.start.getTime())) : 0; const max = dated.length ? Math.max(...dated.map(x=>x.end.getTime())) : 0; const span = Math.max(1, max-min+86400000);
    tabBody = `<div class="detail-toolbar"><p>Visualização cronológica das tarefas com datas. Ajuste início e prazo na edição da tarefa.</p><button class="btn primary" data-action="new-record" data-type="tasks" data-project="${project.id}">＋ Tarefa</button></div><div class="gantt-list">${dated.map(({row,start,end})=>{const left=Math.max(0,(start.getTime()-min)/span*100);const width=Math.max(2,((end.getTime()-start.getTime()+86400000)/span)*100);return `<div class="gantt-row"><div class="gantt-label"><strong>${E(row.title)}</strong><small>${Utils.date(row.payload?.start_at || row.payload?.due_at)} → ${Utils.date(row.payload?.due_at || row.payload?.start_at)}</small></div><div class="gantt-track"><i style="left:${left}%;width:${Math.min(100-left,width)}%"></i></div><button class="icon-button" data-edit-record="${row.id}">✎</button></div>`;}).join("") || `<div class="empty-state"><h3>Sem tarefas com datas</h3><p>Adicione início e prazo às tarefas para montar o cronograma.</p></div>`}</div>`;
  }
  if (state.projectTab === "materials") {
    const groups = ["A comprar", "Comprado", "Em utilização"];
    const sums = Object.fromEntries(groups.map(g => [g, materials.filter(m => (m.payload?.status || "A comprar") === g).reduce((s,m) => s + Number(m.payload?.quantity || 0) * Number(m.payload?.unit_price || 0), 0)]));
    const total = Object.values(sums).reduce((a,b) => a+b, 0);
    tabBody = `<div class="cost-summary">${groups.map(g => `<div><span>${E(g)}</span><strong>${Utils.money(sums[g])}</strong></div>`).join("")}<div class="total"><span>Total geral</span><strong>${Utils.money(total)}</strong></div></div><div class="detail-toolbar"><p>Os totais são recalculados a partir de quantidade × valor unitário.</p><button class="btn primary" data-action="new-record" data-type="materials" data-project="${project.id}">＋ Material</button></div><div class="records-grid">${materials.map(m => recordCard("materials", m)).join("") || `<div class="empty-state wide"><h3>Nenhum material cadastrado</h3></div>`}</div>`;
  }
  if (state.projectTab === "timeline") tabBody = `<div class="detail-toolbar"><p>Marcos, acontecimentos e imagens do desenvolvimento.</p><button class="btn primary" data-action="new-record" data-type="memories" data-project="${project.id}">＋ Memória</button></div><div class="timeline">${memories.sort((a,b) => String(b.payload?.event_date || "").localeCompare(String(a.payload?.event_date || ""))).map(m => `<article class="timeline-entry"><div class="timeline-point"></div><small>${E(Utils.date(m.payload?.event_date || m.created_at))}</small><h3>${E(m.title)}</h3><p>${E(m.payload?.description || "")}</p><div class="record-actions"><button class="icon-button" data-edit-record="${m.id}">✎</button><button class="icon-button danger" data-delete-record="${m.id}">×</button></div></article>`).join("") || `<div class="empty-state"><h3>O histórico começa aqui</h3></div>`}</div>`;
  if (state.projectTab === "docs") tabBody = `<div class="detail-toolbar"><p>Documentação técnica, decisões, problemas e soluções.</p><button class="btn primary" data-action="new-record" data-type="project_docs" data-project="${project.id}">＋ Documento</button></div><div class="records-grid">${docs.map(d => `<article class="record-card"><div class="record-card-top"><span class="record-kicker">${E(d.payload?.category || "DOCUMENTO")}</span></div><h3>${E(d.title)}</h3><div class="markdown-preview">${markdown(d.payload?.content || "")}</div><div class="record-actions"><button class="icon-button" data-edit-record="${d.id}">✎</button><button class="icon-button danger" data-delete-record="${d.id}">×</button></div></article>`).join("") || `<div class="empty-state wide"><h3>Nenhuma documentação ainda</h3></div>`}</div>`;
  if (state.projectTab === "links") tabBody = `<div class="detail-toolbar"><p>Links externos são abertos em uma nova guia, com proteção contra acesso ao contexto da página.</p><button class="btn primary" data-action="new-record" data-type="project_links" data-project="${project.id}">＋ Link</button></div><div class="link-list">${links.map(l => { const bold = l.payload?.bold_words || []; const title = String(l.title).split(/(\s+)/).map(part => bold.some(w => w.toLowerCase() === part.toLowerCase()) ? `<strong>${E(part)}</strong>` : E(part)).join(""); return `<div class="project-link-row"><a style="--link-accent:${E(l.payload?.color || "var(--accent)")}" href="${E(Utils.safeUrl(l.payload?.url))}" target="_blank" rel="noopener noreferrer"><span>${title}</span> ↗</a><div><button class="icon-button" data-edit-record="${l.id}">✎</button><button class="icon-button danger" data-delete-record="${l.id}">×</button></div></div>`; }).join("") || `<div class="empty-state"><h3>Nenhum link adicionado</h3></div>`}</div>`;
  if (state.projectTab === "milestones") tabBody = `<div class="detail-toolbar"><p>Etapas acompanháveis, sem duplicar o projeto quando ele atravessa anos.</p><button class="btn primary" data-action="new-record" data-type="project_milestones" data-project="${project.id}">＋ Etapa</button></div><div class="records-grid">${milestones.sort((a,b)=>Number(a.payload?.order||0)-Number(b.payload?.order||0)).map(m=>recordCard("project_milestones",m)).join("") || `<div class="empty-state wide"><h3>Nenhuma etapa registrada</h3><p>Adicione marcos para acompanhar o avanço.</p></div>`}</div>`;
  if (state.projectTab === "journal") tabBody = `<div class="detail-toolbar"><p>Diário de desenvolvimento, aprendizados e atualizações do projeto.</p><button class="btn primary" data-action="new-record" data-type="project_logs" data-project="${project.id}">＋ Registrar atualização</button></div><div class="timeline">${logs.sort((a,b)=>String(b.payload?.event_date||b.created_at).localeCompare(String(a.payload?.event_date||a.created_at))).map(m=>`<article class="timeline-entry"><div class="timeline-point"></div><small>${E(Utils.date(m.payload?.event_date||m.created_at))}</small><h3>${E(m.title)}</h3><p>${E(m.payload?.description||"")}</p><div class="record-actions"><button class="icon-button" data-edit-record="${m.id}">✎</button><button class="icon-button danger" data-delete-record="${m.id}">×</button></div></article>`).join("") || `<div class="empty-state"><h3>Diário vazio</h3><p>Registre avanços, dificuldades e aprendizados.</p></div>`}</div>`;
  if (state.projectTab === "decisions") tabBody = `<div class="detail-toolbar"><p>Guarde decisões e seus motivos para consultar futuramente.</p><button class="btn primary" data-action="new-record" data-type="project_decisions" data-project="${project.id}">＋ Decisão</button></div><div class="records-grid">${decisions.map(r=>recordCard("project_decisions",r)).join("") || `<div class="empty-state wide"><h3>Nenhuma decisão registrada</h3></div>`}</div>`;
  if (state.projectTab === "issues") tabBody = `<div class="detail-toolbar"><p>Problemas, hipóteses, investigações e soluções.</p><button class="btn primary" data-action="new-record" data-type="project_issues" data-project="${project.id}">＋ Problema</button></div><div class="records-grid">${issues.map(r=>recordCard("project_issues",r)).join("") || `<div class="empty-state wide"><h3>Nenhum problema registrado</h3></div>`}</div>`;
  if (state.projectTab === "versions") tabBody = `<div class="detail-toolbar"><p>Registre releases e alterações importantes do projeto.</p><button class="btn primary" data-action="new-record" data-type="project_versions" data-project="${project.id}">＋ Versão</button></div><div class="records-grid">${versions.sort((a,b)=>String(b.payload?.release_date||b.created_at).localeCompare(String(a.payload?.release_date||a.created_at))).map(r=>recordCard("project_versions",r)).join("") || `<div class="empty-state wide"><h3>Nenhuma versão registrada</h3></div>`}</div>`;
  if (state.projectTab === "files") tabBody = `<div class="detail-toolbar"><p>Arquivos originais associados ao projeto. Remover o vínculo não apaga cópias compartilhadas.</p><button class="btn primary" data-action="new-record" data-type="project_files" data-project="${project.id}">＋ Arquivo</button></div><div class="records-grid">${files.map(r=>recordCard("project_files",r)).join("") || `<div class="empty-state wide"><h3>Nenhum arquivo anexado</h3></div>`}</div>`;
  if (state.projectTab === "time") tabBody = `<div class="detail-toolbar"><p>Tempo automático acumulado e sessões lançadas manualmente.</p><button class="btn primary" data-action="new-record" data-type="project_time_entries" data-project="${project.id}">＋ Registrar tempo</button></div><div class="metric-row"><div class="metric-card"><span class="metric-label">TOTAL REGISTRADO</span><strong>${Math.floor(Number(p.total_seconds||0)/3600)}h ${Math.floor((Number(p.total_seconds||0)%3600)/60)}m</strong><small>Tempo do cronômetro</small></div><div class="metric-card"><span class="metric-label">SESSÕES MANUAIS</span><strong>${timeEntries.length}</strong><small>Registros independentes</small></div></div><div class="records-grid">${timeEntries.map(r=>recordCard("project_time_entries",r)).join("") || `<div class="empty-state wide"><h3>Nenhuma sessão manual</h3></div>`}</div>`;
  return `<div class="project-detail-heading"><button class="back-link" data-nav="projects">← Todos os projetos</button><div class="project-detail-title">${Utils.safeUrl(p.image) ? `<img class="project-detail-cover" src="${E(Utils.safeUrl(p.image))}" alt="Capa de ${E(project.title)}">` : `<div class="project-color-large" style="--record-accent:${E(p.color || "#a855f7")}"></div>`}<div><p class="eyebrow">PROJETO / ${E(p.category || "GERAL")}</p><h1>${E(project.title)}</h1><p>${E(p.description || "")}</p></div></div><div class="heading-actions"><button class="btn secondary" data-edit-record="${project.id}">Editar projeto</button><button class="btn secondary" data-action="export-project" data-id="${project.id}">Exportar ZIP</button><button class="btn danger-outline" data-action="delete-project" data-id="${project.id}">Excluir</button></div></div><nav class="detail-tabs">${tabs.map(([id,label]) => `<button class="${state.projectTab === id ? "active" : ""}" data-project-tab="${id}">${label}</button>`).join("")}</nav><div class="project-tab-content">${tabBody}</div>`;
}

function renderStats() {
  const tasks = moduleRecords("tasks"); const projects = moduleRecords("projects"); const completed = tasks.filter(t => t.payload?.status === "Concluída");
  const year = new Date().getFullYear(); const days = 365 + (new Date(year,1,29).getMonth() === 1 ? 1 : 0); const first = new Date(year,0,1);
  const activity = Array.from({ length: days }, (_, i) => { const d = new Date(year,0,1+i); const key = dateOnly(d); const count = state.records.filter(r => dateOnly(new Date(r.created_at)) === key).length; return { key, count, d }; });
  const max = Math.max(1, ...activity.map(x => x.count));
  const income = moduleRecords("finance").filter(x => x.payload?.transaction_type === "Receita").reduce((s,x) => s+Number(x.payload?.amount||0),0);
  const expense = moduleRecords("finance").filter(x => x.payload?.transaction_type !== "Receita").reduce((s,x) => s+Number(x.payload?.amount||0),0);
  const monthNames = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
  const monthly = monthNames.map((m,i) => ({ month:m, count: completed.filter(t => String(t.updated_at).slice(5,7) === String(i+1).padStart(2,"0") && String(t.updated_at).slice(0,4) === String(year)).length }));
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / VISÃO HISTÓRICA</p><h1>Estatísticas</h1><p class="page-subtitle">Indicadores calculados a partir dos seus registros.</p></div><div class="heading-actions"><button class="btn secondary" data-action="export-retrospective">Exportar retrospectiva PDF</button></div></div><div class="metric-row"><div class="metric-card"><span class="metric-label">TAREFAS CONCLUÍDAS</span><strong>${completed.length}</strong><small>de ${tasks.length} tarefas</small></div><div class="metric-card"><span class="metric-label">PROJETOS</span><strong>${projects.length}</strong><small>${projects.filter(p=>p.payload?.status === "Em andamento").length} em andamento</small></div><div class="metric-card"><span class="metric-label">METAS CONCLUÍDAS</span><strong>${moduleRecords("goals").filter(x=>x.payload?.status === "Concluída").length}</strong><small>de ${moduleRecords("goals").length} metas</small></div><div class="metric-card"><span class="metric-label">SALDO REGISTRADO</span><strong>${Utils.money(income-expense)}</strong><small>não inclui contas bancárias</small></div></div><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">${year}</p><h2>Mapa de atividade</h2></div><span class="muted">Cada quadrado representa um dia com registros.</span></div><div class="heatmap">${activity.map(d => `<button class="heat-cell heat-${d.count === 0 ? 0 : Math.min(4, Math.ceil(d.count/max*4))}" title="${Utils.date(d.key)} · ${d.count} registro(s)" data-heat-date="${d.key}"></button>`).join("")}</div><div class="heat-legend"><span>Menos</span>${[0,1,2,3,4].map(n=>`<i class="heat-cell heat-${n}"></i>`).join("")}<span>Mais</span></div></section><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">TAREFAS / ${year}</p><h2>Conclusões por mês</h2></div></div><div class="bar-chart">${monthly.map(m=>`<div class="bar-column"><div class="bar-value">${m.count}</div><div class="bar-track"><i style="height:${Math.max(3, (m.count/Math.max(1,...monthly.map(x=>x.count)))*100)}%"></i></div><small>${m.month}</small></div>`).join("")}</div></section><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">FINANCEIRO</p><h2>Movimentação registrada</h2></div></div><div class="finance-summary"><div><span>Receitas</span><strong class="positive">${Utils.money(income)}</strong></div><div><span>Despesas</span><strong class="negative">${Utils.money(expense)}</strong></div><div><span>Saldo</span><strong>${Utils.money(income-expense)}</strong></div></div></section>`;
}

function renderReviews() {
  const rows = moduleRecords("reviews").sort((a,b)=>String(b.payload?.week_start||"").localeCompare(String(a.payload?.week_start||"")));
  const currentStart=dateOnly(Utils.mondayStart());
  const current=rows.find(r=>String(r.payload?.week_start||"").slice(0,10)===currentStart);
  const range=(row)=>{const start=String(row.payload?.week_start||"").slice(0,10);if(!start)return "Semana sem data";const end=new Date(`${start}T12:00:00`);end.setDate(end.getDate()+6);return `${Utils.date(start)} – ${Utils.date(dateOnly(end))}`;};
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / REFLEXÃO</p><h1>Revisões semanais</h1><p class="page-subtitle">Reúna as métricas automáticas e registre o que foi bom, os desafios e suas prioridades para a próxima semana.</p></div><div class="heading-actions"><button class="btn secondary" data-action="edit-weekly-review" data-id="${current?.id||""}">✎ Registrar reflexão</button><button class="btn primary" data-action="generate-review">＋ Gerar / atualizar revisão</button></div></div><div class="records-grid">${rows.map(r=>{const p=r.payload||{};return `<article class="record-card review-card"><div class="record-card-top"><span class="record-kicker">REVISÃO SEMANAL</span><span class="status-pill neutral">${E(range(r))}</span></div><h3>${E(r.title)}</h3><p>${E(p.highlights||p.content||p.description||"Sem observações registradas.")}</p><div class="review-metrics"><span>${Number(p.metrics?.completed||0)} tarefas concluídas</span><span>${Number(p.metrics?.habitChecks||0)} check-ins</span><span>${Number(p.metrics?.projects||0)} projetos atualizados</span></div>${p.challenges?`<p><strong>Desafios:</strong> ${E(p.challenges)}</p>`:""}${p.next_week?`<p><strong>Próxima semana:</strong> ${E(p.next_week)}</p>`:""}<div class="record-actions"><button class="btn secondary small" data-action="edit-weekly-review" data-id="${r.id}">Editar reflexão</button><button class="btn secondary small" data-action="export-weekly-review" data-id="${r.id}">Exportar .TXT</button></div></article>`;}).join("") || `<div class="empty-state wide"><h3>Nenhuma revisão salva</h3><p>Gere a revisão da semana para reunir tarefas, projetos e hábitos. Depois, registre sua reflexão pessoal.</p></div>`}</div>`;
}
function openWeeklyReviewEditor(id="") {
  const row=id?recordById(id):null;const start=row?.payload?.week_start||dateOnly(Utils.mondayStart());
  let end=new Date(`${String(start).slice(0,10)}T12:00:00`);end.setDate(end.getDate()+6);
  const p=row?.payload||{};
  state.modal={type:"weekly-review",id:row?.id||null,weekStart:String(start).slice(0,10)};
  $("#modal-root").innerHTML=`<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">REVISÃO SEMANAL</p><h2>Reflexão da semana</h2><p class="muted">${Utils.date(start)} – ${Utils.date(dateOnly(end))}</p></div><button class="icon-button" data-action="close-modal">×</button></div><form id="weekly-review-form"><div class="form-grid"><label class="span-2">O que foi bom nesta semana?<textarea name="highlights" rows="4" placeholder="Conquistas, avanços e momentos importantes…">${E(p.highlights||"")}</textarea></label><label class="span-2">O que foi difícil ou pode melhorar?<textarea name="challenges" rows="4" placeholder="Dificuldades, obstáculos e aprendizados…">${E(p.challenges||"")}</textarea></label><label class="span-2">O que quero priorizar na próxima semana?<textarea name="next_week" rows="4" placeholder="Até três prioridades principais…">${E(p.next_week||p.nextWeek||"")}</textarea></label></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancelar</button><button type="submit" class="btn primary">Salvar reflexão</button></div></form></section></div>`;
}
async function saveWeeklyReviewEditor(form) {
  const fd=new FormData(form);const id=state.modal?.id||null;const existing=id?recordById(id):moduleRecords("reviews").find(r=>r.payload?.week_start===state.modal?.weekStart);
  const start=state.modal?.weekStart||dateOnly(Utils.mondayStart());
  const summary=existing?.payload?.content||"A revisão automática pode ser atualizada pelo botão Gerar / atualizar revisão.";
  const payload={...(existing?.payload||{}),week_start:start,content:summary,highlights:String(fd.get("highlights")||""),challenges:String(fd.get("challenges")||""),next_week:String(fd.get("next_week")||"")};
  try{const saved=await state.backend.saveRecord("reviews",`Revisão ${start}`,payload,existing?.id||null);closeModal();await reloadRecords();renderShell();toast("Reflexão semanal salva.");}
  catch(error){toast(error.message||"Não foi possível salvar a revisão.","error");}
}
function exportWeeklyReview(id="") {
  const row=id?recordById(id):moduleRecords("reviews").find(r=>r.payload?.week_start===dateOnly(Utils.mondayStart()));
  if(!row)return toast("Gere uma revisão antes de exportar.","error");
  const p=row.payload||{};const start=String(p.week_start||"").slice(0,10);const end=new Date(`${start}T12:00:00`);end.setDate(end.getDate()+6);
  const body=[`FOYGIOS — REVISÃO SEMANAL`,`Semana de ${Utils.date(start)} a ${Utils.date(dateOnly(end))}`,"",p.content||p.description||"", "", "O QUE FOI BOM",p.highlights||"—","", "O QUE FOI DIFÍCIL",p.challenges||"—","", "PRÓXIMA SEMANA",p.next_week||"—"].join("\n");
  downloadBlob(new Blob([body],{type:"text/plain;charset=utf-8"}),`foygios-revisao-${start||"semanal"}.txt`);
}

function renderConnections() {
  const projects = moduleRecords("projects");
  const linkedIds = new Set();
  const groups = projects.map(project => {
    const related = state.records.filter(r=>r.payload?.project_id === project.id);
    related.forEach(r=>linkedIds.add(r.id));
    return { project, related };
  });
  const loose = state.records.filter(r=>!linkedIds.has(r.id) && !["projects","reviews","cycles"].includes(r.record_type));
  const byTag = new Map();
  for (const row of loose) for (const tag of row.payload?.tags || []) { if(!byTag.has(tag)) byTag.set(tag,[]); byTag.get(tag).push(row); }
  const clusters = [...byTag.entries()].filter(([,rows])=>rows.length>1).slice(0,12);
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / RELACIONAMENTOS</p><h1>Mapa de conexões</h1><p class="page-subtitle">Relações calculadas a partir dos vínculos entre projetos, tarefas, documentos e tags.</p></div></div><div class="connection-map"><div class="connection-intro"><span class="connection-node central">F</span><div><strong>Seu espaço de conhecimento</strong><small>${state.records.length} registros · ${projects.length} projetos</small></div></div>${groups.map(({project,related})=>`<section class="connection-group"><div class="connection-branch"></div><button class="connection-project" data-open-project="${project.id}"><i style="--record-accent:${E(project.payload?.color||"#a855f7")}"></i><span><strong>${E(project.title)}</strong><small>Projeto · ${related.length} vínculo(s)</small></span><b>→</b></button><div class="connection-children">${related.map(r=>`<button class="connection-child" data-action="open-related-record" data-id="${r.id}"><span>${E(ENTITY_CONFIG[r.record_type]?.icon||"·")}</span><strong>${E(r.title)}</strong><small>${E(labelFor(r.record_type))}</small></button>`).join("") || `<span class="muted">Sem registros vinculados</span>`}</div></section>`).join("") || `<div class="empty-state"><h3>Crie um projeto para começar a conectar informações</h3></div>`}${clusters.length ? `<section class="tag-clusters"><p class="eyebrow">CONEXÕES POR TAG</p><h2>Assuntos em comum</h2>${clusters.map(([tag,rows])=>`<div class="tag-cluster"><span>#${E(tag)}</span><div>${rows.map(r=>`<span>${E(r.title)}</span>`).join("")}</div></div>`).join("")}</section>` : ""}</div>`;
}
function renderHistory() {
  const logs = state.auditLogs || [];
  const label = action => ({created:"Criado",updated:"Atualizado",deleted:"Enviado para a lixeira",restored:"Restaurado",permanently_deleted:"Excluído definitivamente"}[action] || action || "Atividade");
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / AUDITORIA</p><h1>Histórico global</h1><p class="page-subtitle">Registro cronológico de criações, edições e exclusões. No Supabase, esta trilha é gerada por trigger no banco.</p></div></div><div class="history-list">${logs.map(log=>`<article class="history-entry"><div class="history-mark">${log.action === "deleted" ? "×" : log.action === "created" ? "+" : "✎"}</div><div><strong>${E(label(log.action))} · ${E(log.entity_type || log.record_type || "registro")}</strong><p>${E(log.snapshot?.title || log.title || "Alteração registrada")}</p><small>${Utils.datetime(log.created_at || log.at)}</small></div></article>`).join("") || `<div class="empty-state"><h3>Nenhuma atividade registrada ainda</h3></div>`}</div>`;
}
function renderTrash() {
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / RECUPERAÇÃO</p><h1>Lixeira</h1><p class="page-subtitle">Itens removidos ficam recuperáveis. A exclusão definitiva é uma ação separada.</p></div></div><div class="records-grid">${(state.trash||[]).map(row=>`<article class="record-card"><div class="record-card-top"><span class="record-kicker">${E(labelFor(row.record_type))}</span><span class="status-pill warn">Na lixeira</span></div><h3>${E(row.title)}</h3><p>Removido em ${Utils.datetime(row.deleted_at)}. O conteúdo e os anexos permanecem preservados.</p><div class="record-actions"><button class="btn secondary small" data-action="restore-record" data-id="${row.id}">↶ Restaurar</button><button class="icon-button danger" data-action="permanent-delete-record" data-id="${row.id}" title="Excluir definitivamente">×</button></div></article>`).join("") || `<div class="empty-state wide"><div class="empty-orbit">♲</div><h3>A lixeira está vazia</h3><p>Quando você remover um registro, ele poderá ser restaurado por aqui.</p></div>`}</div>`;
}

function renderCycles() {
  const recordYears = state.records.flatMap(r => [r.created_at, r.payload?.event_date, r.payload?.due_at, r.payload?.transaction_date, r.payload?.start_at].map(v => Number(String(v || "").slice(0,4)))).filter(y => Number.isInteger(y) && y >= 1900 && y <= 3000);
  const projectYears = moduleRecords("projects").flatMap(r=>[r.payload?.year,...(r.payload?.years||[])].map(Number));
  const years = [...new Set([new Date().getFullYear(), ...recordYears, ...projectYears, ...moduleRecords("cycles").map(r=>Number(r.payload?.year)).filter(Number.isFinite), ...moduleRecords("year_snapshots").map(r=>Number(r.payload?.year)).filter(Number.isFinite)])].filter(y=>Number.isInteger(y)&&y>=1900&&y<=3000).sort((a,b)=>b-a);
  const current = new Date().getFullYear();
  const focused = Number(state.cycleYear || current);
  const rows = moduleRecords("cycles").filter(r=>Number(r.payload?.year) === focused);
  const snapshots = moduleRecords("year_snapshots").filter(r=>Number(r.payload?.year) === focused);
  const linked = state.records.filter(r=>String(r.created_at || "").slice(0,4) === String(focused) || String(r.payload?.event_date || r.payload?.due_at || r.payload?.transaction_date || "").slice(0,4) === String(focused) || (r.record_type === "projects" && ([Number(r.payload?.year),...(r.payload?.years||[]).map(Number)].includes(focused))));
  const tasks = linked.filter(r=>r.record_type === "tasks");
  const projects = linked.filter(r=>r.record_type === "projects");
  const memories = linked.filter(r=>["journal","memories"].includes(r.record_type));
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / ARQUIVO HISTÓRICO</p><h1>Ciclos anuais</h1><p class="page-subtitle">O ano em foco acompanha automaticamente o calendário. Os anos anteriores permanecem acessíveis.</p></div><div class="heading-actions"><label class="year-picker">Ano em foco<select id="cycle-year">${years.map(y=>`<option value="${y}" ${y===focused?"selected":""}>${y}${y===current?" · atual":""}</option>`).join("")}</select></label><button class="btn primary" data-action="create-cycle" data-year="${focused}">＋ Registrar ciclo</button></div></div><div class="metric-row"><div class="metric-card"><span class="metric-label">ANO EM FOCO</span><strong>${focused}</strong><small>${focused===current?"Atualizado automaticamente":"Consulta histórica"}</small></div><div class="metric-card"><span class="metric-label">PROJETOS</span><strong>${projects.length}</strong><small>Registros no período</small></div><div class="metric-card"><span class="metric-label">TAREFAS</span><strong>${tasks.length}</strong><small>${tasks.filter(t=>t.payload?.status==="Concluída").length} concluídas</small></div><div class="metric-card"><span class="metric-label">MEMÓRIAS</span><strong>${memories.length}</strong><small>Acontecimentos registrados</small></div></div><div class="records-grid">${rows.map(r=>recordCard("cycles",r)).join("") || `<div class="empty-state wide"><h3>${focused===current?"Seu ciclo de "+focused+" começa aqui":"Nenhum ciclo salvo para "+focused}</h3><p>Crie o registro anual para reunir metas, projetos, hábitos, eventos e retrospectiva.</p></div>`}</div><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">CONTINUIDADE</p><h2>Projetos que atravessam anos</h2></div></div><div class="mini-list">${moduleRecords("projects").filter(p=>(p.payload?.years||[]).map(Number).includes(focused)||Number(String(p.created_at||"").slice(0,4))===focused).map(p=>`<div><span>${E(p.title)}</span><button class="text-button" data-action="carry-forward-project" data-id="${p.id}" data-year="${focused+1}">Vincular a ${focused+1} →</button></div>`).join("")||`<p class="muted">Nenhum projeto vinculado a este ciclo.</p>`}</div></section>${snapshots.length ? `<section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">ARQUIVO PRESERVADO</p><h2>Fotografias deste ciclo</h2></div><span class="muted">${snapshots.length} snapshot(s)</span></div><div class="mini-list">${snapshots.map(s=>`<div><span><strong>${E(s.title || `Fotografia de ${focused}`)}</strong><small>Capturado em ${Utils.datetime(s.payload?.captured_at || s.created_at)} · ${Object.values(s.payload?.counts || {}).reduce((a,n)=>a+Number(n||0),0)} registros</small></span><span class="muted">Preservado</span></div>`).join("")}</div></section>` : ""}<section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">RETROSPECTIVA</p><h2>${focused} em dados</h2></div><button class="btn secondary small" data-action="export-year" data-year="${focused}">Exportar PDF do ano</button></div><div class="mini-list"><div><span>Metas</span><strong>${linked.filter(r=>r.record_type==="goals").length}</strong></div><div><span>Hábitos</span><strong>${linked.filter(r=>r.record_type==="habits").length}</strong></div><div><span>Eventos</span><strong>${linked.filter(r=>r.record_type==="calendar").length}</strong></div><div><span>Ideias</span><strong>${linked.filter(r=>r.record_type==="ideas").length}</strong></div></div></section>`;
}


function recordsForYear(year) {
  return state.records.filter(r => {
    const fields = [r.created_at, r.updated_at, r.payload?.event_date, r.payload?.start_at, r.payload?.due_at, r.payload?.transaction_date, r.payload?.release_date];
    return fields.some(value => String(value || "").slice(0,4) === String(year));
  });
}
function renderAnnualRetrospective() {
  const year = Number(state.retrospectiveYear || new Date().getFullYear());
  const rows = recordsForYear(year);
  const by = type => rows.filter(r => r.record_type === type);
  const tasks = by("tasks"), done = tasks.filter(r => r.payload?.status === "Concluída");
  const projects = by("projects"), goals = by("goals"), habits = by("habits"), memories = [...by("journal"), ...by("memories")];
  const activity = rows.filter(r => String(r.created_at || "").slice(0,4) === String(year)).length;
  const years = [...new Set([new Date().getFullYear(), ...state.records.flatMap(r => [r.created_at,r.payload?.event_date,r.payload?.due_at].map(v=>Number(String(v||"").slice(0,4))))].filter(y=>Number.isInteger(y)&&y>=1900&&y<=3000))].sort((a,b)=>b-a);
  const stats = [ ["Projetos",projects.length], ["Tarefas concluídas",done.length], ["Metas",goals.length], ["Hábitos",habits.length], ["Memórias",memories.length], ["Atividade",activity] ];
  const section = (title, items, render) => items.length ? `<section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">RETROSPECTIVA / ${E(year)}</p><h2>${title}</h2></div><span class="muted">${items.length} registro(s)</span></div><div class="mini-list">${items.slice(0,8).map(render).join("")}</div></section>` : "";
  const tasksHtml = section("Tarefas concluídas", done, r=>`<div><span>${E(r.title)}</span><small>${Utils.date(r.updated_at)}</small></div>`);
  const memoriesHtml = section("Memórias", memories, r=>`<div><span>${E(r.title)}</span><small>${Utils.date(r.payload?.event_date||r.created_at)}</small></div>`);
  const projectHtml = section("Projetos", projects, r=>`<div><span>${E(r.title)}</span>${formatStatus(r.payload?.status||"Sem status")}</div>`);
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / ANO EM FOCO</p><h1>Retrospectiva anual</h1><p class="page-subtitle">Uma leitura dos projetos, tarefas, hábitos, metas e memórias registrados em cada ano.</p></div><div class="heading-actions"><label class="year-picker">Ano<select id="retrospective-year">${years.map(y=>`<option value="${y}" ${y===year?"selected":""}>${y}</option>`).join("")}</select></label><button class="btn secondary" data-action="capture-year-snapshot" data-year="${year}">Salvar fotografia do ano</button><button class="btn primary" data-action="export-year" data-year="${year}">Exportar PDF</button></div></div><div class="metric-row">${stats.map(([label,value])=>`<div class="metric-card"><span class="metric-label">${E(label.toUpperCase())}</span><strong>${value}</strong><small>${year}</small></div>`).join("")}</div>${projectHtml}${tasksHtml}${memoriesHtml}<section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">COMPARAÇÃO</p><h2>Atividade por mês</h2></div></div><div class="bar-chart">${Array.from({length:12},(_,i)=>{const count=rows.filter(r=>String(r.created_at||"").slice(0,4)===String(year)&&Number(String(r.created_at||"").slice(5,7))===i+1).length;const max=Math.max(1,...Array.from({length:12},(_,m)=>rows.filter(r=>String(r.created_at||"").slice(0,4)===String(year)&&Number(String(r.created_at||"").slice(5,7))===m+1).length));return `<div class="bar-column"><div class="bar-value">${count}</div><div class="bar-track"><i style="height:${Math.max(3,count/max*100)}%"></i></div><small>${["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"][i]}</small></div>`;}).join("")}</div></section><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">INFORMAÇÕES</p><h2>Leitura do ano</h2></div></div><p class="muted">A retrospectiva utiliza somente registros existentes. Fotografias e anexos permanecem nos seus locais de origem; eles não são inventados nem duplicados neste resumo.</p></section>`;
}
function renderActivity() {
  const year = Number(state.retrospectiveYear || new Date().getFullYear());
  const totalDays = new Date(year,1,29).getMonth()===1 ? 366 : 365;
  const days = Array.from({length:totalDays},(_,i)=>{const d=new Date(year,0,1+i);const key=dateOnly(d);const rows=state.records.filter(r=>String(r.created_at||"").slice(0,10)===key || String(r.updated_at||"").slice(0,10)===key);return {key,rows};});
  const max = Math.max(1,...days.map(d=>d.rows.length));
  const activeDays = days.filter(d=>d.rows.length).length;
  const years = [...new Set([new Date().getFullYear(),...state.records.map(r=>Number(String(r.created_at||"").slice(0,4))).filter(y=>y>=1900)])].sort((a,b)=>b-a);
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / CONSISTÊNCIA</p><h1>Mapa de atividade</h1><p class="page-subtitle">Cada quadrado representa um dia com alterações registradas. Selecione uma data para consultar o que aconteceu.</p></div><div class="heading-actions"><label class="year-picker">Ano<select id="retrospective-year">${years.map(y=>`<option value="${y}" ${y===year?"selected":""}>${y}</option>`).join("")}</select></label></div></div><div class="metric-row"><div class="metric-card"><span class="metric-label">DIAS ATIVOS</span><strong>${activeDays}</strong><small>de ${totalDays} dias</small></div><div class="metric-card"><span class="metric-label">REGISTROS NO ANO</span><strong>${days.reduce((s,d)=>s+d.rows.length,0)}</strong><small>Criações e atualizações</small></div><div class="metric-card"><span class="metric-label">MAIOR DIA</span><strong>${max}</strong><small>Atividades registradas</small></div></div><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">${year}</p><h2>Atividade diária</h2></div><span class="muted">${activeDays} dias ativos</span></div><div class="activity-year-map">${days.map(d=>`<button class="heat-cell heat-${d.rows.length?Math.min(4,Math.ceil(d.rows.length/max*4)):0}" data-activity-date="${d.key}" title="${Utils.date(d.key)} · ${d.rows.length} registro(s)"></button>`).join("")}</div><div class="heat-legend"><span>Menos</span>${[0,1,2,3,4].map(n=>`<i class="heat-cell heat-${n}"></i>`).join("")}<span>Mais</span></div></section><section id="activity-day-detail" class="chart-panel"><p class="muted">Selecione um dia para visualizar a atividade.</p></section>`;
}
function renderArchive() {
  const archived = state.archiveView === "archived";
  const rows = state.records.filter(r=>Boolean(r.payload?.archived)===archived && r.record_type !== "projects");
  const selected = state.archiveSelection;
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / ORGANIZAÇÃO</p><h1>Arquivo &amp; ações em massa</h1><p class="page-subtitle">Arquive, restaure ou exclua vários registros manualmente. Nada é apagado automaticamente na virada do ano.</p></div><div class="heading-actions"><button class="btn ${!archived?"primary":"secondary"}" data-action="archive-view-active">Ativos</button><button class="btn ${archived?"primary":"secondary"}" data-action="archive-view-archived">Arquivados</button></div></div><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">SELEÇÃO</p><h2>${archived?"Registros arquivados":"Registros ativos"}</h2></div><span class="muted">${rows.length} item(ns)</span></div><div class="bulk-toolbar"><button class="btn secondary small" data-action="archive-select-all">Selecionar visíveis</button><button class="btn secondary small" data-action="archive-clear-selection">Limpar seleção</button><span class="muted">${selected.size} selecionado(s)</span><button class="btn primary small" data-action="archive-bulk-toggle">${archived?"Restaurar selecionados":"Arquivar selecionados"}</button><button class="btn danger-outline small" data-action="archive-bulk-delete">Excluir selecionados</button></div><div class="archive-list">${rows.map(r=>`<label class="archive-row"><input type="checkbox" data-archive-select="${r.id}" ${selected.has(r.id)?"checked":""}><span class="archive-type">${E(ENTITY_CONFIG[r.record_type]?.icon||"·")}</span><span><strong>${E(r.title)}</strong><small>${E(labelFor(r.record_type))} · ${Utils.datetime(r.updated_at)}</small></span>${formatStatus(r.payload?.status|| (archived?"Arquivado":"Ativo"))}</label>`).join("")||`<div class="empty-state"><h3>${archived?"O arquivo está vazio":"Nenhum registro ativo para arquivar"}</h3><p>Selecione registros para movê-los entre áreas.</p></div>`}</div></section>`;
}
function renderIntegrations() {
  const notificationState = typeof Notification === "undefined" ? "Não suportado neste navegador" : Notification.permission;
  const integration = (name,description,status,action="") => `<article class="integration-row"><div><strong>${E(name)}</strong><p>${E(description)}</p></div><span class="status-pill ${status==="Ativo"?"good":"neutral"}">${E(status)}</span>${action}</article>`;
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / SERVIÇOS</p><h1>Integrações</h1><p class="page-subtitle">Gerencie permissões do navegador e acompanhe as conexões configuradas. Serviços sem credenciais não são tratados como ativos.</p></div></div><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">NAVEGADOR</p><h2>Notificações</h2></div><span class="status-pill ${notificationState==="granted"?"good":"neutral"}">${E(notificationState)}</span></div><p class="muted">Permite mostrar lembretes enquanto este navegador estiver aberto. Isso não substitui notificações agendadas em servidor.</p><button class="btn primary" data-action="request-notifications">Ativar notificações do navegador</button></section><section class="chart-panel"><div class="panel-heading"><div><p class="eyebrow">CONEXÕES EXTERNAS</p><h2>Serviços</h2></div></div>${integration("Supabase","Banco de dados, autenticação e Storage.",state.backend.enabled?"Ativo":"Não configurado")}${integration("Cloudflare Pages","Hospedagem da aplicação.","Depende da publicação")}${integration("GitHub","Versionamento do código-fonte.","Depende da conexão")}${integration("Calendário externo","Sincronização não foi configurada.","Não conectado")}</section>`;
}
async function requestBrowserNotifications() {
  if (!("Notification" in window)) return toast("Este navegador não oferece notificações.","error");
  try { const result=await Notification.requestPermission(); state.settings.notifications=result==="granted"; await state.backend.saveSettings(state.settings); renderShell(); toast(result==="granted"?"Permissão de notificações ativada.":"Permissão não concedida.",result==="granted"?"success":"error"); }
  catch(error){toast(error.message||"Não foi possível solicitar permissão.","error");}
}
async function applyArchiveSelection(mode) {
  const ids=[...state.archiveSelection]; if(!ids.length) return toast("Selecione ao menos um registro.","error");
  if(mode==="delete" && !confirm(`Mover ${ids.length} registro(s) selecionado(s) para a lixeira?`)) return;
  for(const id of ids){const row=recordById(id);if(!row)continue;try{if(mode==="delete") await state.backend.deleteRecord(id,row.record_type); else await state.backend.saveRecord(row.record_type,row.title,{...row.payload,archived:mode==="archive"},id);}catch(error){toast(error.message||`Falha ao processar ${row.title}.`,"error");}}
  state.archiveSelection.clear(); await reloadRecords(); renderShell(); toast(mode==="delete"?"Registros enviados para a lixeira.":mode==="archive"?"Registros arquivados.":"Registros restaurados.");
}
function captureYearSnapshot(year) {
  const rows=recordsForYear(year).map(r=>({id:r.id,type:r.record_type,title:r.title,created_at:r.created_at,updated_at:r.updated_at}));
  const existing=moduleRecords("year_snapshots").find(r=>Number(r.payload?.year)===Number(year));
  return state.backend.saveRecord("year_snapshots",`Fotografia de ${year}`,{year:Number(year),captured_at:new Date().toISOString(),records:rows,counts:rows.reduce((a,r)=>(a[r.type]=(a[r.type]||0)+1,a),{})},existing?.id||null).then(async()=>{await reloadRecords();renderShell();toast(`Fotografia de ${year} salva.`);}).catch(error=>toast(error.message||"Não foi possível salvar a fotografia.","error"));
}

function renderCapsules() {
  const capsules = state.capsules || [];
  const cards = capsules.map(c => {
    const openAt = new Date(c.open_at || c.payload?.open_at); const editUntil = new Date(c.edit_until || c.payload?.edit_until);
    const open = Date.now() >= openAt.getTime(); const editable = Date.now() < editUntil.getTime();
    const content = state.capsuleContent[c.id] || null;
    const meta = c.payload || c;
    return `<article class="record-card capsule-card"><div class="record-card-top"><span class="record-kicker">${open ? "DESBLOQUEADA" : editable ? "EM PREPARAÇÃO" : "LACRADA"}</span>${formatStatus(open ? "Aberta" : editable ? "Editável" : "Aguardando")}</div><h3>${E(c.title || meta.title)}</h3><p>${open ? E(content?.body || "Esta cápsula foi aberta sem conteúdo textual.") : editable ? "Você ainda pode adicionar informações até o prazo definido." : "O conteúdo está preservado e permanecerá inacessível até a data de abertura."}</p><div class="record-meta"><span>Abre em ${Utils.datetime(c.open_at || meta.open_at)}</span><span>Edição até ${Utils.datetime(c.edit_until || meta.edit_until)}</span></div><div class="record-actions">${editable ? `<button class="btn secondary small" data-action="edit-capsule" data-id="${c.id}">Editar conteúdo</button>` : open ? `<button class="btn secondary small" data-action="view-capsule" data-id="${c.id}">Ver conteúdo</button>` : `<span class="muted">Conteúdo selado</span>`}</div></article>`;
  });
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / FUTURO</p><h1>Cápsula do tempo</h1><p class="page-subtitle">Defina quando o conteúdo deixa de aceitar alterações e quando poderá ser aberto.</p></div><div class="heading-actions"><button class="btn primary" data-action="new-capsule">＋ Nova cápsula</button></div></div><div class="records-grid">${cards.join("") || `<div class="empty-state wide"><div class="empty-orbit">◉</div><h3>Uma mensagem para o seu eu do futuro.</h3><p>As datas de bloqueio e abertura são verificadas pelo Supabase quando conectado.</p></div>`}</div>`;
}

function renderPortfolioAdmin() {
  const c = state.portfolioDraft;
  const projects = state.portfolioProjects;
  const awards = c.awards || [];
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / SITE PÚBLICO</p><h1>Gerenciar portfólio</h1><p class="page-subtitle">O conteúdo público mantém a aparência original do foygi.dev. Salve como rascunho e publique quando estiver pronto.</p></div><div class="heading-actions"><a class="btn secondary" href="/" target="_blank" rel="noopener noreferrer">Visualizar site ↗</a><button class="btn primary" data-action="publish-portfolio">Publicar alterações</button></div></div>
  <div class="portfolio-admin-grid"><form id="portfolio-form" class="admin-panel"><div class="panel-heading"><div><p class="eyebrow">CONTEÚDO DO SITE</p><h2>Identidade e textos</h2></div><span class="status-pill neutral">Rascunho</span></div><div class="form-grid">
  <label>Marca<input name="brand" value="FYG.DEV" readonly><small class="field-hint">Logo original: FYG branco e .DEV roxo.</small></label><label>Texto de abertura<input name="eyebrow" value="${E(c.eyebrow)}"></label><label>Nome<input name="firstName" value="${E(c.firstName)}"></label><label>Sobrenome<input name="lastName" value="${E(c.lastName)}"></label><label class="span-2">Descrição principal<textarea name="intro">${E(c.intro)}</textarea></label><label>Localização<input name="location" value="${E(c.location)}"></label>
  <label class="span-2">Imagem principal<input name="homeImage" id="portfolio-home-image" value="${E(c.homeImage)}"><span class="inline-form-actions"><button class="btn secondary small" type="button" data-action="pick-image" data-target="homeImage">Escolher dos arquivos do sistema</button><button class="btn secondary small" type="button" data-action="upload-portfolio-image">Enviar nova imagem</button></span></label>
  <label class="span-2">Sobre mim — destaque<textarea name="aboutLead">${E(c.aboutLead)}</textarea></label><label class="span-2">Textos sobre mim (um parágrafo por linha em branco)<textarea name="aboutParagraphs">${E((c.aboutParagraphs||[]).join("\n\n"))}</textarea></label><label>Título de contato<input name="contactTitle" value="${E(c.contactTitle)}"></label><label>Texto de contato<input name="contactLead" value="${E(c.contactLead)}"></label><label>E-mail<input name="email" type="email" value="${E(c.email)}"></label><label>Rodapé<input name="footer" value="${E(c.footer)}"></label>
  <label class="span-2">Estatísticas (JSON)<textarea name="facts" class="code-input">${E(JSON.stringify(c.facts||[],null,2))}</textarea></label><label class="span-2">Interesses e tecnologias (JSON)<textarea name="interests" class="code-input">${E(JSON.stringify(c.interests||[],null,2))}</textarea></label><label class="span-2">Fotografias e legendas (JSON)<textarea name="photos" class="code-input">${E(JSON.stringify(c.photos||[],null,2))}</textarea><span class="inline-form-actions"><button class="btn secondary small" type="button" data-action="upload-portfolio-photos">Enviar fotografias</button><button class="btn secondary small" type="button" data-action="pick-photo-from-files">Adicionar imagem dos arquivos do sistema</button></span></label><label class="span-2">Redes sociais (JSON)<textarea name="socials" class="code-input">${E(JSON.stringify(c.socials||[],null,2))}</textarea></label></div>
  <div class="form-actions"><button class="btn primary" type="submit">Salvar rascunho</button></div><input type="file" id="portfolio-image-file" accept="image/*" hidden><input type="file" id="portfolio-photos-files" accept="image/*" multiple hidden></form>
  <div class="admin-side"><section class="admin-panel"><div class="panel-heading"><div><p class="eyebrow">PUBLICAÇÃO</p><h2>Histórico</h2></div></div><p class="muted">Cada publicação guarda uma versão anterior para consulta e restauração.</p><div class="version-list">${(state.portfolioVersions||[]).slice(0,8).map((v,i)=>`<div><span>${Utils.datetime(v.at)}</span><button class="text-button" data-action="restore-portfolio-version" data-index="${i}">Restaurar</button></div>`).join("") || `<p class="muted">Nenhuma versão anterior salva.</p>`}</div></section>
  <section class="admin-panel"><div class="panel-heading"><div><p class="eyebrow">CATÁLOGO PÚBLICO</p><h2>Projetos</h2></div><button class="btn primary small" data-action="new-portfolio-project">＋ Novo</button></div><p class="muted">Projetos privados não aparecem no site. Até três projetos públicos podem ser fixados na página inicial.</p><div class="portfolio-project-admin">${projects.map(p=>`<div><div><strong>${E(p.data?.name || p.slug)}</strong><small>${p.is_published ? "Publicado" : "Privado"} · ${p.pin_order ? `Destaque ${p.pin_order}` : "Sem destaque"}</small></div><div><button class="icon-button" data-edit-portfolio-project="${p.id}">✎</button><button class="icon-button danger" data-delete-portfolio-project="${p.id}">×</button></div></div>`).join("") || `<p class="muted">Nenhum projeto cadastrado no painel.</p>`}</div></section>
  <section class="admin-panel"><div class="panel-heading"><div><p class="eyebrow">PORTFÓLIO PÚBLICO</p><h2>Premiações</h2></div><button class="btn primary small" data-action="new-portfolio-award">＋ Nova</button></div><p class="muted">Esta seção aparece logo abaixo dos projetos. Você pode cadastrar, editar e remover premiações.</p><div class="portfolio-project-admin">${awards.map((a,i)=>`<div><div><strong>${E(a.title||"Premiação")}</strong><small>${E(a.organization||"")} · ${E(a.distinction||a.year||"Sem complemento")}</small></div><div><button class="icon-button" data-edit-portfolio-award="${E(a.id||i)}">✎</button><button class="icon-button danger" data-delete-portfolio-award="${E(a.id||i)}">×</button></div></div>`).join("") || `<p class="muted">Nenhuma premiação cadastrada.</p>`}</div></section></div></div>`;
}

function openPortfolioAwardForm(id = null) {
  const award = (state.portfolioDraft.awards || []).find((x,i)=>String(x.id||i)===String(id)) || {};
  state.modal = { type:"portfolio-award", id:award.id || null };
  $("#modal-root").innerHTML = `<div class="modal-backdrop"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">PORTFÓLIO / PREMIAÇÕES</p><h2>${id ? "Editar premiação" : "Nova premiação"}</h2></div><button class="icon-button" data-action="close-modal">×</button></div><form id="portfolio-award-form"><div class="form-grid"><label class="span-2">Título<input name="title" required maxlength="140" value="${E(award.title||"")}" placeholder="Ex.: Medalha de ouro"></label><label>Organização / evento<input name="organization" value="${E(award.organization||"")}" placeholder="Ex.: OBR"></label><label>Ano<input name="year" value="${E(award.year||"")}" placeholder="Opcional"></label><label>Distinção<input name="distinction" value="${E(award.distinction||"")}" placeholder="Ex.: 1º lugar"></label><label class="span-2">Descrição<textarea name="description">${E(award.description||"")}</textarea></label><label class="span-2">Imagem (URL ou caminho)<input name="image" id="portfolio-award-image" value="${E(award.image||"")}"><span class="inline-form-actions"><button type="button" class="btn secondary small" data-action="pick-image" data-target="awardImage">Escolher dos arquivos do sistema</button><button type="button" class="btn secondary small" data-action="upload-award-image">Enviar nova imagem</button></span></label><input type="file" id="portfolio-award-image-file" accept="image/*" hidden></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancelar</button><button type="submit" class="btn primary">Salvar premiação</button></div></form></section></div>`;
}

function renderImageAssetPicker(target, chooseMultiple = false) {
  state.imagePickerTarget = target;
  const rows = moduleRecords("files").flatMap(row => {
    const assets = [row.payload?.file, ...(row.payload?.attachments || [])].filter(Boolean);
    return assets.filter(file => /^image\//i.test(file.mime||file.type||"") || /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(file.name||"")).map(file=>({row,file}));
  });
  const content = rows.length ? rows.map((item,i)=>`<button class="asset-choice" type="button" data-action="choose-portfolio-asset" data-index="${i}"><span class="asset-thumb" data-asset-preview="${i}">▧</span><span><strong>${E(item.file.name||item.row.title)}</strong><small>${E(item.row.title)} · ${E(item.file.mime||item.file.type||"Imagem")}</small></span><b>Usar imagem →</b></button>`).join("") : `<div class="empty-state"><h3>Nenhuma imagem nos arquivos</h3><p>Envie uma imagem no módulo Arquivos e ela aparecerá aqui para reutilização.</p><button class="btn secondary" data-nav="files">Abrir Arquivos</button></div>`;
  $("#asset-picker-root").innerHTML = `<div class="asset-picker-backdrop" data-action="close-asset-picker"><section class="asset-picker" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">BIBLIOTECA DO SISTEMA</p><h2>Escolher imagem existente</h2><p class="muted">Selecionar uma imagem para o portfólio publica uma cópia no armazenamento público. O arquivo original permanece privado e intacto.</p></div><button class="icon-button" data-action="close-asset-picker">×</button></div><div class="asset-picker-list">${content}</div><div class="modal-actions"><button class="btn secondary" data-action="close-asset-picker">Cancelar</button></div></section></div>`;
  // Create safe, temporary previews; the original file remains in its private location.
  rows.forEach(async (item,i)=>{
    const node = $(`[data-asset-preview="${i}"]`); if (!node) return;
    try { const url = await resolveAssetPreview(item.file); if (url) node.innerHTML = `<img src="${E(url)}" alt="">`; } catch {}
  });
  state.imagePickerRows = rows;
}

async function openLegacyFileDB() {
  if (!window.indexedDB) throw new Error("IndexedDB não está disponível neste navegador.");
  return new Promise((resolve,reject)=>{ const req=indexedDB.open("foygios_local_files_v1",1); req.onupgradeneeded=()=>{ if(!req.result.objectStoreNames.contains("blobs")) req.result.createObjectStore("blobs"); }; req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); });
}
async function resolveLegacyBlob(id) {
  if (!id || !window.indexedDB) return null;
  try {
    const db = await openLegacyFileDB();
    const row = await new Promise((resolve,reject)=>{ const req=db.transaction("blobs").objectStore("blobs").get(id); req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); }); db.close(); return row?.blob || null;
  } catch { return null; }
}
async function storeLegacyBlob(id, blob, name = "arquivo", mime = "application/octet-stream") {
  const db = await openLegacyFileDB();
  await new Promise((resolve,reject)=>{ const tx=db.transaction("blobs","readwrite"); tx.objectStore("blobs").put({blob,name,type:mime},id); tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(tx.error); });
  db.close();
}
async function promoteLegacyFile(file, folder = "legacy-import") {
  if (!file?.legacy_blob_id || !state.backend.enabled) return file;
  const blob = await resolveLegacyBlob(file.legacy_blob_id);
  if (!blob) return file;
  const name = file.name || "arquivo"; const mime = file.mime || file.type || blob.type || "application/octet-stream";
  const upload = await state.backend.upload(new File([blob],name,{type:mime}),folder,"private-files");
  const result = {...file,name,mime,path:upload.path,bucket:"private-files",size:file.size || blob.size};
  delete result.legacy_blob_id; delete result.data_url;
  return result;
}
async function promoteLegacyPayloadFiles(payload, folder) {
  const out = {...(payload||{})};
  if (out.file) out.file = await promoteLegacyFile(out.file,folder);
  if (Array.isArray(out.attachments)) out.attachments = await Promise.all(out.attachments.map(file=>promoteLegacyFile(file,folder)));
  if (Array.isArray(out.file_versions)) out.file_versions = await Promise.all(out.file_versions.map(file=>promoteLegacyFile(file,`${folder}-versions`)));
  if (out.local_content && Array.isArray(out.local_content.attachments)) out.local_content = {...out.local_content,attachments:await Promise.all(out.local_content.attachments.map(file=>promoteLegacyFile(file,`${folder}-capsule`)))};
  return out;
}
async function resolveAssetPreview(file) {
  if (file.data_url || file.public_url) return file.data_url || file.public_url;
  if (file.legacy_blob_id) { const blob=await resolveLegacyBlob(file.legacy_blob_id); return blob ? URL.createObjectURL(blob) : ""; }
  if (file.path && state.backend.enabled) return await state.backend.signedUrl(file.path,900,file.bucket||"private-files");
  return "";
}
async function makeAssetPublic(file) {
  if (file.public_url && file.bucket === "portfolio-media") return file.public_url;
  let blob = null; let name = file.name || "portfolio-image"; let mime = file.mime || file.type || "image/jpeg";
  if (file.data_url) blob = dataUrlToBlob(file.data_url);
  else if (file.legacy_blob_id) blob = await resolveLegacyBlob(file.legacy_blob_id);
  else if (file.path && state.backend.enabled) { const signed=await state.backend.signedUrl(file.path,900,file.bucket||"private-files"); const response=await fetch(signed); if(!response.ok) throw new Error("Não foi possível ler o arquivo privado selecionado."); blob=await response.blob(); mime=blob.type||mime; }
  if (!blob) throw new Error("O conteúdo original não está disponível neste dispositivo. Baixe o arquivo e envie-o novamente.");
  const uploadFile = new File([blob],name,{type:mime});
  const uploaded = await state.backend.upload(uploadFile,"portfolio","portfolio-media");
  return uploaded.public_url || uploaded.data_url || uploaded.path;
}
async function choosePortfolioAsset(index) {
  const item = state.imagePickerRows?.[Number(index)]; if (!item) return;
  try {
    const url = await makeAssetPublic(item.file);
    const target = state.imagePickerTarget;
    if (target === "photos") {
      const photos = [...(state.portfolioDraft.photos || [])];
      photos.push({src:url,alt:item.file.name||"",caption:item.file.name||""});
      state.portfolioDraft = {...state.portfolioDraft, photos};
      const textarea = $('#portfolio-form textarea[name="photos"]'); if (textarea) textarea.value = JSON.stringify(photos,null,2);
    } else {
      const selectors = { homeImage:"#portfolio-home-image", projectImage:"#portfolio-project-image-path", awardImage:"#portfolio-award-image" };
      const input = $(selectors[target]); if (!input) throw new Error("O campo de imagem não está mais disponível.");
      input.value = url; input.dispatchEvent(new Event("input",{bubbles:true}));
    }
    $("#asset-picker-root").innerHTML = ""; state.imagePickerTarget=null;
    toast("Imagem selecionada e copiada para a biblioteca pública do portfólio. Salve o rascunho para confirmar.");
  } catch(error) { toast(error.message||"Não foi possível usar esta imagem.","error"); }
}
function renderSettings() {
  const allWidgets = WIDGETS.map(w => `<label class="check-row"><input type="checkbox" name="widgets" value="${w.id}" ${(state.settings.widgets||[]).includes(w.id) ? "checked" : ""}><span><strong>${E(w.title)}</strong><small>${E(w.description)}</small></span></label>`).join("");
  const menuItems = [...MODULES].filter(m=>m.id!=="settings").sort((a,b)=>{const order=state.settings.menuOrder||[];const ai=order.indexOf(a.id),bi=order.indexOf(b.id);return (ai<0?999:ai)-(bi<0?999:bi);});
  const visible = state.settings.visibleModules || MODULES.map(m=>m.id);
  const menuConfig = menuItems.map((m,i)=>`<div class="menu-config-item"><label class="check-row"><input type="checkbox" name="visibleModules" value="${m.id}" ${visible.includes(m.id)?"checked":""}><span><strong>${E(state.settings.menuLabels?.[m.id]||m.label)}</strong><small>${E(m.group)}</small></span></label><input name="menuLabel_${m.id}" value="${E(state.settings.menuLabels?.[m.id]||m.label)}" aria-label="Nome do módulo" placeholder="Nome exibido"><div class="menu-order-controls"><button type="button" class="icon-button" data-action="move-menu" data-id="${m.id}" data-dir="up" ${i===0?"disabled":""}>↑</button><button type="button" class="icon-button" data-action="move-menu" data-id="${m.id}" data-dir="down" ${i===menuItems.length-1?"disabled":""}>↓</button></div></div>`).join("");
  return `<div class="page-heading"><div><p class="eyebrow">FOYGIOS / PREFERÊNCIAS</p><h1>Configurações</h1><p class="page-subtitle">Personalize seu ambiente. As preferências acompanham sua conta quando o Supabase está conectado.</p></div></div><div class="settings-grid"><form id="settings-form" class="admin-panel"><div class="panel-heading"><div><p class="eyebrow">APARÊNCIA</p><h2>Seu ambiente</h2></div></div><label>Título do painel<input name="dashboardTitle" value="${E(state.settings.dashboardTitle || "Seu espaço, do seu jeito")}"></label><div class="form-grid"><label>Cor de destaque<input name="accent" type="color" value="${E(state.settings.accent || "#a855f7")}"></label><label>Tema<select name="theme"><option value="dark" ${state.settings.theme === "dark" ? "selected" : ""}>Escuro</option><option value="light" ${state.settings.theme === "light" ? "selected" : ""}>Claro</option></select></label></div><label class="check-row"><input type="checkbox" name="compact" ${state.settings.compact ? "checked" : ""}><span><strong>Modo compacto</strong><small>Reduz espaçamentos e altura dos cartões.</small></span></label><div class="panel-divider"></div><div class="panel-heading"><div><p class="eyebrow">NAVEGAÇÃO</p><h2>Menu lateral</h2></div></div><p class="muted">Escolha quais módulos aparecem, personalize os nomes e reorganize a ordem com as setas.</p><div class="menu-config-list">${menuConfig}</div><div class="panel-divider"></div><div class="panel-heading"><div><p class="eyebrow">DASHBOARD</p><h2>Widgets disponíveis</h2></div></div><div class="check-list">${allWidgets}</div><button class="btn primary" type="submit">Salvar preferências</button></form><div class="admin-side"><section class="admin-panel"><div class="panel-heading"><div><p class="eyebrow">DADOS</p><h2>Backup e restauração</h2></div></div><p class="muted">O ZIP contém os registros e os anexos disponíveis no armazenamento. A restauração acrescenta dados sem sobrescrever o conteúdo atual.</p><div class="form-actions vertical"><button class="btn secondary" data-action="backup-export">↓ Exportar backup ZIP</button><label class="btn secondary file-button">↑ Importar backup<input id="backup-import" type="file" accept=".zip,.json,application/zip,application/json" hidden></label></div></section><section class="admin-panel"><div class="panel-heading"><div><p class="eyebrow">SESSÃO</p><h2>Privacidade</h2></div></div><p class="muted">${state.backend.enabled ? "Autenticação Supabase ativa. O conteúdo pessoal usa políticas RLS." : "Modo local ativo: dados armazenados neste navegador e sem proteção de conta."}</p><div class="info-pair"><span>Conta</span><strong>${E(state.backend.user?.email || "Local")}</strong></div><div class="info-pair"><span>Armazenamento</span><strong>${state.backend.enabled ? "Supabase" : "LocalStorage"}</strong></div><button class="btn danger-outline full" data-action="logout">Encerrar sessão</button></section></div></div>`;
}

function openRecordForm(type, row = null, projectId = null) {
  const config = ENTITY_CONFIG[type] || { title: "Registro", fields: [["description","Descrição","textarea"]] };
  const payload = row?.payload || state.pendingTemplatePayload || {};
  state.pendingTemplatePayload = null;
  const fields = (config.fields || []).map(field => fieldMarkup(field, payload[field[0]])).join("");
  const existingFiles = [...(payload.attachments || []), ...(payload.file ? [payload.file] : [])];
  const attachments = existingFiles.length ? `<div class="existing-attachments"><small>Arquivos já salvos</small>${existingFiles.map((f,i)=>`<label class="check-row"><input type="checkbox" name="keepAttachment" value="${i}" checked><span><strong>${E(f.name || "Arquivo")}</strong><small>${E(f.mime || "Anexo")}</small></span></label>`).join("")}</div>` : "";
  state.modal = { type: "record", entityType: type, rowId: row?.id || null, projectId: projectId || payload.project_id || (state.projectId && ["tasks","materials","project_links","memories","project_docs","project_logs","project_milestones","project_versions","project_decisions","project_issues","project_files","project_time_entries"].includes(type) ? state.projectId : null) };
  $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><div><p class="eyebrow">${row ? "EDITAR REGISTRO" : "NOVO REGISTRO"}</p><h2 id="modal-title">${row ? "Editar" : "Criar"} ${E(config.title.toLowerCase())}</h2></div><button class="icon-button" type="button" data-action="close-modal">×</button></div><form id="record-form"><div class="form-grid"><label class="span-2">Nome / título<input name="title" required maxlength="180" value="${E(row?.title || "")}" placeholder="Dê um nome claro"></label>${fields}</div>${attachments}<input type="hidden" name="project_id" value="${E(state.modal.projectId || "")}"><div class="modal-actions"><button class="btn secondary" type="button" data-action="close-modal">Cancelar</button><button class="btn primary" type="submit">Salvar registro</button></div></form></section></div>`;
  setTimeout(() => $("#modal-root input[name=title]")?.focus(), 50);
}
function fieldMarkup(field, value) {
  const [name,label,type,options] = field; const id = `field-${name}`;
  const v = value ?? (type === "color" ? "#9b4dff" : type === "checkbox" ? false : "");
  if (type === "textarea") return `<label class="span-2">${E(label)}<textarea name="${name}" id="${id}" rows="4">${E(Array.isArray(v) ? v.map(x=>typeof x === "string" ? x : x.title).join("\n") : v)}</textarea></label>`;
  if (type === "select") return `<label>${E(label)}<select name="${name}" id="${id}">${(options||[]).map(o=>`<option ${v===o?"selected":""}>${E(o)}</option>`).join("")}</select></label>`;
  if (type === "color") return `<label>${E(label)}<div class="color-field"><input type="color" name="${name}" id="${id}" value="${E(v)}"><div class="color-swatches">${["#a855f7","#7c3aed","#db2777","#ef4444","#f97316","#eab308","#22c55e","#06b6d4","#3b82f6","#64748b","#f5f5f5","#171717"].map(c=>`<button type="button" style="--swatch:${c}" data-color="${c}" data-color-target="${name}" aria-label="${c}"></button>`).join("")}</div></div></label>`;
  if (type === "checkbox") return `<label class="check-row"><input type="checkbox" name="${name}" id="${id}" ${v ? "checked" : ""}><span><strong>${E(label)}</strong></span></label>`;
  if (type === "tags") return `<label>${E(label)}<input name="${name}" id="${id}" value="${E(Array.isArray(v) ? v.join(", ") : v)}" placeholder="Ex.: pesquisa, estudo, pessoal"></label>`;
  if (type === "json") return `<label class="span-2">${E(label)}<textarea name="${name}" id="${id}" class="code-input" rows="5">${E(typeof v === "string" ? v : JSON.stringify(v || {}, null, 2))}</textarea></label>`;
  if (type === "files") return `<label class="span-2">${E(label)}<input type="file" name="${name}" id="${id}" multiple><small class="field-hint">Os arquivos serão enviados para o armazenamento privado.</small></label>`;
  if (type === "file") return `<label class="span-2">${E(label)}<input type="file" name="${name}" id="${id}"><small class="field-hint">Máximo de 50 MB por arquivo no Supabase Storage.</small></label>`;
  const inputType = type === "datetime" ? "datetime-local" : type === "date" ? "date" : type === "number" ? "number" : type === "url" ? "url" : "text";
  let formatted = v;
  if (type === "datetime" && v) formatted = toDateTimeLocal(v);
  return `<label>${E(label)}<input name="${name}" id="${id}" type="${inputType}" value="${E(formatted)}" ${type === "number" ? "step=any" : ""} ${type === "url" ? "placeholder=https://..." : ""}></label>`;
}

async function openCapsuleForm(id = null) {
  const capsule = id ? state.capsules.find(x => x.id === id) : null;
  const meta = capsule?.payload || capsule || {};
  let content = id ? state.capsuleContent[id] || {} : {};
  if (id && !Object.keys(content).length) { try { content = await state.backend.capsuleContent(id); state.capsuleContent[id] = content; } catch (error) { toast(error.message || "Esta cápsula não pode mais ser alterada.", "error"); return; } }
  const fmt = toDateTimeLocal;
  state.modal = { type: "capsule", capsuleId: id };
  $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">CÁPSULA DO TEMPO</p><h2>${id ? "Editar conteúdo" : "Criar cápsula"}</h2></div><button class="icon-button" data-action="close-modal">×</button></div><form id="capsule-form"><label>Título<input name="title" required value="${E(meta.title || "")}"></label><div class="form-grid"><label>Data e hora de abertura<input type="datetime-local" name="open_at" required value="${E(fmt(meta.open_at))}"></label><label>Prazo final para edição<input type="datetime-local" name="edit_until" required value="${E(fmt(meta.edit_until))}"></label></div><label>Mensagem / conteúdo<textarea name="body" rows="7">${E(content.body || "")}</textarea></label><p class="field-hint">Depois de “Prazo final para edição”, o conteúdo fica bloqueado. Só poderá ser consultado após a data de abertura. O Supabase valida essas datas no servidor.</p><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancelar</button><button type="submit" class="btn primary">Salvar cápsula</button></div></form></section></div>`;
}

function openDeleteProjectModal(id) {
  const project = recordById(id); if (!project) return;
  const linked = state.records.filter(r => r.payload?.project_id === id).length;
  state.modal = { type: "delete-project", id };
  $("#modal-root").innerHTML = `<div class="modal-backdrop"><section class="modal-card danger-modal" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">OPERAÇÃO DESTRUTIVA</p><h2>Excluir “${E(project.title)}”?</h2></div><button class="icon-button" data-action="close-modal">×</button></div><p>O projeto será removido. ${linked} registro(s) associado(s) serão preservados como itens independentes, sem vínculo com este projeto. Arquivos compartilhados não serão apagados automaticamente.</p><form id="delete-project-form"><label>Digite exatamente <strong>EXCLUIR</strong> para continuar<input name="confirmation" autocomplete="off" required placeholder="EXCLUIR"></label><div class="modal-actions"><button class="btn secondary" type="button" data-action="close-modal">Cancelar</button><button class="btn danger" type="submit">Excluir definitivamente</button></div></form></section></div>`;
}

async function uploadProjectCoverPreview(file) {
  if(!file.type.startsWith("image/")) return toast("Selecione uma imagem.","error");
  try { const uploaded=await state.backend.upload(file,"portfolio","portfolio-media"); const field=$("#portfolio-project-image-path"); if(field){field.value=uploaded.public_url||uploaded.data_url||uploaded.path;delete field.dataset.pendingFile;} toast("Capa enviada. Salve o projeto para confirmar."); } catch(error){toast(error.message||"Não foi possível enviar a capa.","error");}
}
function openPortfolioProjectForm(id = null) {
  const row = id ? state.portfolioProjects.find(x=>x.id===id) : null; const d = row?.data || {};
  state.modal = { type: "portfolio-project", id };
  $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">CATÁLOGO / PROJETOS</p><h2>${id ? "Editar projeto público" : "Novo projeto"}</h2></div><button class="icon-button" data-action="close-modal">×</button></div><form id="portfolio-project-form"><div class="form-grid"><label class="span-2">Nome<input name="name" required value="${E(d.name||"")}"></label><label>Categoria<input name="category" value="${E(d.category||"")}"></label><label>Ano<input name="year" type="number" value="${E(d.year||new Date().getFullYear())}"></label><label class="span-2">Descrição<textarea name="description">${E(d.description||"")}</textarea></label><label class="span-2">Imagem (caminho ou URL)<input name="image" id="portfolio-project-image-path" value="${E(d.image||"")}"><span class="inline-form-actions"><button class="btn secondary small" type="button" data-action="pick-image" data-target="projectImage">Escolher dos arquivos do sistema</button><button class="btn secondary small" type="button" data-action="upload-project-image">Enviar nova capa</button></span></label><label class="span-2 file-button">Enviar arquivo novo<input id="portfolio-project-image" type="file" accept="image/*"></label><label class="span-2">Tecnologias (separe por vírgula)<input name="technologies" value="${E((d.technologies||[]).join(", "))}"></label><label>Link principal<input name="url" type="url" value="${E(d.links?.[0]?.url||"")}" placeholder="https://..."></label><label>Texto do link<input name="link_title" value="${E(d.links?.[0]?.title||"More info")}"></label><label class="check-row"><input type="checkbox" name="is_published" ${row?.is_published ? "checked" : ""}><span><strong>Publicado publicamente</strong><small>Projetos privados não aparecem no catálogo.</small></span></label><label>Posição de destaque<select name="pin_order"><option value="">Sem destaque</option>${[1,2,3].map(n=>`<option value="${n}" ${String(row?.pin_order||"")===String(n)?"selected":""}>${n}º destaque</option>`).join("")}</select></label></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancelar</button><button type="submit" class="btn primary">Salvar projeto</button></div></form></section></div>`;
}

function closeModal() {
  if (state.modal?.entityType === "projects" && !state.modal?.rowId) state.pendingIdeaId = null;
  state.modal = null; const root = $("#modal-root"); if (root) root.innerHTML = "";
}

async function handleSubmit(event) {
  const form = event.target;
  if (form.id === "login-form") {
    event.preventDefault(); const fd = new FormData(form); return login(fd.get("email"), fd.get("password"));
  }
  if (form.id === "record-form") { event.preventDefault(); return saveRecordForm(form); }
  if (form.id === "capsule-form") { event.preventDefault(); return saveCapsuleForm(form); }
  if (form.id === "delete-project-form") { event.preventDefault(); return confirmProjectDeletion(form); }
  if (form.id === "portfolio-form") { event.preventDefault(); return savePortfolioDraftForm(form); }
  if (form.id === "portfolio-project-form") { event.preventDefault(); return savePortfolioProjectForm(form); }
  if (form.id === "portfolio-award-form") { event.preventDefault(); return savePortfolioAwardForm(form); }
  if (form.id === "custom-block-form") { event.preventDefault(); return saveCustomBlock(form); }
  if (form.id === "weekly-review-form") { event.preventDefault(); return saveWeeklyReviewEditor(form); }
  if (form.id === "project-export-form") { event.preventDefault(); return submitProjectExport(form); }
  if (form.id === "settings-form") { event.preventDefault(); return saveSettingsForm(form); }
}

async function saveRecordForm(form) {
  const type = state.modal.entityType; const id = state.modal.rowId; const existing = id ? recordById(id) : null;
  const fd = new FormData(form); const config = ENTITY_CONFIG[type] || { fields: [] };
  const title = String(fd.get("title") || "").trim(); if (!title) return toast("Informe um título.", "error");
  const payload = existing ? { ...(existing.payload || {}) } : {};
  for (const field of config.fields || []) {
    const [name,, fieldType] = field;
    if (["file", "files"].includes(fieldType)) continue;
    let value = fd.get(name);
    if (fieldType === "checkbox") value = fd.has(name);
    else if (fieldType === "number") value = value === "" ? null : Number(value);
    else if (fieldType === "tags") value = Utils.parseTags(value);
    else if (type === "tasks" && name === "subtasks") {
      const previous = Array.isArray(existing?.payload?.subtasks) ? existing.payload.subtasks : [];
      const previousByTitle = new Map(previous.map(x=>[String(x.title).toLowerCase(),Boolean(x.done)]));
      value = String(value || "").split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(title=>({title,done:previousByTitle.get(title.toLowerCase())||false}));
    }
    else if (fieldType === "json") {
      try { value = value ? JSON.parse(value) : {}; }
      catch { return toast(`O campo ${name} precisa conter JSON válido.`, "error"); }
    } else if (fieldType === "datetime") value = value ? new Date(value).toISOString() : null;
    else value = String(value ?? "").trim();
    payload[name] = value;
  }
  if (type === "projects" && payload.custom_status) payload.status = payload.custom_status;
  if (state.modal.projectId) payload.project_id = state.modal.projectId;
  const kept = $$('input[name="keepAttachment"]:checked', form).map(x => Number(x.value));
  if (existing) {
    const oldFiles = [...(existing.payload?.attachments || []), ...(existing.payload?.file ? [existing.payload.file] : [])];
    const nextFiles = oldFiles.filter((_,i) => kept.includes(i));
    if (config.fields?.some(f=>f[0]==="attachments")) payload.attachments = nextFiles;
    if (config.fields?.some(f=>f[0]==="file")) payload.file = nextFiles[0] || null;
  }
  try {
    const single = form.querySelector('input[type="file"][name="file"]')?.files?.[0];
    const multiple = [...(form.querySelector('input[type="file"][name="attachments"]')?.files || [])];
    if (single) {
      const previous = payload.file;
      const next = await state.backend.upload(single, type);
      if (previous && (previous.path !== next.path || previous.data_url !== next.data_url)) payload.file_versions = [{ ...previous, archived_at:new Date().toISOString() }, ...(payload.file_versions || [])].slice(0,20);
      payload.file = next;
    }
    if (multiple.length) {
      const uploaded = [];
      for (const file of multiple) uploaded.push(await state.backend.upload(file, type));
      payload.attachments = [...(payload.attachments || []), ...uploaded];
    }
    const ideaId = type === "projects" && !id ? state.pendingIdeaId : null;
    const savedRow = await state.backend.saveRecord(type, title, payload, id);
    state.pendingIdeaId = null;
    let ideaLinkWarning = false;
    if (ideaId) {
      const idea = recordById(ideaId);
      if (idea) {
        try {
          await state.backend.saveRecord("ideas", idea.title, { ...idea.payload, status: "Transformada em projeto", project_id: savedRow.id }, idea.id);
        } catch { ideaLinkWarning = true; }
      }
    }
    closeModal(); await reloadRecords();
    if (ideaId) {
      state.currentModule = "projects"; state.projectId = savedRow.id; state.projectTab = "overview";
      history.replaceState(null, "", `${appPath("projects")}/${savedRow.id}`);
    }
    renderShell();
    toast(ideaLinkWarning ? "Projeto criado, mas a ideia original não pôde ser vinculada. Você ainda pode editá-la depois." : `${config.title} salvo${config.title.endsWith("a") ? "a" : "o"} com sucesso.`);
  } catch (error) { toast(error.message || "Erro ao salvar registro.", "error"); }
}
async function reloadRecords() { state.records = await state.backend.loadRecords(); state.trash = await state.backend.loadTrash(); state.auditLogs = await state.backend.loadAuditLogs(); }

async function saveCapsuleForm(form) {
  const fd = new FormData(form); const openAt = new Date(fd.get("open_at")); const editUntil = new Date(fd.get("edit_until"));
  if (!(openAt instanceof Date) || Number.isNaN(openAt.getTime()) || Number.isNaN(editUntil.getTime())) return toast("Informe datas válidas.", "error");
  if (editUntil > openAt) return toast("O prazo de edição deve ser anterior ou igual à abertura.", "error");
  const id = state.modal.capsuleId;
  try {
    const meta = { title: String(fd.get("title")).trim(), open_at: openAt.toISOString(), edit_until: editUntil.toISOString() };
    await state.backend.saveCapsule(meta, { body: String(fd.get("body") || "") }, id);
    closeModal(); await refreshCapsules(); renderShell(); toast("Cápsula salva.");
  } catch (error) { toast(error.message || "Não foi possível salvar a cápsula.", "error"); }
}
async function refreshCapsules() { state.capsules = await state.backend.listCapsules(); }

async function confirmProjectDeletion(form) {
  const word = String(new FormData(form).get("confirmation") || "");
  if (word !== "EXCLUIR") return toast("Digite EXCLUIR exatamente como solicitado.", "error");
  const id = state.modal.id;
  try {
    await state.backend.deleteRecord(id, "projects", word); closeModal(); await reloadRecords();
    state.projectId = null; state.projectTab = "overview"; navigate(appPath("projects"), true); toast("Projeto excluído. Registros vinculados foram preservados.");
  } catch (error) { toast(error.message || "Não foi possível excluir o projeto.", "error"); }
}

async function savePortfolioDraftForm(form) {
  const fd = new FormData(form); const c = { ...state.portfolioDraft };
  for (const key of ["brand","eyebrow","firstName","lastName","intro","location","homeImage","aboutLead","contactTitle","contactLead","email","footer"]) c[key] = String(fd.get(key) || "").trim();
  c.brand = "FYG.DEV"; c.awards = c.awards || [];
  c.aboutParagraphs = String(fd.get("aboutParagraphs") || "").split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
  for (const key of ["facts","interests","photos","socials"]) {
    try { c[key] = JSON.parse(String(fd.get(key) || "[]")); if (!Array.isArray(c[key])) throw new Error(); }
    catch { return toast(`O campo ${key} precisa conter uma lista JSON válida.`, "error"); }
  }
  const versions = [{ at: new Date().toISOString(), content: structuredClone(state.portfolioDraft) }, ...(state.portfolioVersions || [])].slice(0, 20);
  try {
    await state.backend.savePortfolioDraft(c, versions); state.portfolioDraft = c; state.portfolioVersions = versions; renderShell(); toast("Rascunho salvo. Ele ainda não está público.");
  } catch (error) { toast(error.message || "Erro ao salvar rascunho.", "error"); }
}
async function savePortfolioAwardForm(form) {
  const fd = new FormData(form); const id = state.modal.id;
  const award = { id:id || Utils.uuid(), title:String(fd.get("title")||"").trim(), organization:String(fd.get("organization")||"").trim(), year:String(fd.get("year")||"").trim(), distinction:String(fd.get("distinction")||"").trim(), description:String(fd.get("description")||"").trim(), image:String(fd.get("image")||"").trim() };
  if (!award.title) return toast("Informe o título da premiação.","error");
  const current = [...(state.portfolioDraft.awards||[])]; const index = current.findIndex(x=>x.id===id);
  if (index >= 0) current[index] = award; else current.push(award);
  const content = { ...state.portfolioDraft, awards:current, brand:"FYG.DEV" };
  const versions = [{ at:new Date().toISOString(), content:structuredClone(state.portfolioDraft) }, ...(state.portfolioVersions||[])].slice(0,20);
  try { await state.backend.savePortfolioDraft(content,versions); state.portfolioDraft=content; state.portfolioVersions=versions; closeModal(); renderShell(); toast("Premiação salva no rascunho. Publique o portfólio para exibi-la."); }
  catch(error) { toast(error.message||"Não foi possível salvar a premiação.","error"); }
}

async function savePortfolioProjectForm(form) {
  const fd = new FormData(form); const id = state.modal.id; const name = String(fd.get("name")||"").trim();
  if (!name) return toast("Informe o nome do projeto.", "error");
  const isPublished = fd.has("is_published"); const pin = fd.get("pin_order") ? Number(fd.get("pin_order")) : null;
  if (pin && !isPublished) return toast("Um projeto privado não pode ser destacado.", "error");
  if (pin) {
    const occupied = state.portfolioProjects.find(x => x.id !== id && x.pin_order === pin && x.is_published);
    if (occupied) return toast(`A posição ${pin} já está ocupada. Edite o outro destaque primeiro.`, "error");
  }
  let image = String(fd.get("image")||"");
  const cover = $("#portfolio-project-image")?.files?.[0];
  if (cover) { try { const uploaded = await state.backend.upload(cover, "portfolio", "portfolio-media"); image = uploaded.public_url || uploaded.data_url || uploaded.path; } catch(error) { return toast(error.message || "Não foi possível enviar a capa.", "error"); } }
  const data = { name, category: String(fd.get("category")||""), year: String(fd.get("year")||""), description: String(fd.get("description")||""), image, technologies: Utils.parseTags(fd.get("technologies")), links: fd.get("url") ? [{ title: String(fd.get("link_title")||"More info"), url: String(fd.get("url")) }] : [] };
  const project = { slug: Utils.slug(name), data, is_published: isPublished, pin_order: pin };
  try {
    await state.backend.savePortfolioProject(project, id); state.portfolioProjects = await state.backend.listPortfolioProjects(); closeModal(); renderShell(); toast("Projeto do portfólio salvo.");
  } catch (error) { toast(error.message || "Erro ao salvar projeto.", "error"); }
}
async function saveSettingsForm(form) {
  const fd = new FormData(form);
  state.settings = { ...state.settings,
    dashboardTitle: String(fd.get("dashboardTitle")||"Seu espaço, do seu jeito"),
    accent: String(fd.get("accent")||"#a855f7"), theme: String(fd.get("theme")||"dark"),
    compact: fd.has("compact"), widgets: fd.getAll("widgets"),
    visibleModules: fd.getAll("visibleModules"),
    menuLabels: Object.fromEntries(MODULES.map(m=>[m.id,String(fd.get(`menuLabel_${m.id}`)||m.label).trim()||m.label]))
  };
  saveActiveDashboardProfile();
  try { await state.backend.saveSettings(state.settings); renderShell(); toast("Preferências sincronizadas."); }
  catch (error) { toast(error.message || "Erro ao salvar preferências.", "error"); }
}

function handleChange(event) {
  if (event.target.id === "module-search") {
    const isTasks=state.currentModule==="tasks" && !state.projectId;
    if(isTasks) state.taskSearch=event.target.value; else state.projectSearch=event.target.value;
    const position = event.target.selectionStart; const scroll = $(".workspace")?.scrollTop || 0;
    renderShell(); const field = $("#module-search"); if (field) { field.focus(); field.setSelectionRange(position,position); } if ($(".workspace")) $(".workspace").scrollTop = scroll;
  }
  if (event.target.id === "cycle-year") { state.cycleYear = Number(event.target.value); renderShell(); }
  if (event.target.id === "retrospective-year") { state.retrospectiveYear = Number(event.target.value); renderShell(); }
  if (event.target.id === "dashboard-profile") { state.settings.activeDashboardProfile=event.target.value; const profile=activeDashboardProfile(); state.settings.widgets=profile.widgets; state.settings.widgetSizes=profile.widgetSizes; persistSettingsAndRender(); }
  if (event.target.id === "calendar-view") { state.calendarView = event.target.value; renderShell(); }
  if (event.target.matches("[data-custom-check]")) toggleCustomCheck(event.target.dataset.customCheck,Number(event.target.dataset.block),Number(event.target.dataset.item),event.target.checked);
  if (event.target.id === "backup-import" && event.target.files?.[0]) importBackup(event.target.files[0]);
  if (event.target.id === "portfolio-image-file" && event.target.files?.[0]) uploadPortfolioImage(event.target.files[0]);
  if (event.target.id === "portfolio-photos-files" && event.target.files?.length) uploadPortfolioPhotos([...event.target.files]);
  if (event.target.id === "portfolio-award-image-file" && event.target.files?.[0]) uploadAwardImage(event.target.files[0]);
  if (event.target.id === "portfolio-project-image" && event.target.files?.[0]) { const f=event.target.files[0]; const input=$("#portfolio-project-image-path"); if(input) { input.dataset.pendingFile="true"; input.dataset.pendingName=f.name; } toast(`A capa “${f.name}” será enviada ao salvar o projeto.`); }
  if (event.target.matches("#catalog-search, #catalog-filter, #catalog-sort")) return;
}

async function handleClick(event) {
  const target = event.target.closest("[data-nav],[data-action],[data-edit-record],[data-delete-record],[data-open-project],[data-project-tab],[data-edit-portfolio-project],[data-delete-portfolio-project],[data-edit-portfolio-award],[data-delete-portfolio-award],[data-activity-date],[data-archive-select],[data-calendar-date],[data-heat-date],[data-color],[data-search-record]");
  if (!target) return;
  if (target.dataset.color) {
    const input = $(`#field-${target.dataset.colorTarget}`); if (input) input.value = target.dataset.color; return;
  }
  if (target.dataset.searchRecord) {
    const row = recordById(target.dataset.searchRecord);
    closeSearch();
    if (!row) return;
    const project = row.payload?.project_id ? recordById(row.payload.project_id) : null;
    if (project) {
      state.currentModule = "projects"; state.projectId = project.id;
      state.projectTab = ({ tasks: "tasks", materials: "materials", project_docs: "docs", memories: "timeline", project_links: "links", project_logs:"journal", project_milestones:"milestones", project_versions:"versions", project_decisions:"decisions", project_issues:"issues", project_files:"files", project_time_entries:"time" })[row.record_type] || "overview";
    } else {
      state.currentModule = MODULES.some(m => m.id === row.record_type) ? row.record_type : "dashboard";
      state.projectId = null;
    }
    renderShell();
    openRecordForm(row.record_type, row, project?.id || null);
    return;
  }
  if (target.dataset.nav) {
    state.projectId = null; state.projectTab = "overview"; state.projectSearch = ""; navigate(appPath(target.dataset.nav)); return;
  }
  if (target.dataset.openProject) { state.projectId = target.dataset.openProject; state.projectTab = "overview"; navigate(`${appPath("projects")}/${state.projectId}`); return; }
  if (target.dataset.projectTab) { state.projectTab = target.dataset.projectTab; renderShell(); return; }
  if (target.dataset.editRecord) { const row = recordById(target.dataset.editRecord); if (row) openRecordForm(row.record_type, row); return; }
  if (target.dataset.deleteRecord) {
    const row = recordById(target.dataset.deleteRecord); if (!row) return;
    if (row.record_type === "projects") { openDeleteProjectModal(row.id); return; }
    if (!confirm(`Mover “${row.title}” para a lixeira? O conteúdo poderá ser restaurado depois.`)) return;
    try { await state.backend.deleteRecord(row.id, row.record_type); await reloadRecords(); renderShell(); toast("Registro enviado para a lixeira."); }
    catch (error) { toast(error.message || "Erro ao excluir.", "error"); }
    return;
  }
  if (target.dataset.editPortfolioProject) { openPortfolioProjectForm(target.dataset.editPortfolioProject); return; }
  if (target.dataset.deletePortfolioProject) {
    if (!confirm("Excluir este projeto do catálogo do portfólio?")) return;
    try { await state.backend.deletePortfolioProject(target.dataset.deletePortfolioProject); state.portfolioProjects = await state.backend.listPortfolioProjects(); renderShell(); toast("Projeto removido do catálogo."); }
    catch (error) { toast(error.message || "Erro ao excluir projeto público.", "error"); }
    return;
  }
  if (target.dataset.editPortfolioAward) { openPortfolioAwardForm(target.dataset.editPortfolioAward); return; }
  if (target.dataset.deletePortfolioAward) {
    const awards=[...(state.portfolioDraft.awards||[])]; const idx=awards.findIndex((a,i)=>String(a.id||i)===String(target.dataset.deletePortfolioAward));
    if(idx<0) return;
    if(!confirm(`Remover a premiação “${awards[idx].title}” do rascunho do portfólio?`)) return;
    awards.splice(idx,1); const content={...state.portfolioDraft,awards}; const versions=[{at:new Date().toISOString(),content:structuredClone(state.portfolioDraft)},...(state.portfolioVersions||[])].slice(0,20);
    try{await state.backend.savePortfolioDraft(content,versions);state.portfolioDraft=content;state.portfolioVersions=versions;renderShell();toast("Premiação removida do rascunho. Publique para atualizar o site.");}catch(error){toast(error.message||"Erro ao remover premiação.","error");}
    return;
  }
  if (target.dataset.archiveSelect) { if(target.checked) state.archiveSelection.add(target.dataset.archiveSelect); else state.archiveSelection.delete(target.dataset.archiveSelect); const scroll=$(".workspace")?.scrollTop||0;renderShell();if($(".workspace")) $(".workspace").scrollTop=scroll;return; }
  if (target.dataset.activityDate) {
    const d=target.dataset.activityDate; const rows=state.records.filter(r=>String(r.created_at||"").slice(0,10)===d||String(r.updated_at||"").slice(0,10)===d); const detail=$("#activity-day-detail");
    if(detail) detail.innerHTML=`<div class="panel-heading"><div><p class="eyebrow">${Utils.date(d)}</p><h2>Atividade registrada</h2></div><span class="muted">${rows.length} item(ns)</span></div><div class="mini-list">${rows.map(r=>`<div><span>${E(r.title)}</span><small>${E(labelFor(r.record_type))}</small></div>`).join("")||`<p class="muted">Nenhuma alteração neste dia.</p>`}</div>`;
    return;
  }
  if (target.dataset.calendarDate) { state.calendarSelectedDate = target.dataset.calendarDate; state.month = new Date(`${target.dataset.calendarDate}T12:00:00`); openRecordForm("calendar", null); const date = $("#record-form input[name=start_at]"); if (date) date.value = `${target.dataset.calendarDate}T09:00`; return; }
  if (target.dataset.heatDate) {
    const d = target.dataset.heatDate; const rows = state.records.filter(r => Utils.localDate(new Date(r.created_at)) === d);
    toast(`${Utils.date(d)}: ${rows.length} registro(s).`); return;
  }
  if (target.dataset.action === "quick-create-type") {
    const type = target.dataset.type; closeModal(); openRecordForm(type); return;
  }
  if (target.dataset.action === "save-widgets") {
    state.settings.widgets = $$('input[name="widgetOption"]:checked').map(x=>x.value);
    await persistSettingsAndRender(); return;
  }
  if (target.dataset.action === "close-search") { if (event.target === target) closeSearch(); return; }
  const action = target.dataset.action;
  if (!action) return;
  switch (action) {
    case "close-modal": if (event.target === target || target.classList.contains("icon-button") || target.classList.contains("btn")) closeModal(); break;
    case "open-sidebar": $("#sidebar")?.classList.add("open"); break;
    case "close-sidebar": $("#sidebar")?.classList.remove("open"); break;
    case "logout": await state.backend.signOut(); state.records = []; navigate("/foygios/login", true); break;
    case "local-login": state.backend.saveSession({ local: true, user: { email: "local@foygios.local" } }); navigate(appPath(), true); break;
    case "recover-password": {
      const email = prompt("Informe o e-mail da conta para receber o link de recuperação:");
      if (!email) break;
      try { await state.backend.recover(email); toast("Se a conta existir, o link de recuperação será enviado."); } catch (error) { toast(error.message || "Erro ao solicitar recuperação.", "error"); }
      break;
    }
    case "new-record": openRecordForm(target.dataset.type, null, target.dataset.project || null); break;
    case "quick-create": openQuickCreate(); break;
    case "toggle-task": await toggleTask(target.dataset.id); break;
    case "task-filter": state.taskFilter=target.dataset.filter||"all";renderShell();break;
    case "goal-progress": await updateGoalProgress(target.dataset.id,Number(target.dataset.delta));break;
    case "goal-checkin": await checkinGoal(target.dataset.id);break;
    case "toggle-subtask": await toggleSubtask(target.dataset.id, Number(target.dataset.index)); break;
    case "use-template": useTemplate(target.dataset.id); break;
    case "idea-to-project": convertIdeaToProject(target.dataset.id); break;
    case "start-project-timer": await updateProjectTimer(target.dataset.id, "start"); break;
    case "stop-project-timer": await updateProjectTimer(target.dataset.id, "stop"); break;
    case "habit-checkin": await checkinHabit(target.dataset.id); break;
    case "toggle-habit-date": await toggleHabitDate(target.dataset.id,target.dataset.date); break;
    case "calendar-prev": shiftCalendar(-1); renderShell(); break;
    case "calendar-next": shiftCalendar(1); renderShell(); break;
    case "calendar-today": state.month = new Date(new Date().getFullYear(), new Date().getMonth(), 1); state.calendarSelectedDate = dateOnly(); renderShell(); break;
    case "skip-event-date": {const row=recordById(target.dataset.id);if(row){const dates=[...(row.payload?.skipped_dates||[]),target.dataset.date];await state.backend.saveRecord("calendar",row.title,{...row.payload,skipped_dates:[...new Set(dates)]},row.id);await reloadRecords();renderShell();toast("Ocorrência ignorada nesta data.");}break;}
    case "add-widget": openWidgetPicker(); break;
    case "remove-widget": state.settings.widgets = state.settings.widgets.filter(x => x !== target.dataset.id); await persistSettingsAndRender(); break;
    case "open-search": openSearch(); break;
    case "publish-portfolio": await publishPortfolio(); break;
    case "new-portfolio-project": openPortfolioProjectForm(); break;
    case "upload-portfolio-image": $("#portfolio-image-file")?.click(); break;
    case "upload-portfolio-photos": $("#portfolio-photos-files")?.click(); break;
    case "restore-portfolio-version": await restorePortfolioVersion(Number(target.dataset.index)); break;
    case "backup-export": await exportBackup(); break;
    case "generate-review": await generateWeeklyReview(); break;
    case "edit-weekly-review": openWeeklyReviewEditor(target.dataset.id || ""); break;
    case "export-weekly-review": exportWeeklyReview(target.dataset.id || ""); break;
    case "create-cycle": openRecordForm("cycles", null); setTimeout(()=>{ const field=$("#record-form input[name=year]"); if(field) field.value=target.dataset.year || new Date().getFullYear(); },0); break;
    case "prepare-next-cycle": state.cycleYear=Number(target.dataset.year)||new Date().getFullYear()+1; renderShell(); break;
    case "export-year": { const pdf=await buildRetrospective(Number(target.dataset.year), state.records); downloadBlob(pdf,`retrospectiva-${target.dataset.year}.pdf`); break; }
    case "export-retrospective": exportAnnualRetrospective(Number(state.retrospectiveYear||new Date().getFullYear())); break;
    case "export-project": openProjectExportDialog(target.dataset.id); break;
    case "delete-project": openDeleteProjectModal(target.dataset.id); break;
    case "new-capsule": openCapsuleForm(); break;
    case "edit-capsule": await openCapsuleForm(target.dataset.id); break;
    case "view-capsule": viewCapsule(target.dataset.id); break;
    case "download-file": await downloadRecordFile(target.dataset.id); break;
    case "download-file-version": await downloadRecordFile(target.dataset.id, Number(target.dataset.index)); break;
    case "show-file-versions": showFileVersions(target.dataset.id); break;
    case "pick-image": renderImageAssetPicker(target.dataset.target); break;
    case "pick-photo-from-files": renderImageAssetPicker("photos", true); break;
    case "choose-portfolio-asset": await choosePortfolioAsset(target.dataset.index); break;
    case "close-asset-picker": if(event.target===target || target.classList.contains("icon-button") || target.classList.contains("btn")){ $("#asset-picker-root").innerHTML=""; state.imagePickerTarget=null; } break;
    case "upload-project-image": $("#portfolio-project-image")?.click(); break;
    case "upload-award-image": $("#portfolio-award-image-file")?.click(); break;
    case "new-portfolio-award": openPortfolioAwardForm(); break;
    case "open-custom-page": state.customPageId=target.dataset.id;renderShell();break;
    case "close-custom-page": state.customPageId=null;renderShell();break;
    case "add-custom-block": openCustomBlockForm(target.dataset.id);break;
    case "move-custom-block": {const row=recordById(target.dataset.page);if(row){const blocks=[...(row.payload?.blocks||[])];const i=Number(target.dataset.index),j=target.dataset.dir==="up"?i-1:i+1;if(i>=0&&j>=0&&j<blocks.length){[blocks[i],blocks[j]]=[blocks[j],blocks[i]];await state.backend.saveRecord("pages",row.title,{...row.payload,blocks},row.id);await reloadRecords();renderShell();}}break;}
    case "delete-custom-block": {const row=recordById(target.dataset.page);if(row&&confirm("Remover este bloco da página?")){const blocks=[...(row.payload?.blocks||[])];blocks.splice(Number(target.dataset.index),1);await state.backend.saveRecord("pages",row.title,{...row.payload,blocks},row.id);await reloadRecords();renderShell();toast("Bloco removido.");}break;}
    case "create-dashboard-profile": createDashboardProfile(); break;
    case "manage-dashboard-profile": manageDashboardProfile(); break;
    case "rename-dashboard-profile": renameDashboardProfile(); break;
    case "duplicate-dashboard-profile": duplicateDashboardProfile(); break;
    case "delete-dashboard-profile": deleteDashboardProfile(); break;
    case "request-notifications": await requestBrowserNotifications(); break;
    case "archive-view-active": state.archiveView="active";state.archiveSelection.clear();renderShell();break;
    case "archive-view-archived": state.archiveView="archived";state.archiveSelection.clear();renderShell();break;
    case "archive-select-all": { const active=state.records.filter(r=>Boolean(r.payload?.archived)===(state.archiveView==="archived")&&r.record_type!=="projects");active.forEach(r=>state.archiveSelection.add(r.id));renderShell();break; }
    case "archive-clear-selection": state.archiveSelection.clear();renderShell();break;
    case "archive-bulk-toggle": await applyArchiveSelection(state.archiveView==="archived"?"restore":"archive");break;
    case "archive-bulk-delete": await applyArchiveSelection("delete");break;
    case "capture-year-snapshot": await captureYearSnapshot(Number(target.dataset.year)||new Date().getFullYear());break;
    case "carry-forward-project": {const row=recordById(target.dataset.id);if(row){const years=[...(row.payload?.years||[]).map(Number),Number(target.dataset.year)];await state.backend.saveRecord("projects",row.title,{...row.payload,years:[...new Set(years)].sort()},row.id);await reloadRecords();renderShell();toast(`Projeto vinculado a ${target.dataset.year}.`);}break;}
    case "move-menu": { const order=[...(state.settings.menuOrder||MODULES.map(m=>m.id))];const i=order.indexOf(target.dataset.id);const j=target.dataset.dir==="up"?i-1:i+1;if(i>=0&&j>=0&&j<order.length){[order[i],order[j]]=[order[j],order[i]];state.settings.menuOrder=order;await persistSettingsAndRender();}break; }
    case "restore-record": await restoreRecord(target.dataset.id); break;
    case "permanent-delete-record": await permanentDeleteRecord(target.dataset.id); break;
    case "open-related-record": { const r=recordById(target.dataset.id); if(r){ closeModal(); openRecordForm(r.record_type,r); } break; }
    case "backup-import": $("#backup-import")?.click(); break;
  }
}

function openQuickCreate() {
  const options = ["tasks","projects","journal","knowledge","ideas","calendar","goals","habits"];
  state.modal = { type: "quick-create" };
  $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card narrow-modal" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">AÇÃO RÁPIDA</p><h2>O que você deseja criar?</h2></div><button class="icon-button" data-action="close-modal">×</button></div><div class="quick-create-grid">${options.map(type=>`<button data-action="quick-create-type" data-type="${type}"><span>${E(ENTITY_CONFIG[type]?.icon||"＋")}</span><strong>${E(ENTITY_CONFIG[type]?.title||type)}</strong><small>${E(labelFor(type))}</small></button>`).join("")}</div></section></div>`;
}
function openWidgetPicker() {
  state.modal = { type: "widgets" };
  $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card narrow-modal" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">DASHBOARD</p><h2>Adicionar widgets</h2></div><button class="icon-button" data-action="close-modal">×</button></div><div class="check-list">${WIDGETS.map(w=>`<label class="check-row"><input type="checkbox" name="widgetOption" value="${w.id}" ${(state.settings.widgets||[]).includes(w.id) ? "checked" : ""}><span><strong>${E(w.title)}</strong><small>${E(w.description)}</small></span></label>`).join("")}</div><div class="modal-actions"><button class="btn secondary" data-action="close-modal">Cancelar</button><button class="btn primary" data-action="save-widgets">Salvar widgets</button></div></section></div>`;
}
function openSearch() {
  state.searchOpen = true; state.searchTerm = "";
  $("#search-root").innerHTML = `<div class="search-backdrop" data-action="close-search"><section class="command-palette" role="dialog" aria-modal="true"><div class="command-input"><span>⌕</span><input id="global-search" placeholder="Pesquisar ou executar um comando..." autocomplete="off"><kbd>ESC</kbd></div><div id="search-results" class="command-results">${searchResultsMarkup("")}</div><div class="command-footer"><span>↑ ↓ navegar · Enter abrir · ESC fechar</span><span>FOYGI COMMAND</span></div></section></div>`;
  setTimeout(() => $("#global-search")?.focus(), 50);
}
function searchResultsMarkup(term) {
  const value = String(term || "").toLowerCase();
  const modules = MODULES.filter(m => !value || `${m.label} ${m.id}`.toLowerCase().includes(value)).slice(0, 4).map(m=>`<button class="command-item" data-nav="${m.id}"><span class="nav-icon">${m.icon}</span><span><strong>${E(m.label)}</strong><small>Abrir módulo</small></span><kbd>↵</kbd></button>`);
  const records = state.records.filter(r=>!value || `${r.title} ${JSON.stringify(r.payload)}`.toLowerCase().includes(value)).slice(0, 8).map(r=>`<button class="command-item" data-search-record="${r.id}"><span class="command-record-icon">${E(ENTITY_CONFIG[r.record_type]?.icon || "·")}</span><span><strong>${E(r.title)}</strong><small>${E(labelFor(r.record_type))}</small></span><kbd>↵</kbd></button>`);
  const actions = !value ? `<button class="command-item" data-action="quick-create"><span class="command-record-icon">＋</span><span><strong>Criar registro</strong><small>Nova tarefa, nota, projeto...</small></span><kbd>↵</kbd></button>` : "";
  return `<div class="command-section-label">NAVEGAÇÃO</div>${modules.join("") || `<p class="command-empty">Nenhum módulo encontrado.</p>`}<div class="command-section-label">REGISTROS</div>${records.join("") || `<p class="command-empty">Nenhum registro encontrado.</p>`}${actions}`;
}
function closeSearch() { state.searchOpen = false; $("#search-root").innerHTML = ""; }

async function toggleTask(id) {
  const row = recordById(id); if (!row) return;
  const completing = row.payload?.status !== "Concluída";
  const payload = { ...row.payload, status: completing ? "Concluída" : "A fazer" };
  try {
    await state.backend.saveRecord("tasks", row.title, payload, id);
    if (completing && payload.recurrence && payload.recurrence !== "Não se repete" && !payload.next_instance_created) {
      const nextDate = new Date(`${String(payload.due_at || dateOnly()).slice(0,10)}T12:00:00`);
      if (payload.recurrence === "Diária") nextDate.setDate(nextDate.getDate()+1);
      if (payload.recurrence === "Semanal") nextDate.setDate(nextDate.getDate()+7);
      if (payload.recurrence === "Mensal") nextDate.setMonth(nextDate.getMonth()+1);
      if (payload.recurrence === "Anual") nextDate.setFullYear(nextDate.getFullYear()+1);
      const nextPayload = { ...payload, status:"A fazer", due_at:Utils.localDate(nextDate) };
      delete nextPayload.next_instance_created;
      await state.backend.saveRecord("tasks", row.title, nextPayload);
      payload.next_instance_created = true;
      await state.backend.saveRecord("tasks", row.title, payload, id);
    }
    await reloadRecords(); renderShell();
  } catch (error) { toast(error.message || "Erro ao atualizar tarefa.", "error"); }
}
async function toggleSubtask(id, index) {
  const row=recordById(id); if(!row || !Array.isArray(row.payload?.subtasks) || !row.payload.subtasks[index]) return;
  const subtasks=row.payload.subtasks.map((item,i)=>i===index?{...item,done:!item.done}:item);
  try { await state.backend.saveRecord("tasks",row.title,{...row.payload,subtasks},id); await reloadRecords(); renderShell(); }
  catch(error) { toast(error.message || "Não foi possível atualizar a subtarefa.","error"); }
}
function useTemplate(id) {
  const row=recordById(id); if(!row) return;
  const map={"Projeto":"projects","Tarefa":"tasks","Nota":"knowledge","Diário":"journal","Documentação":"project_docs","Página":"pages"};
  const type=map[row.payload?.template_type]; if(!type) return toast("O tipo deste modelo não é compatível.","error");
  try {
    const preset=typeof row.payload?.template_json === "string" ? JSON.parse(row.payload.template_json || "{}") : (row.payload?.template_json || {});
    if(!preset || typeof preset !== "object" || Array.isArray(preset)) throw new Error();
    state.pendingTemplatePayload=preset; openRecordForm(type); toast(`Modelo “${row.title}” aplicado. Revise os campos e salve.`);
  } catch { toast("O JSON do modelo está inválido.","error"); }
}
function convertIdeaToProject(id) {
  const idea = recordById(id); if (!idea) return;
  if (idea.payload?.status === "Transformada em projeto") return toast("Esta ideia já foi marcada como projeto.", "error");
  state.pendingIdeaId = id;
  state.pendingTemplatePayload = { description: idea.payload?.description || "", category: idea.payload?.category || "Ideia", status: "Planejamento", goals: "" };
  openRecordForm("projects");
  toast("A ideia foi usada como ponto de partida. Salve o projeto para concluir a conversão.");
}

async function checkinHabit(id) {
  const row = recordById(id); if (!row) return;
  const checkins = [...(row.payload?.checkins || [])]; const today = dateOnly();
  const index = checkins.indexOf(today); if (index >= 0) checkins.splice(index,1); else checkins.push(today);
  try { await state.backend.saveRecord("habits", row.title, { ...row.payload, checkins: checkins.sort() }, id); await reloadRecords(); renderShell(); }
  catch (error) { toast(error.message || "Erro ao registrar hábito.", "error"); }
}
async function updateProjectTimer(id, action) {
  const row = recordById(id); if (!row || row.record_type !== "projects") return;
  const payload = { ...(row.payload || {}) };
  if (action === "start") {
    if (payload.timer_started_at) return toast("O cronômetro deste projeto já está em execução.", "error");
    payload.timer_started_at = new Date().toISOString();
  } else {
    if (!payload.timer_started_at) return toast("Não há cronômetro em execução.", "error");
    const started = new Date(payload.timer_started_at);
    const ended = new Date(); const seconds = Math.max(0, Math.floor((ended-started)/1000));
    payload.total_seconds = Number(payload.total_seconds || 0) + seconds;
    payload.time_entries = [...(payload.time_entries || []), { started_at:payload.timer_started_at, ended_at:ended.toISOString(), seconds }];
    delete payload.timer_started_at;
  }
  try { await state.backend.saveRecord("projects", row.title, payload, id); await reloadRecords(); renderShell(); toast(action === "start" ? "Cronômetro iniciado." : "Tempo registrado no projeto."); }
  catch(error) { toast(error.message || "Não foi possível atualizar o cronômetro.", "error"); }
}
function shiftCalendar(direction) {
  if (state.calendarView === "year") {
    state.month = new Date(state.month.getFullYear()+direction, 0, 1);
    const selected = new Date(`${state.calendarSelectedDate || dateOnly()}T12:00:00`);
    selected.setFullYear(selected.getFullYear()+direction);
    state.calendarSelectedDate = dateOnly(selected);
  } else if (state.calendarView === "day") {
    const d = new Date(`${state.calendarSelectedDate || dateOnly()}T12:00:00`); d.setDate(d.getDate()+direction); state.calendarSelectedDate = dateOnly(d); state.month = new Date(d.getFullYear(),d.getMonth(),1);
  } else if (state.calendarView === "week") {
    const d = new Date(`${state.calendarSelectedDate || dateOnly()}T12:00:00`); d.setDate(d.getDate()+7*direction); state.calendarSelectedDate = dateOnly(d); state.month = new Date(d.getFullYear(),d.getMonth(),1);
  } else state.month = new Date(state.month.getFullYear(), state.month.getMonth()+direction, 1);
}

async function persistSettingsAndRender() {
  saveActiveDashboardProfile();
  try { await state.backend.saveSettings(state.settings); renderShell(); }
  catch (error) { toast(error.message || "Erro ao salvar configurações.", "error"); }
}
function handleDragStart(event) {
  const card = event.target.closest("[data-widget]"); if (!card) return;
  event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", card.dataset.widget); card.classList.add("dragging");
}
function handleDrop(event) {
  const card = event.target.closest("[data-widget]");
  if (!card) return;
  event.preventDefault(); const source = event.dataTransfer.getData("text/plain"); const dest = card.dataset.widget;
  if (!source || source === dest) return;
  const widgets = [...state.settings.widgets]; const from = widgets.indexOf(source); const to = widgets.indexOf(dest);
  if (from < 0 || to < 0) return;
  widgets.splice(from,1); widgets.splice(to,0,source); state.settings.widgets = widgets; saveActiveDashboardProfile(); persistSettingsAndRender();
}

async function publishPortfolio() {
  if (!confirm("Publicar agora o rascunho do portfólio? O conteúdo atual ficará visível publicamente.")) return;
  const pins = state.portfolioProjects.filter(p=>p.is_published && p.pin_order);
  if (pins.length > 3) return toast("O portfólio permite no máximo três destaques.", "error");
  try {
    await state.backend.publishPortfolio(state.portfolioDraft);
    toast("Portfólio publicado. As alterações já estão disponíveis no site público.");
  } catch (error) { toast(error.message || "Falha ao publicar.", "error"); }
}
async function restorePortfolioVersion(index) {
  const version = state.portfolioVersions[index]; if (!version?.content) return;
  if (!confirm(`Restaurar a versão de ${Utils.datetime(version.at)} como rascunho?`)) return;
  const current = { at: new Date().toISOString(), content: structuredClone(state.portfolioDraft) };
  const versions = [current, ...state.portfolioVersions].slice(0,20);
  try { await state.backend.savePortfolioDraft(version.content, versions); state.portfolioDraft = version.content; state.portfolioVersions = versions; renderShell(); toast("Versão restaurada como rascunho. Publique para torná-la pública."); }
  catch (error) { toast(error.message || "Falha ao restaurar versão.", "error"); }
}
async function uploadPortfolioImage(file) {
  if (!file.type.startsWith("image/")) return toast("Selecione uma imagem.", "error");
  try {
    const uploaded = await state.backend.upload(file, "portfolio", "portfolio-media");
    state.portfolioDraft.homeImage = uploaded.public_url || uploaded.data_url || uploaded.path;
    const field = $("#portfolio-form input[name=homeImage]"); if (field) field.value = state.portfolioDraft.homeImage;
    toast("Imagem enviada. Salve o rascunho para manter a alteração.");
  } catch (error) { toast(error.message || "Falha ao enviar imagem.", "error"); }
}
async function uploadAwardImage(file) {
  if (!file.type.startsWith("image/")) return toast("Selecione uma imagem.","error");
  try { const uploaded=await state.backend.upload(file,"portfolio","portfolio-media"); const field=$("#portfolio-award-image"); if(field) field.value=uploaded.public_url||uploaded.data_url||uploaded.path; toast("Imagem da premiação enviada. Salve a premiação para confirmar."); }
  catch(error) { toast(error.message||"Falha ao enviar imagem.","error"); }
}
async function uploadPortfolioPhotos(files) {
  try {
    const uploadedRows = [];
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      const uploaded = await state.backend.upload(file, "portfolio", "portfolio-media");
      uploadedRows.push({ src:uploaded.public_url || uploaded.data_url || uploaded.path, alt:file.name, caption:"" });
    }
    state.portfolioDraft.photos = [...(state.portfolioDraft.photos || []), ...uploadedRows];
    const field = $("#portfolio-form textarea[name=photos]");
    if (field) field.value = JSON.stringify(state.portfolioDraft.photos,null,2);
    toast(`${uploadedRows.length} fotografia(s) adicionada(s). Salve o rascunho para manter as alterações.`);
  } catch (error) { toast(error.message || "Falha ao enviar fotografias.", "error"); }
}

async function viewCapsule(id) {
  const c = state.capsules.find(x=>x.id===id); if (!c) return;
  try {
    const content = await state.backend.capsuleContent(id);
    state.modal = { type: "view-capsule" };
    $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">CÁPSULA DESBLOQUEADA</p><h2>${E(c.title)}</h2></div><button class="icon-button" data-action="close-modal">×</button></div><div class="capsule-letter">${markdown(content.body || "Sem conteúdo.")}</div><p class="field-hint">Aberta em ${Utils.datetime(c.open_at)} · histórico preservado.</p><div class="modal-actions"><button class="btn primary" data-action="close-modal">Fechar</button></div></section></div>`;
  } catch (error) { toast(error.message || "O conteúdo ainda está bloqueado pelo servidor.", "error"); }
}

async function saveWeeklyReviewFor(start) {
  const end = new Date(start); end.setDate(start.getDate()+6);
  const startKey = dateOnly(start); const endKey = dateOnly(end);
  const inPeriod = value => { const d = String(value || "").slice(0,10); return d >= startKey && d <= endKey; };
  const completed = moduleRecords("tasks").filter(t=>t.payload?.status === "Concluída" && inPeriod(t.updated_at));
  const pending = moduleRecords("tasks").filter(t=>t.payload?.status !== "Concluída");
  const projects = moduleRecords("projects").filter(p=>inPeriod(p.updated_at));
  const habitChecks = moduleRecords("habits").reduce((n,h)=>n+(h.payload?.checkins||[]).filter(inPeriod).length,0);
  const memories = [...moduleRecords("journal"),...moduleRecords("memories")].filter(m=>inPeriod(m.payload?.event_date || m.created_at));
  const summary = `Semana de ${Utils.date(startKey)} a ${Utils.date(endKey)}\n\nTarefas concluídas: ${completed.length}\nPendências atuais: ${pending.length}\nProjetos atualizados: ${projects.length}\nCheck-ins de hábitos: ${habitChecks}\nMemórias registradas: ${memories.length}\n\nTarefas concluídas:\n${completed.map(t=>`- ${t.title}`).join("\n") || "- Nenhuma tarefa concluída nesta semana."}\n\nPendências:\n${pending.slice(0,15).map(t=>`- ${t.title}`).join("\n") || "- Nenhuma pendência."}\n\nProjetos atualizados:\n${projects.map(p=>`- ${p.title}`).join("\n") || "- Nenhum projeto atualizado."}`;
  const existing = moduleRecords("reviews").find(r=>r.payload?.week_start === startKey);
  const prior=existing?.payload||{};
  const metrics={completed:completed.length,pending:pending.length,projects:projects.length,habitChecks,memories:memories.length};
  const payload={...prior,week_start:startKey,content:summary,metrics,highlights:prior.highlights||`${completed.length} tarefas concluídas; ${habitChecks} check-ins.`,challenges:prior.challenges||"",next_week:prior.next_week||""};
  const saved = await state.backend.saveRecord("reviews", existing?.title || `Revisão ${startKey}`, payload, existing?.id || null);
  if(existing){const i=state.records.findIndex(r=>r.id===saved.id);if(i>=0)state.records[i]=saved;else state.records.unshift(saved);}else state.records.unshift(saved);
  return saved;
}
async function ensurePreviousWeekReview() {
  const start = Utils.mondayStart(); start.setDate(start.getDate()-7);
  const key = dateOnly(start);
  if (moduleRecords("reviews").some(r=>r.payload?.week_start === key)) return;
  try { await saveWeeklyReviewFor(start); }
  catch (error) { console.warn("Revisão semanal automática não pôde ser salva:", error.message); }
}
async function generateWeeklyReview() {
  const start = Utils.mondayStart();
  try {
    await saveWeeklyReviewFor(start);
    await reloadRecords(); state.currentModule="reviews"; navigate(appPath("reviews"), true); toast("Revisão semanal gerada e salva.");
  } catch (error) { toast(error.message || "Falha ao salvar revisão.", "error"); }
}

async function restoreRecord(id) {
  try { await state.backend.restoreRecord(id); await reloadRecords(); state.trash = await state.backend.loadTrash(); state.auditLogs = await state.backend.loadAuditLogs(); renderShell(); toast("Registro restaurado."); }
  catch (error) { toast(error.message || "Falha ao restaurar registro.", "error"); }
}
async function permanentDeleteRecord(id) {
  const row = state.trash.find(x=>x.id===id); if(!row) return;
  if(!confirm(`Excluir definitivamente “${row.title}”? Os arquivos no Storage não serão removidos automaticamente.`)) return;
  try { await state.backend.hardDeleteRecord(id); state.trash = await state.backend.loadTrash(); renderShell(); toast("Registro apagado definitivamente."); }
  catch (error) { toast(error.message || "Falha ao excluir definitivamente.", "error"); }
}

async function exportBackup() {
  try {
    const records = [...state.records, ...(state.trash || [])].map(row => structuredClone(row));
    const files = [];
    const filePathByKey = new Map();
    const safePart = value => Utils.slug(value || "arquivo").slice(0,60) || "arquivo";
    const captureFile = async (file, folder) => {
      if (!file) return file;
      const key = file.path ? `${file.bucket || "private-files"}:${file.path}` : file.legacy_blob_id ? `legacy:${file.legacy_blob_id}` : file.data_url || `${file.name}:${file.size}`;
      if (filePathByKey.has(key)) return { ...file, path: null, data_url: null, archive_path: filePathByKey.get(key) };
      let blob = null;
      if (file.data_url) blob = dataUrlToBlob(file.data_url);
      else if (file.legacy_blob_id) blob = await resolveLegacyBlob(file.legacy_blob_id);
      else if (file.path) {
        const url = await state.backend.signedUrl(file.path, 3600, file.bucket || "private-files");
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Não foi possível incluir o anexo “${file.name || "arquivo"}” no backup.`);
        blob = await response.blob();
      }
      if (!blob) return file;
      const name = String(file.name || "arquivo").replace(/[\\/:*?"<>|]/g, "_");
      const archivePath = `Arquivos/${safePart(folder)}/${name}`;
      let uniquePath = archivePath, suffix = 2;
      while (files.some(entry => entry.name === uniquePath)) {
        const dot = archivePath.lastIndexOf(".");
        uniquePath = dot > archivePath.lastIndexOf("/") ? `${archivePath.slice(0,dot)}-${suffix}${archivePath.slice(dot)}` : `${archivePath}-${suffix}`;
        suffix++;
      }
      files.push({ name: uniquePath, blob }); filePathByKey.set(key, uniquePath);
      return { ...file, path: null, data_url: null, archive_path: uniquePath };
    };
    for (const row of records) {
      const payload = row.payload || {};
      if (payload.file) payload.file = await captureFile(payload.file, `${row.record_type}-${row.id}`);
      if (Array.isArray(payload.file_versions)) {
        payload.file_versions = await Promise.all(payload.file_versions.map(file => captureFile(file, `${row.record_type}-${row.id}-versions`)));
      }
      if (Array.isArray(payload.attachments)) {
        payload.attachments = await Promise.all(payload.attachments.map(file => captureFile(file, `${row.record_type}-${row.id}-attachments`)));
      }
    }
    const assetMap = {};
    const capturePortfolioAsset = async src => {
      if (!src || assetMap[src] || /^(?:\/?images\/|data:image\/)/.test(src) && !src.startsWith("data:")) return;
      let blob = null, bucket = "portfolio-media", name = "portfolio-image";
      if (src.startsWith("data:")) blob = dataUrlToBlob(src);
      else {
        const marker = "/storage/v1/object/public/portfolio-media/";
        const at = src.indexOf(marker);
        if (at >= 0) {
          const path = decodeURIComponent(src.slice(at + marker.length).split("?")[0]);
          name = path.split("/").pop() || name;
          const response = await fetch(src);
          if (response.ok) blob = await response.blob();
        }
      }
      if (!blob) return;
      const archivePath = `Arquivos/portfolio/${files.length+1}-${String(name).replace(/[\\/:*?"<>|]/g,"_")}`;
      files.push({ name: archivePath, blob }); assetMap[src] = { archive_path: archivePath, bucket, name, mime: blob.type || "image/jpeg" };
    };
    const draft = structuredClone(state.portfolioDraft);
    await capturePortfolioAsset(draft.homeImage);
    for (const photo of draft.photos || []) await capturePortfolioAsset(photo.src);
    for (const award of draft.awards || []) await capturePortfolioAsset(award.image);
    const portfolioProjects = structuredClone(state.portfolioProjects || []);
    for (const project of portfolioProjects) await capturePortfolioAsset(project.data?.image);
    const capsules = [];
    if (state.backend.enabled) {
      for (const capsule of state.capsules || []) {
        const openAt = new Date(capsule.open_at).getTime();
        const editUntil = new Date(capsule.edit_until).getTime();
        const canReadByPolicy = Date.now() < editUntil || Date.now() >= openAt;
        let content = null;
        if (canReadByPolicy) {
          try { content = await state.backend.capsuleContent(capsule.id); } catch { content = null; }
        }
        capsules.push({ title: capsule.title, open_at: capsule.open_at, edit_until: capsule.edit_until, content, content_exported: canReadByPolicy && content !== null });
      }
    }
    const backup = {
      product: "FoygiOS", version: 2, exported_at: new Date().toISOString(),
      settings: state.settings, records, trash: [], portfolioDraft: draft,
      portfolioVersions: state.portfolioVersions, portfolioProjects,
      portfolioAssets: assetMap, auditLogs: state.auditLogs, capsules
    };
    const json = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const archive = await buildZip([
      { name: "FoygiOS-backup.json", blob: json },
      { name: "Arquivos/", directory: true },
      ...files
    ]);
    downloadBlob(archive, `foygios-backup-${dateOnly()}.zip`);
    toast(`Backup completo gerado com ${records.length} registro(s) e ${files.length} arquivo(s).`);
  } catch (error) { toast(error.message || "Não foi possível gerar o backup.", "error"); }
}
async function importBackup(file) {
  try {
    let data, archive = new Map(), legacyArchive = false;
    if (file.name.toLowerCase().endsWith(".zip")) {
      archive = await readStoredZip(file);
      const currentJson = archive.get("FoygiOS-backup.json");
      const legacyJson = archive.get("FoygiOS-Backup/dados.json");
      if (currentJson) data = JSON.parse(await currentJson.text());
      else if (legacyJson) { data = JSON.parse(await legacyJson.text()); legacyArchive = true; }
      else throw new Error("O ZIP não contém um backup reconhecido do FoygiOS.");
    } else data = JSON.parse(await file.text());

    const currentFormat = data.product === "FoygiOS" && Array.isArray(data.records);
    const looksLegacy = !currentFormat && data && typeof data === "object" && (["projects","tasks","events","entries","goals","habits","notes","files","ideas","shopping","capsules","leisure","transactions","customPages","weeklyReviews"].some(key=>Array.isArray(data[key])) || (data.yearSnapshots && typeof data.yearSnapshots === "object"));
    if (!currentFormat && !looksLegacy) throw new Error("Arquivo não reconhecido como backup do FoygiOS.");

    if (looksLegacy) {
      const legacyCount = ["projects","tasks","events","entries","goals","habits","notes","files","ideas","shopping","capsules","leisure","transactions","customPages","weeklyReviews"].reduce((sum,key)=>sum+(Array.isArray(data[key])?data[key].length:0),0);
      const manifest = data._backupManifest || {};
      if (!confirm(`Importar o workspace HTML antigo com ${legacyCount} registro(s)? Os dados atuais serão mantidos e os registros importados serão mesclados.`)) return;

      if (legacyArchive) {
        let restored = 0, missing = 0;
        for (const reference of manifest.attachments || []) {
          const prefix = `FoygiOS-Backup/Anexos/${reference.id}__`;
          const entry = [...archive.entries()].find(([name])=>name.startsWith(prefix));
          if (!entry) { missing++; continue; }
          const blob = entry[1]; await storeLegacyBlob(reference.id,blob,reference.name||"arquivo",reference.type||reference.mime||blob.type||"application/octet-stream"); restored++;
        }
        data = {...data}; delete data._backupManifest;
        if (missing) toast(`${restored} anexo(s) restaurados; ${missing} não estavam no ZIP.`,"error");
      }

      const imported = state.backend.local.importLegacyWorkspace(data);
      if (state.backend.enabled && imported.added.length) {
        const remap = new Map();
        const ordered = [...imported.added].sort((a,b)=>(a.record_type==="projects"?-1:0)-(b.record_type==="projects"?-1:0));
        for (const row of ordered) {
          const payload = structuredClone(row.payload||{});
          if (payload.project_id && remap.has(payload.project_id)) payload.project_id = remap.get(payload.project_id);
          const prepared = await promoteLegacyPayloadFiles(payload,`legacy-${row.record_type}`);
          let saved;
          if (row.record_type === "capsules") {
            const content = prepared.local_content || {body:prepared.body||"",attachments:prepared.attachments||[]};
            saved = await state.backend.saveCapsule({title:row.title,open_at:prepared.open_at,edit_until:prepared.edit_until},content);
          } else saved = await state.backend.saveRecord(row.record_type,row.title,prepared);
          remap.set(row.id,saved.id);
        }
        await state.backend.saveSettings(imported.data.settings);
        await reloadRecords(); await refreshCapsules();
      } else {
        await reloadRecords(); await refreshCapsules();
      }
      renderShell();
      const missingBinaryNote = !legacyArchive && (Array.isArray(data.files) && data.files.length || Array.isArray(data.projects) && data.projects.some(p=>(p.attachments||[]).length)) ? " O JSON antigo não contém os binários; para recuperar os arquivos de outra origem, use o ZIP integral antigo." : "";
      toast(`Workspace HTML importado. ${imported.added.length} novo(s) registro(s) adicionado(s).${missingBinaryNote}`);
      return;
    }

    if (!Array.isArray(data.records)) throw new Error("O backup atual não contém registros.");
    if (!confirm(`Importar ${data.records.length} registro(s)? Os registros atuais serão mantidos. Os itens serão acrescentados ao ambiente.`)) return;
    const map = new Map();
    const restoreFile = async (item, folder) => {
      if (!item?.archive_path) return item;
      const blob = archive.get(item.archive_path);
      if (!blob) throw new Error(`Arquivo ausente no ZIP: ${item.archive_path}`);
      const restored = new File([blob], item.name || item.archive_path.split("/").pop(), { type: item.mime || blob.type || "application/octet-stream" });
      return state.backend.upload(restored, folder, item.bucket || "private-files");
    };
    const ordered = [...data.records].sort((a,b)=>(a.record_type === "projects" ? -1 : 0) - (b.record_type === "projects" ? -1 : 0));
    for (const old of ordered) {
      const payload = { ...(old.payload || {}) };
      if (payload.project_id && map.has(payload.project_id)) payload.project_id = map.get(payload.project_id);
      if (payload.file) payload.file = await restoreFile(payload.file, old.record_type);
      if (Array.isArray(payload.file_versions)) payload.file_versions = await Promise.all(payload.file_versions.map(item => restoreFile(item, `${old.record_type}-versions`)));
      if (Array.isArray(payload.attachments)) payload.attachments = await Promise.all(payload.attachments.map(item => restoreFile(item, `${old.record_type}-attachments`)));
      const saved = await state.backend.saveRecord(old.record_type, old.title, payload);
      map.set(old.id, saved.id);
      if (old.deleted_at && old.record_type !== "projects") await state.backend.deleteRecord(saved.id, old.record_type);
    }
    if (data.settings) { state.settings = { ...state.settings, ...data.settings }; await state.backend.saveSettings(state.settings); }
    if (data.portfolioDraft) {
      const draft = structuredClone(data.portfolioDraft);
      const restoreAsset = async src => {
        const asset = data.portfolioAssets?.[src]; if (!asset?.archive_path) return src;
        const blob = archive.get(asset.archive_path); if (!blob) throw new Error(`Imagem ausente no ZIP: ${asset.archive_path}`);
        const restored = new File([blob], asset.name || "portfolio-image", { type: asset.mime || blob.type });
        const uploaded = await state.backend.upload(restored, "portfolio", "portfolio-media");
        return uploaded.public_url || uploaded.data_url || uploaded.path;
      };
      draft.homeImage = await restoreAsset(draft.homeImage);
      for (const photo of draft.photos || []) photo.src = await restoreAsset(photo.src);
      for (const award of draft.awards || []) award.image = await restoreAsset(award.image);
      state.portfolioDraft = draft; await state.backend.savePortfolioDraft(draft, data.portfolioVersions || []);
      state.portfolioVersions = data.portfolioVersions || [];
    }
    for (const old of data.portfolioProjects || []) {
      const row = { slug: old.slug || Utils.slug(old.data?.name), data: structuredClone(old.data || {}), is_published: Boolean(old.is_published), pin_order: old.pin_order || null };
      const source = row.data.image;
      const asset = data.portfolioAssets?.[source];
      if (asset?.archive_path && archive.has(asset.archive_path)) {
        const blob = archive.get(asset.archive_path); const restored = new File([blob], asset.name || "project-image", { type: asset.mime || blob.type });
        const uploaded = await state.backend.upload(restored, "portfolio", "portfolio-media"); row.data.image = uploaded.public_url || uploaded.data_url || uploaded.path;
      }
      const existing = state.portfolioProjects.find(x => x.slug === row.slug);
      await state.backend.savePortfolioProject(row, existing?.id || null);
    }
    let skippedCapsules = 0;
    for (const capsule of data.capsules || []) {
      if (!capsule.content_exported || !capsule.content || new Date(capsule.edit_until).getTime() <= Date.now()) { skippedCapsules++; continue; }
      try { await state.backend.saveCapsule({ title: capsule.title, open_at: capsule.open_at, edit_until: capsule.edit_until }, capsule.content); }
      catch { skippedCapsules++; }
    }
    await reloadRecords(); state.portfolioProjects = await state.backend.listPortfolioProjects(); await refreshCapsules(); renderShell();
    toast(`Backup importado. Revise o conteúdo e publique o portfólio quando estiver pronto.${skippedCapsules ? ` ${skippedCapsules} cápsula(s) com prazo encerrado foram omitidas para preservar o bloqueio.` : ""}`);
  } catch (error) { toast(error.message || "Não foi possível importar o backup.", "error"); }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 30000);
}

async function downloadRecordFile(id, versionIndex = null) {
  const row = recordById(id); const file = versionIndex === null ? row?.payload?.file : row?.payload?.file_versions?.[versionIndex]; if (!file) return;
  try {
    let url = file.data_url;
    if (!url && file.legacy_blob_id) { const blob=await resolveLegacyBlob(file.legacy_blob_id); if(blob) url=URL.createObjectURL(blob); }
    if (!url && file.path) url = await state.backend.signedUrl(file.path, 3600, file.bucket || "private-files");
    if (!url) throw new Error("Arquivo sem caminho de download. O conteúdo antigo pode não estar mais no armazenamento local.");
    const a = document.createElement("a"); a.href = url; a.download = file.name || row.title; a.target = "_blank"; a.rel = "noopener noreferrer"; document.body.append(a); a.click(); a.remove(); if(url.startsWith("blob:"))setTimeout(()=>URL.revokeObjectURL(url),30000);
  } catch (error) { toast(error.message || "Não foi possível abrir o arquivo.", "error"); }
}

function showFileVersions(id) {
  const row=recordById(id); const versions=row?.payload?.file_versions||[]; if(!row || !versions.length) return;
  state.modal={type:"file-versions"};
  $("#modal-root").innerHTML=`<div class="modal-backdrop" data-action="close-modal"><section class="modal-card" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">HISTÓRICO DE ARQUIVOS</p><h2>${E(row.title)}</h2></div><button class="icon-button" data-action="close-modal">×</button></div><div class="version-list">${versions.map((file,index)=>`<div><span>${E(file.name||"Versão anterior")} · ${Utils.datetime(file.archived_at)}</span><button class="text-button" data-action="download-file-version" data-id="${row.id}" data-index="${index}">Abrir versão</button></div>`).join("")}</div><div class="modal-actions"><button class="btn secondary" data-action="close-modal">Fechar</button></div></section></div>`;
}

function projectExportSections(project, related) {
  const types=new Set(related.map(r=>r.record_type));const groups=[];
  groups.push({id:"general",title:"Informações gerais",description:"Dados principais do projeto",count:1});
  if(project.payload?.goals||project.payload?.custom_fields||project.payload?.milestones)groups.push({id:"objectives",title:"Objetivos e campos",description:"Objetivos, campos personalizados e marcos resumidos",count:1});
  const definitions=[
    ["tasks","Tarefas","Tarefas e subtarefas"],["calendar","Cronograma","Eventos e compromissos"],["project_milestones","Etapas","Marcos e etapas"],
    ["project_docs","Documentação","Documentos e especificações"],["journal","Diário","Registros de diário vinculados"],["memories","Memórias","Memórias e imagens associadas"],
    ["materials","Materiais e custos","Itens, quantidades e valores"],["project_decisions","Decisões","Decisões documentadas"],["project_issues","Problemas e soluções","Problemas e acompanhamento"],
    ["project_versions","Versões","Versões e releases"],["project_links","Links","Links externos e referências"],["project_logs","Registros de desenvolvimento","Anotações de progresso"],
    ["project_time_entries","Tempo dedicado","Sessões e apontamentos de tempo"],["project_files","Arquivos do projeto","Anexos armazenados"]
  ];
  for(const [id,title,description] of definitions){const count=related.filter(r=>r.record_type===id).length;if(count)groups.push({id,title,description,count});}
  if(related.some(r=>r.record_type==="tasks")){};
  groups.push({id:"history",title:"Histórico",description:"Datas de criação e atualização",count:1});
  return groups;
}
function projectExportFileChoices(project, related) {
  const choices=[];
  for(const row of [project,...related]){
    const p=row.payload||{};const files=[...(p.file?[p.file]:[]),...(p.file_versions||[]),...(p.attachments||[])];
    files.forEach((file,index)=>choices.push({key:`${row.id}|${index}`,rowId:row.id,index,name:file.name||row.title,folder:p.folder||row.record_type||"Anexos",file}));
  }
  return choices;
}
function openProjectExportDialog(id) {
  const project=recordById(id);if(!project)return;
  const related=state.records.filter(r=>r.payload?.project_id===id);
  const sections=projectExportSections(project,related);const files=projectExportFileChoices(project,related);
  state.modal={type:"project-export",projectId:id};
  $("#modal-root").innerHTML=`<div class="modal-backdrop" data-action="close-modal"><section class="modal-card export-modal" role="dialog" aria-modal="true"><div class="modal-head"><div><p class="eyebrow">EXPORTAÇÃO / PRÉ-CONFERÊNCIA</p><h2>Organizar exportação</h2><p class="muted">${E(project.title)} · selecione os capítulos e os arquivos que entrarão no ZIP.</p></div><button class="icon-button" data-action="close-modal">×</button></div><form id="project-export-form"><div class="export-preview-layout"><section><div class="panel-heading"><div><p class="eyebrow">DOCUMENTO PDF</p><h3>Capítulos disponíveis</h3></div><span class="muted">${sections.length}</span></div><div class="check-list">${sections.map((x,i)=>`<label class="check-row"><input type="checkbox" name="sections" value="${x.id}" checked><span><strong>${E(String(i+1).padStart(2,"0"))} · ${E(x.title)}</strong><small>${E(x.description)} · ${x.count} registro(s)</small></span></label>`).join("")}</div></section><section><div class="panel-heading"><div><p class="eyebrow">ANEXOS</p><h3>Arquivos originais</h3></div><span class="muted">${files.length}</span></div>${files.length?`<div class="check-list">${files.map(f=>`<label class="check-row"><input type="checkbox" name="files" value="${E(f.key)}" checked><span><strong>${E(f.name)}</strong><small>${E(f.folder)} · ${E(f.file.mime||f.file.type||"Arquivo")}</small></span></label>`).join("")}</div>`:`<p class="muted">Nenhum anexo associado ao projeto.</p>`}</section></div><div class="export-structure"><strong>Estrutura prevista</strong><code>${E(Utils.slug(project.title))}.zip</code><span>├─ ${E(Utils.slug(project.title))}.pdf</span><span>└─ Arquivos-do-Projeto/ (${files.length} arquivo(s) selecionáveis)</span><small>Capítulos sem conteúdo não são gerados. Os anexos preservam os nomes originais; arquivos duplicados recebem sufixo para evitar sobrescrita.</small></div><div class="modal-actions"><button type="button" class="btn secondary" data-action="close-modal">Cancelar</button><button type="submit" class="btn primary">Gerar ZIP do projeto</button></div></form></section></div>`;
}
async function submitProjectExport(form) {
  const id=state.modal?.projectId;const sections=$$('input[name="sections"]:checked',form).map(x=>x.value);const files=$$('input[name="files"]:checked',form).map(x=>x.value);
  closeModal();await exportProject(id,{sections,files});
}
async function exportProject(id, options={}) {
  const project = recordById(id); if (!project) return;
  try {
    const related = state.records.filter(r=>r.payload?.project_id === id);
    const archive = await buildProjectExport(project, related, async file => {
      if (file.data_url) return dataUrlToBlob(file.data_url);
      if (file.legacy_blob_id) return await resolveLegacyBlob(file.legacy_blob_id);
      if (file.path) { const url = await state.backend.signedUrl(file.path, 3600, file.bucket || "private-files"); const response = await fetch(url); if (!response.ok) throw new Error(`Falha ao baixar ${file.name}.`); return response.blob(); }
      return null;
    }, options);
    downloadBlob(archive, `${Utils.slug(project.title)}.zip`); toast("ZIP do projeto gerado.");
  } catch (error) { toast(error.message || "Falha ao exportar projeto.", "error"); }
}
async function exportAnnualRetrospective(year = Number(state.retrospectiveYear || new Date().getFullYear())) {
  try {
    const pdf = await buildRetrospective(year, state.records);
    downloadBlob(pdf, `retrospectiva-${year}.pdf`); toast("Retrospectiva PDF gerada.");
  } catch (error) { toast(error.message || "Falha ao gerar retrospectiva.", "error"); }
}
function dataUrlToBlob(dataUrl) {
  const [header, data] = dataUrl.split(","); const mime = header.match(/:(.*?);/)?.[1] || "application/octet-stream";
  const binary = atob(data); const bytes = new Uint8Array(binary.length); for (let i=0;i<binary.length;i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function handleInput(event) {
  if (event.target.id === "global-search") {
    const results = $("#search-results"); if (results) results.innerHTML = searchResultsMarkup(event.target.value);
  }
  if (event.target.id === "module-search") {
    if(state.currentModule==="tasks"&&!state.projectId){state.taskSearch=event.target.value;const workspace=$(".workspace");const pos=event.target.selectionStart;renderShell();const field=$("#module-search");if(field){field.focus();field.setSelectionRange(pos,pos);}return;}
    state.projectSearch = event.target.value;
    const container = $(".records-grid"); const config = ENTITY_CONFIG[state.currentModule];
    if (container && config) {
      let rows = moduleRecords(state.currentModule).filter(r=>`${r.title} ${JSON.stringify(r.payload)}`.toLowerCase().includes(state.projectSearch.toLowerCase()));
      container.innerHTML = rows.map(r=>recordCard(state.currentModule,r)).join("") || `<div class="empty-state wide"><h3>Nenhum registro encontrado.</h3></div>`;
    }
  }
}
function handleKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); openSearch(); }
  if (event.key === "Escape") { closeModal(); closeSearch(); $("#sidebar")?.classList.remove("open"); }
  if (event.key === "Enter" && $("#global-search") && document.activeElement === $("#global-search")) {
    const first = $("#search-results [data-nav], #search-results [data-search-record]"); first?.click();
  }
}


// O estado local não é segurança de conta: ao publicar, configure autenticação e RLS no Supabase.
init().catch(error => {
  console.error(error);
  app.innerHTML = `<div class="setup-screen"><div class="setup-card"><h1>Não foi possível iniciar o FoygiOS.</h1><p>${E(error.message || "Erro inesperado.")}</p><button class="btn secondary" onclick="location.reload()">Tentar novamente</button></div></div>`;
});
