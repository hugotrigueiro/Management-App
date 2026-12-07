// Social: aniversários e eventos sociais, guardados no Supabase no ambiente pessoal (Casa).
export function initSocial(ctx) {
  const { sb, h, $, toast, fail, store } = ctx;

  const TAGS = { familia_amigos: "Família e Amigos", profissional: "Profissional" };
  const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

  const S = {
    ws: null, loaded: false, loading: null, people: [], events: [],
    tab: store("s.tab") || "bdays", tag: store("s.tag") || "", q: "",
    editingP: null, editingE: null, pTag: "familia_amigos", eTag: "familia_amigos"
  };

  const norm = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const pad = (n) => String(n).padStart(2, "0");
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const DAY = 86400000;
  const intOrNull = (v) => { const n = parseInt(String(v).trim(), 10); return Number.isFinite(n) ? n : null; };
  const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // Próxima data do aniversário (29/02 cai em 28/02 nos anos não bissextos).
  function nextBday(p) {
    const t = today();
    const at = (y) => { const last = new Date(y, p.birth_month, 0).getDate(); return new Date(y, p.birth_month - 1, Math.min(p.birth_day, last)); };
    let d = at(t.getFullYear()); if (d < t) d = at(t.getFullYear() + 1);
    return d;
  }
  const daysUntil = (d) => Math.round((d - today()) / DAY);
  function whenLabel(n) {
    if (n === 0) return "Hoje";
    if (n === 1) return "Amanhã";
    if (n === -1) return "Ontem";
    if (n < 0) return `Há ${-n} dias`;
    if (n < 7) return `Em ${n} dias`;
    if (n < 60) return `Em ${n} dias`;
    const m = Math.round(n / 30); return `Em ${m} meses`;
  }

  /* ---------- Dados ---------- */
  async function load() {
    if (!S.ws) return;
    if (S.loading) return S.loading;
    S.loading = (async () => {
      try {
        const [p, e] = await Promise.all([
          sb.from("social_people").select("*").eq("workspace_id", S.ws).order("name"),
          sb.from("social_events").select("*").eq("workspace_id", S.ws).order("event_date")
        ]);
        if (p.error) throw p.error; if (e.error) throw e.error;
        S.people = p.data || []; S.events = e.data || []; S.loaded = true; render();
      } catch (err) {
        console.error(err);
        $("soc-root").replaceChildren(h("div", { class: "notice" }, [h("strong", { text: "Não consegui carregar a aba Social." }), h("span", { text: "Verifique a conexão e tente de novo." })]));
      } finally { S.loading = null; }
    })();
    return S.loading;
  }
  let reloadT;
  const reload = () => { clearTimeout(reloadT); reloadT = setTimeout(load, 300); };
  function setWorkspace(id) { if (id === S.ws) return; S.ws = id; S.loaded = false; S.people = []; S.events = []; }

  /* ---------- Render ---------- */
  function render() {
    for (const b of document.querySelectorAll("#soc-tabs button")) b.setAttribute("aria-pressed", String(b.dataset.tab === S.tab));
    $("soc-fab").setAttribute("aria-label", S.tab === "bdays" ? "Nova pessoa" : "Novo evento");
    const root = $("soc-root");
    if (!S.loaded) { root.replaceChildren(h("p", { class: "fin-status", text: "Carregando…" })); return; }
    const tools = h("div", { class: "tools" }, [
      h("input", { class: "search", type: "search", value: S.q, "aria-label": "Buscar",
        placeholder: S.tab === "bdays" ? "Buscar pessoa" : "Buscar evento ou local", oninput: (e) => { S.q = e.target.value; fill(); } }),
      h("div", { class: "seg", role: "group", "aria-label": "Classificação" }, [["", "Todos"], ["familia_amigos", "Família e Amigos"], ["profissional", "Profissional"]].map(([v, l]) =>
        h("button", { type: "button", "aria-pressed": String(S.tag === v), text: l, onclick: () => { S.tag = v; store("s.tag", v); render(); } })))
    ]);
    const box = h("div", { class: "soc-list" });
    const fill = () => box.replaceChildren(...(S.tab === "bdays" ? bdayBlocks() : eventBlocks()));
    fill();
    root.replaceChildren(tools, box);
  }

  const tagChip = (t) => h("span", { class: "tag soc-tag " + (t === "profissional" ? "pro" : "fam"), text: TAGS[t] || TAGS.familia_amigos });
  const sec = (title, n, items) => h("section", {}, [h("h2", {}, [title, n != null ? h("span", { text: "· " + n }) : null]), h("div", { class: "soc-grid" }, items)]);
  const empty = (t) => h("div", { class: "empty", text: t });

  function bdayBlocks() {
    const q = norm(S.q.trim());
    const list = S.people.filter((p) => (!S.tag || p.tag === S.tag) && (!q || norm(p.name + " " + p.notes).includes(q)));
    if (!S.people.length) return [empty("Nenhuma pessoa cadastrada ainda. Toque em + para adicionar.")];
    if (!list.length) return [empty("Ninguém com esses filtros.")];
    const withDate = list.filter((p) => p.birth_month).map((p) => ({ p, d: nextBday(p) }));
    withDate.forEach((x) => (x.n = daysUntil(x.d)));
    withDate.sort((a, b) => a.n - b.n || a.p.name.localeCompare(b.p.name, "pt-BR"));
    const soon = withDate.filter((x) => x.n <= 30);
    const blocks = [];
    if (soon.length) blocks.push(sec("Próximos 30 dias", soon.length, soon.map((x) => personCard(x.p, x.d, x.n, true))));
    const rest = withDate.filter((x) => x.n > 30);
    const byMonth = new Map();
    for (const x of rest) { const k = x.d.getFullYear() * 100 + x.d.getMonth(); if (!byMonth.has(k)) byMonth.set(k, []); byMonth.get(k).push(x); }
    for (const [k, xs] of [...byMonth.entries()].sort((a, b) => a[0] - b[0])) {
      blocks.push(sec(MESES[k % 100], xs.length, xs.map((x) => personCard(x.p, x.d, x.n, false))));
    }
    const noDate = list.filter((p) => !p.birth_month).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (noDate.length) blocks.push(sec("Sem data de aniversário", noDate.length, noDate.map((p) => personCard(p, null, null, false))));
    return blocks;
  }

  function personCard(p, d, n, highlight) {
    const idade = d && p.birth_year ? d.getFullYear() - p.birth_year : null;
    return h("button", { type: "button", class: "soc-card" + (n === 0 ? " today" : highlight && n <= 7 ? " near" : ""), onclick: () => openPerson(p) }, [
      h("span", { class: "soc-date" }, d ? [h("b", { text: pad(p.birth_day) }), h("span", { text: MESES[p.birth_month - 1].slice(0, 3) })] : [h("b", { text: "—" })]),
      h("span", { class: "soc-body" }, [
        h("span", { class: "title", text: p.name + (n === 0 ? " 🎂" : "") }),
        h("span", { class: "meta" }, [
          tagChip(p.tag),
          d ? h("span", { class: "tag" + (n === 0 ? " today" : n <= 7 ? " soon" : ""), text: whenLabel(n) + (n > 1 && n < 7 ? ` (${DIAS[d.getDay()]})` : "") }) : null,
          idade ? h("span", { class: "tag", text: `${n === 0 ? "Faz" : "Fará"} ${idade} anos` }) : null
        ]),
        p.notes ? h("span", { class: "desc", text: p.notes }) : null
      ])
    ]);
  }

  function eventBlocks() {
    const q = norm(S.q.trim());
    const list = S.events.filter((e) => (!S.tag || e.tag === S.tag) && (!q || norm([e.title, e.location, e.notes].join(" ")).includes(q)));
    if (!S.events.length) return [empty("Nenhum evento cadastrado ainda. Toque em + para adicionar.")];
    if (!list.length) return [empty("Nenhum evento com esses filtros.")];
    const t = iso(today());
    const next = list.filter((e) => e.event_date >= t).sort((a, b) => (a.event_date + (a.event_time || "")).localeCompare(b.event_date + (b.event_time || "")));
    const past = list.filter((e) => e.event_date < t).sort((a, b) => b.event_date.localeCompare(a.event_date));
    const blocks = [];
    blocks.push(next.length ? sec("Próximos", next.length, next.map(eventCard)) : sec("Próximos", 0, [empty("Nenhum evento marcado daqui para frente.")]));
    if (past.length) blocks.push(sec("Já aconteceram", past.length, past.map(eventCard)));
    return blocks;
  }

  function eventCard(e) {
    const d = parseISO(e.event_date), n = daysUntil(d);
    return h("button", { type: "button", class: "soc-card" + (n === 0 ? " today" : n > 0 && n <= 7 ? " near" : "") + (n < 0 ? " past" : ""), onclick: () => openEvent(e) }, [
      h("span", { class: "soc-date" }, [h("b", { text: pad(d.getDate()) }), h("span", { text: MESES[d.getMonth()].slice(0, 3) + (d.getFullYear() !== today().getFullYear() ? " " + String(d.getFullYear()).slice(2) : "") })]),
      h("span", { class: "soc-body" }, [
        h("span", { class: "title", text: e.title }),
        h("span", { class: "meta" }, [
          tagChip(e.tag),
          h("span", { class: "tag" + (n === 0 ? " today" : n > 0 && n <= 7 ? " soon" : ""), text: whenLabel(n) }),
          h("span", { class: "tag", text: DIAS[d.getDay()] + (e.event_time ? " · " + e.event_time.slice(0, 5) : "") }),
          e.location ? h("span", { class: "tag note", text: "📍 " + e.location }) : null
        ]),
        e.notes ? h("span", { class: "desc", text: e.notes }) : null
      ])
    ]);
  }

  /* ---------- Formulários ---------- */
  function paintTag(groupId, val) { for (const b of document.querySelectorAll(`#${groupId} button`)) b.setAttribute("aria-pressed", String(b.dataset.v === val)); }
  function armReset(id) { const b = $(id); b.classList.remove("armed"); b.textContent = "Excluir"; }

  function openPerson(p) {
    S.editingP = p || null;
    $("sp-h").textContent = p ? "Editar pessoa" : "Nova pessoa";
    $("sp-name").value = p ? p.name : "";
    S.pTag = p ? p.tag : (S.tag || "familia_amigos"); paintTag("sp-tag", S.pTag);
    $("sp-day").value = p && p.birth_day ? p.birth_day : "";
    $("sp-month").value = p && p.birth_month ? String(p.birth_month) : "";
    $("sp-year").value = p && p.birth_year ? p.birth_year : "";
    $("sp-notes").value = p ? p.notes : "";
    $("sp-del").hidden = !p; armReset("sp-del");
    $("ov-person").hidden = false; setTimeout(() => $("sp-name").focus(), 50);
  }
  async function savePerson(ev) {
    ev.preventDefault();
    const day = intOrNull($("sp-day").value), month = intOrNull($("sp-month").value);
    const row = { name: $("sp-name").value.trim(), tag: S.pTag, birth_day: day, birth_month: month, birth_year: intOrNull($("sp-year").value), notes: $("sp-notes").value.trim() };
    if (!row.name) { toast("Escreva o nome."); $("sp-name").focus(); return; }
    if ((day == null) !== (month == null)) { toast("Preencha o dia e o mês do aniversário, ou deixe os dois em branco."); return; }
    if (day != null && day > new Date(2024, month, 0).getDate()) { toast(`${MESES[month - 1]} não tem dia ${day}.`); $("sp-day").focus(); return; }
    await persist("social_people", S.editingP, row, "people", $("sp-save"), () => { $("ov-person").hidden = true; S.editingP = null; }, S.editingP ? "Pessoa atualizada." : "Pessoa adicionada.");
  }

  function openEvent(e) {
    S.editingE = e || null;
    $("se-h").textContent = e ? "Editar evento" : "Novo evento";
    $("se-title").value = e ? e.title : "";
    $("se-date").value = e ? e.event_date : "";
    $("se-time").value = e && e.event_time ? e.event_time.slice(0, 5) : "";
    $("se-loc").value = e ? e.location : "";
    S.eTag = e ? e.tag : (S.tag || "familia_amigos"); paintTag("se-tag", S.eTag);
    $("se-notes").value = e ? e.notes : "";
    $("se-del").hidden = !e; armReset("se-del");
    $("ov-sevent").hidden = false; setTimeout(() => $("se-title").focus(), 50);
  }
  async function saveEvent(ev) {
    ev.preventDefault();
    const row = { title: $("se-title").value.trim(), event_date: $("se-date").value, event_time: $("se-time").value || null, location: $("se-loc").value.trim(), tag: S.eTag, notes: $("se-notes").value.trim() };
    if (!row.title) { toast("Dê um nome para o evento."); $("se-title").focus(); return; }
    if (!row.event_date) { toast("Escolha a data do evento."); $("se-date").focus(); return; }
    await persist("social_events", S.editingE, row, "events", $("se-save"), () => { $("ov-sevent").hidden = true; S.editingE = null; }, S.editingE ? "Evento atualizado." : "Evento adicionado.");
  }

  async function persist(table, editing, row, key, btn, done, msg) {
    btn.disabled = true;
    try {
      if (editing) {
        const { data, error } = await sb.from(table).update(row).eq("id", editing.id).select().single(); if (error) throw error;
        S[key] = S[key].map((x) => (x.id === data.id ? data : x));
      } else {
        const { data, error } = await sb.from(table).insert({ ...row, workspace_id: S.ws }).select().single(); if (error) throw error;
        S[key] = [...S[key], data];
      }
      done(); render(); toast(msg);
    } catch (err) { fail(err); } finally { btn.disabled = false; }
  }
  async function remove(table, item, key, btnId, done, msg) {
    const b = $(btnId); if (!item) return;
    if (!b.classList.contains("armed")) { b.classList.add("armed"); b.textContent = "Confirmar exclusão"; return; }
    const { error } = await sb.from(table).delete().eq("id", item.id);
    if (error) { fail(error); return; }
    S[key] = S[key].filter((x) => x.id !== item.id); done(); render(); toast(msg);
  }

  /* ---------- Eventos de interface ---------- */
  $("soc-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]"); if (!b) return;
    S.tab = b.dataset.tab; S.q = ""; store("s.tab", S.tab); render(); window.scrollTo(0, 0);
  });
  $("soc-fab").addEventListener("click", () => { if (!S.ws) return; if (S.tab === "bdays") openPerson(null); else openEvent(null); });
  $("sp-month").replaceChildren(h("option", { value: "", text: "Mês" }), ...MESES.map((m, i) => h("option", { value: String(i + 1), text: m })));
  $("sp-tag").addEventListener("click", (e) => { const b = e.target.closest("button[data-v]"); if (b) { S.pTag = b.dataset.v; paintTag("sp-tag", S.pTag); } });
  $("se-tag").addEventListener("click", (e) => { const b = e.target.closest("button[data-v]"); if (b) { S.eTag = b.dataset.v; paintTag("se-tag", S.eTag); } });
  $("sp").addEventListener("submit", savePerson);
  $("se").addEventListener("submit", saveEvent);
  const closeP = () => { $("ov-person").hidden = true; S.editingP = null; };
  const closeE = () => { $("ov-sevent").hidden = true; S.editingE = null; };
  $("sp-cancel").addEventListener("click", closeP);
  $("se-cancel").addEventListener("click", closeE);
  $("sp-del").addEventListener("click", () => remove("social_people", S.editingP, "people", "sp-del", closeP, "Pessoa excluída."));
  $("se-del").addEventListener("click", () => remove("social_events", S.editingE, "events", "se-del", closeE, "Evento excluído."));
  $("ov-person").addEventListener("click", (e) => { if (e.target === $("ov-person")) closeP(); });
  $("ov-sevent").addEventListener("click", (e) => { if (e.target === $("ov-sevent")) closeE(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("ov-person").hidden) closeP(); else if (!$("ov-sevent").hidden) closeE();
  });

  return {
    setWorkspace, reload,
    show() { render(); if (!S.loaded) load(); }
  };
}
