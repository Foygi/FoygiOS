import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { Utils, LocalStore, Backend } from "../src/core.js";
import { buildPdf, buildProjectExport, buildZip, readStoredZip } from "../src/exports.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const memory = new Map();
globalThis.localStorage = {
  getItem(key) { return memory.has(key) ? memory.get(key) : null; },
  setItem(key, value) { memory.set(key, String(value)); },
  removeItem(key) { memory.delete(key); }
};

function zipNames(bytes) {
  const names = [];
  let offset = 0;
  while (offset + 30 <= bytes.length && bytes.readUInt32LE(offset) === 0x04034b50) {
    const size = bytes.readUInt32LE(offset + 18);
    const nameLen = bytes.readUInt16LE(offset + 26);
    const extraLen = bytes.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    names.push(bytes.subarray(nameStart, nameStart + nameLen).toString("utf8"));
    offset = nameStart + nameLen + extraLen + size;
  }
  return names;
}

test("Utils: slug, tags e links externos seguros", () => {
  assert.equal(Utils.slug("Projeto Árvore 2027"), "projeto-arvore-2027");
  assert.deepEqual(Utils.parseTags("código, robótica, estudos"), ["código", "robótica", "estudos"]);
  assert.equal(Utils.safeUrl("javascript:alert(1)"), "");
  assert.equal(Utils.safeUrl("https://example.com"), "https://example.com/");
  assert.equal(Utils.safeUrl("mailto:contato@example.com"), "mailto:contato@example.com");
});

test("Calendário: semana começa na segunda-feira", () => {
  const sunday = new Date(2027, 0, 3, 12);
  const monday = Utils.mondayStart(sunday);
  assert.equal(monday.getFullYear(), 2026);
  assert.equal(monday.getMonth(), 11);
  assert.equal(monday.getDate(), 28);
  assert.equal(Utils.mondayStart(new Date(2027, 0, 4, 12)).getDate(), 4);
});

test("Backend Supabase: requisições JSON declaram Content-Type e mantêm cabeçalhos de upload", async () => {
  const previousFetch = globalThis.fetch;
  const previousLocation = globalThis.location;
  globalThis.location = { hostname: "example.com", protocol: "https:" };
  let captured = null;
  globalThis.fetch = async (_url, options) => {
    captured = options;
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const backend = new Backend({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-anon" });
    await backend.request("/rest/v1/app_records", { method: "POST", body: JSON.stringify({ title: "Teste" }) });
    assert.equal(captured.headers["Content-Type"], "application/json");
    assert.equal(captured.headers.apikey, "public-anon");
    const blob = new Blob(["file"], { type: "text/plain" });
    await backend.request("/storage/v1/object/private-files/test.txt", { method: "POST", body: blob, headers: { "Content-Type": "text/plain" } });
    assert.equal(captured.headers["Content-Type"], "text/plain");
  } finally { globalThis.fetch = previousFetch; globalThis.location = previousLocation; }
});

test("Backend Supabase: renova a sessão e repete uma requisição após 401", async () => {
  const previousFetch = globalThis.fetch;
  const previousLocation = globalThis.location;
  globalThis.location = { hostname: "example.com", protocol: "https:" };
  let protectedCalls = 0;
  globalThis.fetch = async (url, options) => {
    if (String(url).includes("grant_type=refresh_token")) {
      return new Response(JSON.stringify({ access_token: "new-token", refresh_token: "new-refresh", expires_in: 3600, user: { id: "user-1" } }), { status: 200 });
    }
    protectedCalls++;
    if (options.headers.Authorization === "Bearer old-token") return new Response(JSON.stringify({ message: "expired" }), { status: 401 });
    return new Response(JSON.stringify([{ id: "ok" }]), { status: 200 });
  };
  try {
    const backend = new Backend({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-anon" });
    backend.saveSession({ access_token: "old-token", refresh_token: "refresh", expires_at: 0, user: { id: "user-1" } });
    const result = await backend.request("/rest/v1/app_records?select=*");
    assert.equal(result[0].id, "ok");
    assert.equal(protectedCalls, 2);
    assert.equal(backend.session.access_token, "new-token");
  } finally { globalThis.fetch = previousFetch; globalThis.location = previousLocation; }
});

test("LocalStore: criação, lixeira e restauração", () => {
  memory.clear();
  const store = new LocalStore();
  const row = store.saveRecord("tasks", "Revisar o sistema", { status: "A fazer" });
  assert.equal(store.getRecords("tasks").length, 1);
  store.deleteRecord(row.id);
  assert.equal(store.getRecords("tasks").length, 0);
  assert.equal(store.getTrash().length, 1);
  store.restoreRecord(row.id);
  assert.equal(store.getRecords("tasks").length, 1);
  assert.equal(store.getTrash().length, 0);
});

test("LocalStore: excluir projeto exige EXCLUIR e preserva registros filhos", () => {
  memory.clear();
  const store = new LocalStore();
  const project = store.saveRecord("projects", "Projeto pai", {});
  const task = store.saveRecord("tasks", "Tarefa vinculada", { project_id: project.id });
  assert.throws(() => store.deleteRecord(project.id, "excluir"), /EXCLUIR/);
  const result = store.deleteRecord(project.id, "EXCLUIR");
  assert.equal(result.deleted, true);
  assert.equal(result.unlinked_records, 1);
  assert.equal(store.getRecords("projects").length, 0);
  assert.equal(store.getRecords("tasks")[0].id, task.id);
  assert.equal(store.getRecords("tasks")[0].payload.project_id, undefined);
});

test("PDF: estrutura, índice e referências internas", async () => {
  const pdf = await buildPdf("Relatório de teste", [
    { title: "Seção preenchida", lines: ["Informação de exemplo", "Projeto FOYGIOS"] },
    { title: "Seção vazia", lines: ["", "  "] }
  ]);
  const text = await pdf.text();
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.match(text, /Índice|Indice/);
  assert.match(text, /Secao preenchida/);
  assert.doesNotMatch(text, /Seção vazia/);
  assert.match(text, /\/Subtype \/Link/);
  const xrefOffset = Number(text.match(/startxref\n(\d+)/)?.[1]);
  assert.ok(Number.isInteger(xrefOffset));
  assert.equal(text.slice(xrefOffset, xrefOffset + 4), "xref");
});

test("ZIP: exportação de projeto contém um PDF e a pasta de anexos", async () => {
  const project = {
    id: "project-1", title: "Projeto de teste", created_at: "2027-01-01T12:00:00Z",
    payload: { description: "Descrição", technologies: ["JS"] }
  };
  const related = [{
    id: "task-1", record_type: "tasks", title: "Implementar", created_at: "2027-01-01T12:00:00Z",
    payload: { project_id: "project-1", status: "Em andamento", file: { name: "especificacao.txt", mime: "text/plain" } }
  }];
  const zip = await buildProjectExport(project, related, async () => new Blob(["conteudo do anexo"], { type: "text/plain" }));
  const bytes = Buffer.from(await zip.arrayBuffer());
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  const names = zipNames(bytes);
  assert.equal(names.filter(name => name.endsWith(".pdf")).length, 1);
  assert.ok(names.includes("Arquivos-do-Projeto/"));
  assert.ok(names.some(name => name.endsWith("/especificacao.txt")));
  const parsed = await readStoredZip(zip);
  assert.ok(parsed.has("projeto-de-teste.pdf"));
  assert.equal(await parsed.get("Arquivos-do-Projeto/tasks/especificacao.txt").text(), "conteudo do anexo");
});

test("ZIP: leitor recusa uma estrutura inválida", async () => {
  await assert.rejects(() => readStoredZip(new Blob(["não é um ZIP"])), /ZIP está vazio ou inválido/);
});

test("ZIP: gerador e leitor preservam nomes Unicode", async () => {
  const zip = await buildZip([{ name: "Arquivos/ação e memória.txt", blob: new Blob(["ok"]) }]);
  const parsed = await readStoredZip(zip);
  assert.equal(await parsed.get("Arquivos/ação e memória.txt").text(), "ok");
});


test("Migração: combina dados antigos com registros atuais e preserva seções de projetos", () => {
  memory.clear();
  memory.set("foygios.legacy_migrated_at", "marcador-da-versao-anterior-com-bug");
  memory.set("foygios.v1", JSON.stringify({ records:[{id:"current-1",record_type:"ideas",title:"Dado atual",payload:{description:"novo"}}], settings:{accent:"#123456",theme:"dark"} }));
  memory.set("foygios_workspace_v1", JSON.stringify({
    projects:[{id:"legacy-project",name:"Projeto antigo",year:2025,logs:[{id:"log-1",date:"2025-03-01",text:"Registro antigo"}],docs:[{id:"doc-1",title:"Documento técnico",content:"Conteúdo preservado"}],timeSessions:[{id:"time-1",date:"2025-03-02",seconds:3600}]}],
    tasks:[{id:"legacy-task",title:"Tarefa antiga",project:"legacy-project",due:"2025-04-01",repeat:"Semanal",done:false}],
    files:[{id:"legacy-file",name:"foto.jpg",type:"image/jpeg",size:123}],
    settings:{accent:"#9b78ff",menuOrder:["dashboard","projects","tasks"],widgets:["welcome","tasks"]},
    weeklyReviews:[{id:"review-1",start:"2025-03-03",highlights:"Semana boa",challenges:"Desafio",nextWeek:"Próximos passos"}],
    yearSnapshots:{2025:{year:2025,projects:1,tasks:17,memories:3,capturedAt:"2025-12-31T18:00:00Z"}}
  }));
  const store=new LocalStore();
  assert.ok(store.getRecords().some(r=>r.id==="current-1"));
  const task=store.getRecords("tasks").find(r=>r.id==="legacy-task");
  assert.equal(task.payload.project_id,"legacy-project");
  assert.equal(task.payload.recurrence,"Semanal");
  const project=store.getRecords("projects").find(r=>r.id==="legacy-project");
  assert.equal(project.payload.legacy_project_data.logs[0].text,"Registro antigo");
  const doc=store.getRecords("project_docs").find(r=>r.payload.project_id==="legacy-project");
  assert.equal(doc.payload.content,"Conteúdo preservado");
  const session=store.getRecords("project_time_entries").find(r=>r.payload.project_id==="legacy-project");
  assert.equal(session.payload.seconds,3600);
  assert.equal(store.getRecords("files")[0].payload.file.legacy_blob_id,"legacy-file");
  assert.equal(store.getRecords("reviews")[0].payload.challenges,"Desafio");
  assert.equal(store.getRecords("year_snapshots")[0].payload.year,2025);
  assert.equal(store.getRecords("year_snapshots")[0].payload.counts.tasks,17);
  assert.equal(store.data.settings.accent,"#123456");
  assert.ok(store.data.settings.menuOrder.includes("projects"));
  assert.ok(memory.has("foygios.legacy_migrated_at_v2"));
});

test("LocalStore: importação manual do JSON legado mescla dados e não apaga a origem", () => {
  memory.clear();
  memory.set("foygios.v1", JSON.stringify({records:[{id:"already-here",record_type:"ideas",title:"Atual",payload:{}}]}));
  memory.set("foygios_prototype_v01", JSON.stringify({tasks:[{id:"old-local",title:"Não apagar"}]}));
  const store = new LocalStore();
  const result = store.importLegacyWorkspace({projects:[{id:"imported-project",name:"Importado"}],tasks:[{id:"imported-task",title:"Tarefa importada",project:"imported-project"}]});
  assert.ok(store.getRecords().some(row=>row.id==="already-here"));
  assert.ok(store.getRecords().some(row=>row.id==="imported-project"));
  assert.ok(store.getRecords().some(row=>row.id==="imported-task"));
  assert.equal(result.added.length,2);
  assert.ok(memory.has("foygios_prototype_v01"));
  assert.ok(memory.has("foygios.legacy_migrated_at_v2"));
});

test("Exportação de projeto: respeita capítulos e arquivos selecionados na pré-conferência", async () => {
  const project={id:"p2",title:"Projeto seletivo",created_at:"2027-01-01T00:00:00Z",payload:{description:"Descrição que permanece no PDF"}};
  const related=[{id:"t2",record_type:"tasks",title:"Tarefa incluída",payload:{project_id:"p2",status:"A fazer",file:{name:"manual.txt",mime:"text/plain"}}}];
  const selected=await buildProjectExport(project,related,async()=>new Blob(["anexo"]),{sections:["general"],files:[]});
  const parsed=await readStoredZip(selected);
  const pdf=await parsed.get("projeto-seletivo.pdf").text();
  assert.match(pdf,/Descricao que permanece no PDF/);
  assert.doesNotMatch(pdf,/Tarefa incluída/);
  assert.equal([...parsed.keys()].filter(k=>k.endsWith(".txt")).length,0);
});
