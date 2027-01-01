import { Utils } from "./core.js";

function ascii(value) {
  return String(value ?? "")
    .replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-")
    .replace(/×/g, "x").replace(/→/g, "->").replace(/↗/g, ">>").replace(/•/g, "-")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E\r\n\t]/g, "?");
}
function pdfText(text) { return ascii(text).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)"); }
function wrapText(text, max = 88) {
  const output = [];
  for (const paragraph of String(text ?? "").split(/\r?\n/)) {
    if (!paragraph.trim()) { output.push(""); continue; }
    const words = paragraph.split(/\s+/); let line = "";
    for (const word of words) {
      if (!line) line = word;
      else if ((line + " " + word).length <= max) line += " " + word;
      else { output.push(line); line = word; }
    }
    if (line) output.push(line);
  }
  return output;
}
function textCommand(text, x, y, size = 10, font = "F1", color = "0 0 0") {
  return `BT ${color} rg /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${pdfText(text)}) Tj ET\n`;
}
function makePageLines(lines, pageNumber, totalPages, heading = "") {
  let stream = "";
  stream += "0.15 0.12 0.2 rg 0 0 595 842 re f\n";
  stream += "0.65 0.35 0.95 rg 48 790 4 26 re f\n";
  if (heading) stream += textCommand(heading, 62, 798, 10, "F2", "0.72 0.68 0.78");
  let y = 754;
  for (const item of lines) {
    if (item.kind === "heading") {
      y -= 10;
      stream += textCommand(item.text, 50, y, 15, "F2", "0.88 0.72 1"); y -= 22;
    } else if (item.kind === "small") {
      stream += textCommand(item.text, 50, y, 8, "F1", "0.62 0.6 0.68"); y -= 15;
    } else if (item.kind === "blank") y -= 10;
    else {
      stream += textCommand(item.text, 50, y, 9.5, "F1", "0.88 0.87 0.91"); y -= 15;
    }
    if (y < 70) break;
  }
  stream += `0.3 0.27 0.34 RG 48 48 m 547 48 l S\n`;
  stream += textCommand("FOYGIOS  /  PERSONAL ARCHIVE", 50, 30, 7, "F1", "0.58 0.55 0.62");
  stream += textCommand(`${pageNumber} / ${totalPages}`, 510, 30, 7, "F1", "0.58 0.55 0.62");
  return stream;
}

export function buildPdf(title, sections, options = {}) {
  const cleanSections = (sections || []).filter(s => Array.isArray(s.lines) && s.lines.some(x => String(x).trim()));
  const now = new Date().toLocaleDateString("pt-BR");
  const chapterPages = [];
  const pages = [];
  // Capa
  pages.push({ type: "cover", lines: [
    { kind: "small", text: "FOYGI.DEV  /  FOYGIOS" }, { kind: "blank" },
    { kind: "heading", text: title }, { kind: "blank" },
    { kind: "body", text: options.subtitle || "Documento consolidado" }, { kind: "blank" },
    { kind: "body", text: `Gerado em ${now}` }, { kind: "blank" },
    { kind: "small", text: "Arquivo pessoal · Conteúdo baseado nos registros disponíveis" }
  ] });
  // Cada seção pode ocupar mais de uma página.
  const tocTargets = [];
  cleanSections.forEach(section => {
    const normalized = [];
    normalized.push({ kind: "heading", text: section.title });
    for (const line of section.lines) normalized.push(...wrapText(line, 88).map(text => ({ kind: "body", text })));
    const chunks = [];
    let chunk = []; let approximate = 0;
    for (const line of normalized) {
      chunk.push(line); approximate += line.kind === "heading" ? 2 : line.kind === "blank" ? 1 : 1;
      if (approximate >= 43) { chunks.push(chunk); chunk = []; approximate = 0; }
    }
    if (chunk.length) chunks.push(chunk);
    const firstPage = pages.length + 1; // página da tabela de conteúdo será inserida logo após capa
    tocTargets.push({ title: section.title, targetIndex: firstPage });
    chunks.forEach((lines, i) => pages.push({ type: "section", title: section.title, lines: i === 0 ? lines : [{ kind: "small", text: `${section.title} · continuação` }, ...lines] }));
  });
  // Insere índice depois da capa e ajusta os alvos de destino.
  const tocRows = cleanSections.map((section, index) => ({ title: section.title, targetPage: tocTargets[index].targetIndex + 1 }));
  const tocLines = [{ kind: "heading", text: "Índice" }, { kind: "blank" }, ...tocRows.map((r,i)=>({ kind: "body", text: `${String(i+1).padStart(2,"0")}   ${r.title}` }))];
  pages.splice(1, 0, { type: "toc", title: "Índice", lines: tocLines });
  const total = pages.length;
  const objects = new Map(); let nextId = 5;
  const pageIds = pages.map(() => { const id = nextId; nextId += 2; return id; });
  const streamIds = pages.map((_,i) => pageIds[i] + 1);
  const tocAnnotationIds = tocRows.map(() => nextId++);
  const annotationsByPage = new Map();
  if (tocAnnotationIds.length) annotationsByPage.set(1, tocAnnotationIds);
  objects.set(1, `<< /Type /Catalog /Pages 2 0 R >>`);
  objects.set(2, `<< /Type /Pages /Kids [${pageIds.map(id=>`${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  objects.set(3, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);
  objects.set(4, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`);
  pages.forEach((page, index) => {
    const pageNumber = index + 1;
    const content = makePageLines(page.lines, pageNumber, total, page.type === "cover" ? "DOCUMENTO" : page.title || "FOYGIOS");
    objects.set(streamIds[index], `<< /Length ${content.length} >>\nstream\n${content}endstream`);
    const annots = annotationsByPage.get(index) || [];
    objects.set(pageIds[index], `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamIds[index]} 0 R${annots.length ? ` /Annots [${annots.map(id=>`${id} 0 R`).join(" ")}]` : ""} >>`);
  });
  // Links clicáveis do índice para o capítulo correspondente.
  tocAnnotationIds.forEach((id, index) => {
    const y = 712 - index * 15;
    const target = tocRows[index].targetPage;
    const pageId = pageIds[Math.min(target - 1, pageIds.length - 1)];
    objects.set(id, `<< /Type /Annot /Subtype /Link /Rect [48 ${y-5} 548 ${y+12}] /Border [0 0 0] /Dest [${pageId} 0 R /Fit] >>`);
  });
  const maxId = Math.max(...objects.keys());
  let pdf = "%PDF-1.4\n%FOYGIOS\n"; const offsets = [0];
  for (let id = 1; id <= maxId; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects.get(id) || "null"}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${maxId+1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= maxId; id++) pdf += `${String(offsets[id]).padStart(10,"0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${maxId+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

function textLinesForRecord(row) {
  const p = row.payload || {}; const lines = [`Título: ${row.title}`];
  for (const [label,key] of [["Descrição","description"],["Conteúdo","content"],["Status","status"],["Prioridade","priority"],["Categoria","category"],["Data","event_date"],["Prazo","due_at"],["Início","start_at"],["Tipo","kind"],["Valor","amount"],["Preço","price"],["Observações","notes"]]) {
    const value = p[key]; if (value !== undefined && value !== null && value !== "") lines.push(`${label}: ${Array.isArray(value) ? value.join(", ") : value}`);
  }
  if (p.amount !== undefined) lines.push(`Valor: ${Utils.money(p.amount)}`);
  if (p.price !== undefined) lines.push(`Preço: ${Utils.money(p.price)}`);
  if (Array.isArray(p.technologies) && p.technologies.length) lines.push(`Tecnologias: ${p.technologies.join(", ")}`);
  if (Array.isArray(p.tags) && p.tags.length) lines.push(`Tags: ${p.tags.join(", ")}`);
  return lines;
}
function getAttachments(row) {
  const p = row.payload || {}; const files = [];
  if (p.file) files.push(p.file);
  if (Array.isArray(p.file_versions)) files.push(...p.file_versions);
  if (Array.isArray(p.attachments)) files.push(...p.attachments);
  return files;
}

export async function buildProjectExport(project, related, getBlob, options = {}) {
  const p = project.payload || {};
  const rows = related || [];
  const selectedSections = Array.isArray(options.sections) ? new Set(options.sections) : null;
  const selectedFiles = Array.isArray(options.files) ? new Set(options.files) : null;
  const enabled = id => !selectedSections || selectedSections.has(id);
  const byType = type => rows.filter(r=>r.record_type === type);
  const sections = [];
  const add = (id,title,lines) => { if(enabled(id) && Array.isArray(lines) && lines.some(x=>String(x??"").trim())) sections.push({title,lines}); };
  add("general","Informações gerais",[
    `Projeto: ${project.title}`, `Descrição: ${p.description || "Não informada"}`, `Categoria: ${p.category || "Não definida"}`,
    `Status: ${p.status || "Não definido"}`, `Prioridade: ${p.priority || "Não definida"}`,
    `Início: ${p.start_at || "Não informado"}`, `Previsão: ${p.due_at || "Não informada"}`,
    `Tecnologias: ${(p.technologies || []).join(", ") || "Não informadas"}`
  ]);
  add("objectives","Objetivos e campos",[
    p.goals ? `Objetivos: ${p.goals}` : "", p.milestones ? `Etapas: ${p.milestones}` : "",
    p.custom_fields ? `Campos adicionais: ${JSON.stringify(p.custom_fields, null, 2)}` : ""
  ]);
  const tasks = byType("tasks");
  add("tasks","Tarefas",tasks.flatMap((r,i)=>[`[${i+1}] ${r.title}`, ...textLinesForRecord(r).slice(1), ...(r.payload?.subtasks||[]).map(t=>`[${t.done?"x":" "}] ${t.title}`)]));
  const schedule = byType("calendar");
  add("calendar","Cronograma e eventos",schedule.flatMap((r,i)=>[`[${i+1}] ${r.title}`, ...textLinesForRecord(r).slice(1)]));
  const milestones = byType("project_milestones");
  add("project_milestones","Etapas",milestones.flatMap((r,i)=>[`${i+1}. ${r.title}`, ...textLinesForRecord(r).slice(1)]));
  const docs = byType("project_docs");
  add("project_docs","Documentação",docs.flatMap((r,i)=>[`[${i+1}] ${r.title}`, `Tipo: ${r.payload?.category || "Documento"}`, r.payload?.content || r.payload?.description || "", ...(r.payload?.tags || []).map(t=>`Tag: ${t}`)]));
  const journal = byType("journal");
  add("journal","Diário",journal.flatMap(r=>[`${r.payload?.event_date || r.created_at} · ${r.title}`,r.payload?.description||r.payload?.content||""]));
  const memories = byType("memories");
  add("memories","Diário e memórias",memories.sort((a,b)=>String(a.payload?.event_date||"").localeCompare(String(b.payload?.event_date||""))).flatMap(r=>[`${r.payload?.event_date || r.created_at} · ${r.title}`, r.payload?.description || ""]));
  const materials = byType("materials");
  if (materials.length) {
    const groups = ["A comprar","Comprado","Em utilização"];
    const costLines = groups.map(group=>`${group}: ${Utils.money(materials.filter(m=>(m.payload?.status||"A comprar")===group).reduce((s,m)=>s+Number(m.payload?.quantity||0)*Number(m.payload?.unit_price||0),0))}`);
    add("materials","Materiais e custos",[...materials.map(m=>`${m.title} · ${m.payload?.status || "A comprar"} · ${m.payload?.quantity || 0} × ${Utils.money(m.payload?.unit_price)} = ${Utils.money(Number(m.payload?.quantity||0)*Number(m.payload?.unit_price||0))}`), ...costLines]);
  }
  for (const [type,id,title] of [["project_decisions","project_decisions","Decisões"],["project_issues","project_issues","Problemas e soluções"],["project_versions","project_versions","Versões"],["project_links","project_links","Links"],["project_logs","project_logs","Registros de desenvolvimento"],["project_time_entries","project_time_entries","Tempo dedicado"],["project_files","project_files","Arquivos do projeto"]]) {
    const items=byType(type);
    add(id,title,items.flatMap((r,i)=>[`[${i+1}] ${r.title}`, ...textLinesForRecord(r).slice(1)]));
  }
  const historyLines = [`Criado em: ${project.created_at || ""}`, `Última atualização: ${project.updated_at || ""}`];
  add("history","Histórico",historyLines);
  const pdf = buildPdf(project.title, sections, { subtitle: "Dossiê consolidado do projeto" });
  const attachments = [];
  const usedNames = new Set();
  for (const row of [project, ...rows]) {
    const p=row.payload||{};
    const files=[...(p.file?[p.file]:[]),...(p.file_versions||[]),...(p.attachments||[])];
    for (let index=0;index<files.length;index++) {
      const file=files[index];
      const key=`${row.id}|${index}`;
      if(selectedFiles && !selectedFiles.has(key)) continue;
      const originalName = String(file.name || "arquivo").replace(/[\\/:*?"<>|]/g, "_");
      let name = originalName; let count = 2;
      while (usedNames.has(name.toLowerCase())) {
        const dot = originalName.lastIndexOf("."); name = dot > 0 ? `${originalName.slice(0,dot)}-${count}${originalName.slice(dot)}` : `${originalName}-${count}`; count++;
      }
      usedNames.add(name.toLowerCase());
      const blob = await getBlob(file);
      if (!blob) throw new Error(`Não foi possível recuperar o arquivo ${originalName}.`);
      const folder = String(p.folder || row.record_type || "Anexos").replace(/[^\w\-]+/g,"-");
      attachments.push({ name: `Arquivos-do-Projeto/${folder}/${name}`, blob });
    }
  }
  return buildZip([
    { name: `${safeFileName(project.title)}.pdf`, blob: pdf },
    { name: "Arquivos-do-Projeto/", directory: true },
    ...attachments
  ]);
}
export async function buildRetrospective(year, records) {
  const rows = (records || []).filter(r => String(r.created_at || r.updated_at || "").slice(0,4) === String(year) || String(r.payload?.event_date || r.payload?.transaction_date || r.payload?.due_at || "").slice(0,4) === String(year));
  const tasks = rows.filter(r=>r.record_type === "tasks");
  const completed = tasks.filter(r=>r.payload?.status === "Concluída");
  const projects = rows.filter(r=>r.record_type === "projects");
  const goals = rows.filter(r=>r.record_type === "goals");
  const memories = rows.filter(r=>["journal","memories"].includes(r.record_type));
  const habits = rows.filter(r=>r.record_type === "habits");
  const income = rows.filter(r=>r.record_type === "finance" && r.payload?.transaction_type === "Receita").reduce((s,r)=>s+Number(r.payload?.amount||0),0);
  const expenses = rows.filter(r=>r.record_type === "finance" && r.payload?.transaction_type !== "Receita").reduce((s,r)=>s+Number(r.payload?.amount||0),0);
  const months = Array.from({length:12},(_,i)=>{
    const n = String(i+1).padStart(2,"0");
    return { label: new Date(year,i,1).toLocaleDateString("pt-BR",{month:"long"}), tasks: completed.filter(t=>String(t.updated_at).slice(5,7)===n).length, memories: memories.filter(m=>String(m.payload?.event_date||m.created_at).slice(5,7)===n).length };
  });
  const sections = [
    { title: "Resumo do ano", lines: [`Ano em retrospectiva: ${year}`, `Registros considerados: ${rows.length}`, `Projetos cadastrados: ${projects.length}`, `Tarefas concluídas: ${completed.length} de ${tasks.length}`, `Metas: ${goals.length}`, `Hábitos cadastrados: ${habits.length}`, `Memórias registradas: ${memories.length}`, `Receitas registradas: ${Utils.money(income)}`, `Despesas registradas: ${Utils.money(expenses)}`, `Saldo: ${Utils.money(income-expenses)}`] },
    { title: "Atividade por mês", lines: months.map(m=>`${m.label}: ${m.tasks} tarefa(s) concluída(s) · ${m.memories} memória(s)`) },
    ...(projects.length ? [{ title: "Projetos", lines: projects.flatMap(p=>[p.title, p.payload?.description || "", `Status: ${p.payload?.status || "Não definido"}`]) }] : []),
    ...(completed.length ? [{ title: "Tarefas concluídas", lines: completed.map(t=>`${t.title} · ${t.updated_at ? new Date(t.updated_at).toLocaleDateString("pt-BR") : ""}`) }] : []),
    ...(goals.length ? [{ title: "Metas", lines: goals.map(g=>`${g.title} · ${g.payload?.status || ""} · ${g.payload?.progress ?? 0}%`) }] : []),
    ...(memories.length ? [{ title: "Memórias e acontecimentos", lines: memories.flatMap(m=>[`${m.payload?.event_date || m.created_at} · ${m.title}`, m.payload?.description || ""]) }] : [])
  ];
  return buildPdf(`Retrospectiva ${year}`, sections, { subtitle: "Um registro dos projetos, tarefas e acontecimentos do ano" });
}

function safeFileName(value) {
  return Utils.slug(value || "projeto").slice(0,80) || "projeto";
}

// ZIP sem dependências: arquivos armazenados (método STORE), CRC-32 e diretório central.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n=0;n<256;n++) { let c=n; for(let k=0;k<8;k++) c = (c&1) ? 0xedb88320 ^ (c>>>1) : c>>>1; table[n]=c>>>0; }
  return table;
})();
function crc32(bytes) { let crc = 0xffffffff; for (const b of bytes) crc = CRC_TABLE[(crc ^ b)&0xff] ^ (crc>>>8); return (crc ^ 0xffffffff) >>> 0; }
function le16(value) { return [value & 255, (value >>> 8) & 255]; }
function le32(value) { return [value & 255, (value>>>8)&255, (value>>>16)&255, (value>>>24)&255]; }
function concat(chunks) {
  const length = chunks.reduce((s,a)=>s+a.length,0); const out = new Uint8Array(length); let offset=0;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length;} return out;
}
export async function buildZip(entries) {
  const encoder = new TextEncoder(); const localParts=[]; const centralParts=[]; let offset=0;
  const now = new Date(); const dosTime = (now.getHours()<<11)|(now.getMinutes()<<5)|(Math.floor(now.getSeconds()/2));
  const dosDate = ((Math.max(1980,now.getFullYear())-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  for(const entry of entries){
    const name = encoder.encode(entry.name); const data = entry.directory ? new Uint8Array() : entry.blob instanceof Blob ? new Uint8Array(await entry.blob.arrayBuffer()) : encoder.encode(String(entry.blob||""));
    const crc = crc32(data); const size=data.length; const flags=0x800; const method=0; const localOffset=offset;
    const local = concat([
      new Uint8Array([0x50,0x4b,0x03,0x04]), new Uint8Array(le16(20)), new Uint8Array(le16(flags)), new Uint8Array(le16(method)),
      new Uint8Array(le16(dosTime)), new Uint8Array(le16(dosDate)), new Uint8Array(le32(crc)), new Uint8Array(le32(size)), new Uint8Array(le32(size)),
      new Uint8Array(le16(name.length)), new Uint8Array(le16(0)), name, data
    ]);
    localParts.push(local); offset += local.length;
    const central = concat([
      new Uint8Array([0x50,0x4b,0x01,0x02]), new Uint8Array(le16(20)), new Uint8Array(le16(20)), new Uint8Array(le16(flags)), new Uint8Array(le16(method)),
      new Uint8Array(le16(dosTime)), new Uint8Array(le16(dosDate)), new Uint8Array(le32(crc)), new Uint8Array(le32(size)), new Uint8Array(le32(size)),
      new Uint8Array(le16(name.length)), new Uint8Array(le16(0)), new Uint8Array(le16(0)), new Uint8Array(le16(0)), new Uint8Array(le16(0)),
      new Uint8Array(le32(entry.directory ? 0x10 : 0)), new Uint8Array(le32(localOffset)), name
    ]);
    centralParts.push(central);
  }
  const centralData = concat(centralParts); const end = concat([
    new Uint8Array([0x50,0x4b,0x05,0x06]), new Uint8Array(le16(0)), new Uint8Array(le16(0)), new Uint8Array(le16(entries.length)), new Uint8Array(le16(entries.length)),
    new Uint8Array(le32(centralData.length)), new Uint8Array(le32(offset)), new Uint8Array(le16(0))
  ]);
  return new Blob([concat([...localParts,centralData,end])], { type: "application/zip" });
}


// Lê arquivos ZIP gerados por este projeto (método STORE, sem compressão).
// A validação do cabeçalho evita interpretar ZIPs arbitrários como backups válidos.
export async function readStoredZip(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const files = new Map();
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    const signature = view.getUint32(offset, true);
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    if (signature !== 0x04034b50) throw new Error("O arquivo ZIP possui uma estrutura inválida.");
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    if (flags & 0x0008) throw new Error("O backup ZIP usa cabeçalhos não suportados.");
    if (method !== 0) throw new Error("O backup ZIP precisa usar o método STORE.");
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) throw new Error("O backup ZIP está incompleto ou corrompido.");
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    files.set(name, new Blob([bytes.slice(dataStart, dataEnd)]));
    offset = dataEnd;
  }
  if (!files.size) throw new Error("O arquivo ZIP está vazio ou inválido.");
  return files;
}
