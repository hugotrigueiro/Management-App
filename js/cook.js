// Culinária: receitas e inventário de vinhos, guardados no Supabase no ambiente pessoal (Casa).
export function initCook(ctx) {
  const { sb, h, $, toast, fail, store } = ctx;

  const C = {
    ws: null, loaded: false, loading: null,
    recipes: [], wines: [],
    tab: store("c.tab") || "recipes",
    rq: "", rcat: "", rating: 0,
    wq: "", wtype: "", wstock: store("c.wstock") || "stock",
    viewing: null, editingR: null, editingW: null
  };

  const R_CATS = ["Café da manhã", "Prato principal", "Acompanhamento", "Sobremesa", "Lanche", "Bebida", "Outros"];
  const DIFF = { 1: "Muito fácil", 2: "Fácil", 3: "Média", 4: "Difícil", 5: "Chef" };
  const W_TYPES = ["Tinto", "Branco", "Rosé", "Espumante", "Laranja", "Sobremesa", "Fortificado"];
  const brl = (v) => "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const norm = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const stars = (n) => (n ? "★".repeat(n) + "☆".repeat(5 - n) : "");
  const linesOf = (txt) => (txt || "").split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter(Boolean);
  const intOrNull = (v) => { const n = parseInt(String(v).trim(), 10); return Number.isFinite(n) ? n : null; };
  const moneyOrNull = (v) => {
    let s = String(v || "").trim().replace(/[R$\s]/g, ""); if (!s) return null;
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    const n = parseFloat(s); return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const uniqSorted = (arr) => [...new Set(arr.map((x) => (x || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  /* ---------- Dados ---------- */
  async function load() {
    if (!C.ws) return;
    if (C.loading) return C.loading;
    C.loading = (async () => {
      try {
        const [r, w] = await Promise.all([
          sb.from("recipes").select("*").eq("workspace_id", C.ws).order("created_at", { ascending: false }),
          sb.from("wines").select("*").eq("workspace_id", C.ws).order("name")
        ]);
        if (r.error) throw r.error; if (w.error) throw w.error;
        C.recipes = r.data || []; C.wines = w.data || []; C.loaded = true;
        render();
        if (C.viewing && !$("ov-rview").hidden) {
          const fresh = C.recipes.find((x) => x.id === C.viewing.id); if (fresh && !fresh.deleted_at) showRecipe(fresh);
        }
        if (!$("ov-rtrash").hidden) renderTrash();
      } catch (e) {
        console.error(e);
        $("cook-root").replaceChildren(h("div", { class: "notice" }, [h("strong", { text: "Não consegui carregar a culinária." }), h("span", { text: "Verifique a conexão e tente de novo." })]));
      } finally { C.loading = null; }
    })();
    return C.loading;
  }
  let reloadT;
  const reload = () => { clearTimeout(reloadT); reloadT = setTimeout(load, 300); };

  function setWorkspace(id) {
    if (id === C.ws) return;
    C.ws = id; C.loaded = false; C.recipes = []; C.wines = [];
  }

  /* ---------- Render ---------- */
  function render() {
    for (const b of document.querySelectorAll("#cook-tabs button")) b.setAttribute("aria-pressed", String(b.dataset.tab === C.tab));
    $("cook-fab").setAttribute("aria-label", C.tab === "recipes" ? "Nova receita" : "Novo vinho");
    const root = $("cook-root");
    if (!C.loaded) { root.replaceChildren(h("p", { class: "fin-status", text: "Carregando…" })); return; }
    root.replaceChildren(...(C.tab === "recipes" ? renderRecipes() : renderWines()));
  }

  function renderWines() {
    const types = uniqSorted(C.wines.map((w) => w.wine_type));
    if (C.wtype && !types.includes(C.wtype)) C.wtype = "";
    const year = new Date().getFullYear();
    const emEstoque = C.wines.filter((w) => w.quantity > 0);
    const garrafas = emEstoque.reduce((a, w) => a + w.quantity, 0);
    const valor = emEstoque.reduce((a, w) => a + (w.price ? w.price * w.quantity : 0), 0);
    const urgentes = emEstoque.filter((w) => w.drink_until && w.drink_until <= year).length;

    const tools = h("div", { class: "tools" }, [
      h("input", { class: "search", type: "search", placeholder: "Buscar vinho, produtor, uva ou região", "aria-label": "Buscar vinho", value: C.wq,
        oninput: (e) => { C.wq = e.target.value; fillW(); } }),
      types.length ? selectEl("Todos os tipos", types, C.wtype, (v) => { C.wtype = v; render(); }, "Filtrar por tipo") : null,
      h("div", { class: "seg", role: "group", "aria-label": "Estoque" }, [["stock", "Em estoque"], ["out", "Acabaram"], ["all", "Todos"]].map(([v, l]) =>
        h("button", { type: "button", "aria-pressed": String(C.wstock === v), text: l, onclick: () => { C.wstock = v; store("c.wstock", v); render(); } })))
    ]);
    const summary = h("div", { class: "summary" }, [
      h("span", { class: "pill", text: `${garrafas} ${garrafas === 1 ? "garrafa" : "garrafas"}` }),
      h("span", { class: "pill", text: `${emEstoque.length} ${emEstoque.length === 1 ? "rótulo" : "rótulos"}` }),
      valor ? h("span", { class: "pill", text: `${brl(valor)} em estoque` }) : null,
      urgentes ? h("span", { class: "pill late", text: `${urgentes} para beber até ${year}` }) : null
    ]);
    const box = h("div", { id: "cook-list" });
    const fillW = () => {
      const q = norm(C.wq.trim());
      const list = C.wines.filter((w) => {
        if (C.wstock === "stock" && w.quantity <= 0) return false;
        if (C.wstock === "out" && w.quantity > 0) return false;
        if (C.wtype && w.wine_type !== C.wtype) return false;
        if (q && !norm([w.name, w.producer, w.grape, w.country, w.region, w.location, w.pairing, w.notes, w.vintage].join(" ")).includes(q)) return false;
        return true;
      });
      const groups = new Map();
      for (const w of list) { const k = w.wine_type || "Outros"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(w); }
      const order = (k) => { const i = W_TYPES.indexOf(k); return i < 0 ? 99 : i; };
      const keys = [...groups.keys()].sort((a, b) => order(a) - order(b) || a.localeCompare(b, "pt-BR"));
      box.replaceChildren(...(list.length ? keys.map((k) => {
        const items = groups.get(k).sort((a, b) => (a.drink_until || 9999) - (b.drink_until || 9999) || a.name.localeCompare(b.name, "pt-BR"));
        const n = items.reduce((a, w) => a + w.quantity, 0);
        return h("section", {}, [
          h("h2", {}, [k, h("span", { text: `· ${items.length} ${items.length === 1 ? "rótulo" : "rótulos"}${n ? ", " + n + (n === 1 ? " garrafa" : " garrafas") : ""}` })]),
          h("div", { class: "cook-grid" }, items.map((w) => wineCard(w, year)))
        ]);
      }) : [emptyState(C.wines.length ? "Nenhum vinho com esses filtros." : "Nenhum vinho cadastrado. Toque em + para adicionar o primeiro.")]));
    };
    fillW();
    return [tools, summary, box];
  }

  function wineCard(w, year) {
    const origem = [w.region, w.country].filter(Boolean).join(", ");
    const sub = [w.producer, w.vintage].filter(Boolean).join(" · ");
    const late = w.quantity > 0 && w.drink_until && w.drink_until <= year;
    return h("article", { class: "cook-card wine t-" + norm(w.wine_type).replace(/[^a-z]/g, "") + (w.quantity <= 0 ? " out" : "") }, [
      h("button", { type: "button", class: "cook-open", onclick: () => openWine(w) }, [
        h("span", { class: "title", text: w.name }),
        sub ? h("span", { class: "desc", text: sub }) : null,
        h("span", { class: "meta" }, [
          h("span", { class: "tag wtype", text: w.wine_type || "Vinho" }),
          w.grape ? h("span", { class: "tag", text: w.grape }) : null,
          origem ? h("span", { class: "tag", text: origem }) : null,
          w.drink_until ? h("span", { class: "tag" + (late ? " late" : ""), text: `Beber até ${w.drink_until}` }) : null,
          w.price ? h("span", { class: "tag", text: brl(w.price) }) : null,
          w.location ? h("span", { class: "tag note", text: w.location }) : null,
          w.rating ? h("span", { class: "tag stars", text: stars(w.rating) }) : null
        ])
      ]),
      h("div", { class: "qty", role: "group", "aria-label": "Garrafas" }, [
        h("button", { type: "button", "aria-label": "Tirar uma garrafa", text: "−", disabled: w.quantity <= 0 || null, onclick: () => bump(w, -1) }),
        h("span", { class: "n", text: String(w.quantity) }),
        h("button", { type: "button", "aria-label": "Somar uma garrafa", text: "+", onclick: () => bump(w, 1) })
      ])
    ]);
  }

  async function bump(w, d) {
    const q = Math.max(0, w.quantity + d); if (q === w.quantity) return;
    const old = w.quantity; w.quantity = q; render();
    const { error } = await sb.from("wines").update({ quantity: q }).eq("id", w.id);
    if (error) { w.quantity = old; render(); fail(error); return; }
    if (q === 0) toast(`${w.name}: acabou. Ele fica em "Acabaram" para você recomprar ou registrar de novo.`);
  }

  function selectEl(allLabel, opts, val, onchange, aria) {
    const s = h("select", { class: "cook-sel", "aria-label": aria, onchange: (e) => onchange(e.target.value) },
      [h("option", { value: "", text: allLabel }), ...opts.map((o) => h("option", { value: o, text: o }))]);
    s.value = val; s.classList.toggle("on", !!val); return s;
  }
  const emptyState = (t) => h("div", { class: "empty", text: t });

  /* ---------- Receitas (caderno) ---------- */
  const isSection = (l) => /^\s*[—–-]{1,2}\s*.+?\s*[—–-]{1,2}\s*$/.test(l);
  const sectionName = (l) => l.replace(/^\s*[—–-]{1,2}\s*|\s*[—–-]{1,2}\s*$/g, "");
  const timeLine = (r) => [r.prep_time, r.cook_time].filter(Boolean).join(" + ");
  const live = () => C.recipes.filter((r) => !r.deleted_at);
  const trashed = () => C.recipes.filter((r) => r.deleted_at).sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));

  function renderRecipes() {
    const all = live();
    const counts = {}; for (const r of all) counts[r.category] = (counts[r.category] || 0) + 1;
    const cats = [...R_CATS, ...Object.keys(counts).filter((c) => !R_CATS.includes(c)).sort()];
    if (C.rcat && !cats.includes(C.rcat)) C.rcat = "";
    const nTrash = trashed().length;

    const tools = h("div", { class: "tools rc-tools" }, [
      h("input", { class: "search", type: "search", placeholder: "Buscar por nome ou ingrediente", "aria-label": "Buscar receita", value: C.rq,
        oninput: (e) => { C.rq = e.target.value; fill(); } }),
      h("button", { type: "button", class: "toolbtn", onclick: openTrash, "aria-label": "Lixeira" }, [
        "🗑 Lixeira", nTrash ? h("span", { class: "badge", text: String(nTrash) }) : null])
    ]);
    const tabs = h("div", { class: "rc-cats", role: "tablist", "aria-label": "Categorias" }, [["", "Todas", all.length], ...cats.map((c) => [c, c, counts[c] || 0])].map(([v, l, n]) =>
      h("button", { type: "button", role: "tab", "aria-selected": String(C.rcat === v), onclick: () => { C.rcat = v; render(); } }, [l, h("span", { class: "n", text: String(n) })])));
    const grid = h("div", { class: "rc-grid" });
    const fill = () => {
      const q = norm(C.rq.trim());
      const list = all.filter((r) => (!C.rcat || r.category === C.rcat) &&
        (!q || norm(r.title).includes(q) || (r.ingredients || []).some((i) => norm(i).includes(q))));
      grid.replaceChildren(...(list.length ? list.map(recipeCard) : [h("div", { class: "empty rc-empty" }, [
        h("strong", { text: all.length ? "Nenhuma receita encontrada." : "O caderno ainda está em branco." }),
        h("span", { text: all.length ? "Tente outra busca ou categoria." : "Toque em + para guardar a primeira receita." })])]));
    };
    fill();
    return [tools, h("div", { class: "rc-layout" }, [tabs, h("div", { class: "rc-board" }, [grid])])];
  }

  function recipeCard(r) {
    return h("article", { class: "rc-card", tabindex: "0", role: "button", "aria-label": r.title,
      onclick: (e) => { if (!e.target.closest(".rc-act")) openRecipeView(r); },
      onkeydown: (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); openRecipeView(r); } } }, [
      h("div", { class: "rc-acts" }, [
        h("button", { type: "button", class: "rc-act", "aria-label": "Editar receita", title: "Editar", text: "✎", onclick: () => openRecipeForm(r) }),
        h("button", { type: "button", class: "rc-act", "aria-label": "Mover para a lixeira", title: "Mover para a lixeira", text: "✕", onclick: () => moveToTrash(r) })
      ]),
      h("span", { class: "rc-cat", text: r.category || "Outros" }),
      h("h3", { text: r.title }),
      h("div", { class: "rc-meta" }, [h("span", { text: timeLine(r) }), h("span", { class: "rc-stars", text: "★".repeat(r.rating || 0) + "☆".repeat(5 - (r.rating || 0)) })])
    ]);
  }

  // Confirmação no padrão do caderno.
  let askResolve = null;
  function ask(msg, ok) {
    $("cf-msg").textContent = msg; $("cf-ok").textContent = ok || "Confirmar"; $("ov-confirm").hidden = false;
    return new Promise((res) => { askResolve = res; });
  }
  function askDone(v) { $("ov-confirm").hidden = true; if (askResolve) { const r = askResolve; askResolve = null; r(v); } }

  async function moveToTrash(r) {
    if (!(await ask(`Mover "${r.title}" para a lixeira?`, "Mover para a lixeira"))) return;
    const at = new Date().toISOString();
    const { error } = await sb.from("recipes").update({ deleted_at: at }).eq("id", r.id);
    if (error) { fail(error); return; }
    r.deleted_at = at; closeRecipeView(); render(); toast("Receita movida para a lixeira.");
  }

  /* ver */
  function openRecipeView(r) { C.viewing = r; showRecipe(r); $("ov-rview").hidden = false; }
  function closeRecipeView() { $("ov-rview").hidden = true; C.viewing = null; }
  function showRecipe(r) {
    $("rv-cat").textContent = r.category || "Outros";
    $("rv-title").textContent = r.title;
    $("rv-stars").textContent = "★".repeat(r.rating || 0) + "☆".repeat(5 - (r.rating || 0));
    $("rv-diff").textContent = "· " + (DIFF[r.difficulty] || "Média");
    $("rv-prep").textContent = r.prep_time || "—"; $("rv-cook").textContent = r.cook_time || "—"; $("rv-serves").textContent = r.serves || "—";
    const ing = $("rv-ing"); ing.replaceChildren(...(r.ingredients || []).map((l) => isSection(l)
      ? h("li", { class: "sec", text: sectionName(l) })
      : h("li", {}, [h("label", {}, [h("input", { type: "checkbox" }), h("span", { text: l })])])));
    $("rv-dir").replaceChildren(...(r.directions || []).map((l) => h("li", { text: l })));
    $("rv-ing-box").hidden = !(r.ingredients || []).length; $("rv-dir-box").hidden = !(r.directions || []).length;
    $("rv-notes-box").hidden = !r.notes; $("rv-notes").textContent = r.notes || "";
  }

  /* formulário */
  let dragRow = null;
  function dynLine(listId, value, focus) {
    const list = $(listId);
    const input = h("input", { type: "text", value: value || "", maxlength: "300",
      placeholder: listId === "rf-ing" ? "Ex.: 2 xícaras de farinha (ou — Cobertura — para um subtítulo)" : "Descreva o passo" });
    const row = h("div", { class: "dyn-item" }, [
      h("span", { class: "drag-handle", title: "Arrastar para reordenar", "aria-hidden": "true" }, [h("span"), h("span"), h("span")]),
      input,
      h("button", { type: "button", class: "dyn-del", "aria-label": "Remover linha", text: "✕", onclick: () => { const nx = row.nextElementSibling || row.previousElementSibling; row.remove(); if (!list.children.length) dynLine(listId, "", true); else if (nx) nx.querySelector("input").focus(); } })
    ]);
    input.value = value || "";
    // Enter cria a próxima linha logo abaixo; colar várias linhas vira várias linhas.
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); const nr = dynLine(listId, "", true); row.after(nr); nr.querySelector("input").focus(); }
      else if (e.key === "Backspace" && !input.value && list.children.length > 1) {
        e.preventDefault(); const pv = row.previousElementSibling || row.nextElementSibling; row.remove(); const pi = pv.querySelector("input"); pi.focus(); pi.setSelectionRange(pi.value.length, pi.value.length);
      }
    });
    input.addEventListener("paste", (e) => {
      const txt = (e.clipboardData || window.clipboardData).getData("text");
      const parts = txt.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim()).filter(Boolean);
      if (parts.length < 2) return;
      e.preventDefault();
      // Linha vazia recebe o primeiro item; linha já preenchida mantém o texto e os itens entram abaixo.
      const rest = input.value.trim() ? parts : parts.slice(1);
      if (!input.value.trim()) input.value = parts[0];
      let after = row;
      for (const p of rest) { const nr = dynLine(listId, p); after.after(nr); after = nr; }
      after.querySelector("input").focus();
    });
    // Reordenar arrastando a alça (mouse e toque).
    const handle = row.querySelector(".drag-handle");
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault(); dragRow = row; row.classList.add("dragging");
      const move = (ev) => {
        const rows = [...list.querySelectorAll(".dyn-item:not(.dragging)")];
        const after = rows.find((r) => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; }) || null;
        // Só mexe no DOM quando a posição muda, para não perder o arraste.
        if (after ? row.nextElementSibling !== after : list.lastElementChild !== row) list.insertBefore(row, after);
      };
      const end = () => {
        row.classList.remove("dragging"); dragRow = null;
        document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", end); document.removeEventListener("pointercancel", end);
      };
      document.addEventListener("pointermove", move); document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end);
    });
    if (!focus || row.parentNode) return row;
    list.append(row); input.focus(); return row;
  }
  function fillDyn(listId, values) {
    const list = $(listId); list.replaceChildren();
    for (const v of (values && values.length ? values : [""])) list.append(dynLine(listId, v));
  }
  const dynValues = (listId) => [...$(listId).querySelectorAll("input")].map((i) => i.value.trim()).filter(Boolean);
  function paintStars() { for (const sp of document.querySelectorAll("#rf-rating button")) sp.classList.toggle("on", Number(sp.dataset.v) <= C.rating); }

  function openRecipeForm(r) {
    C.editingR = r || null;
    $("rf-h").textContent = r ? "Editar receita" : "Nova receita";
    const cats = [...R_CATS, ...live().map((x) => x.category).filter((c) => c && !R_CATS.includes(c))];
    $("rf-cat").replaceChildren(...[...new Set(cats)].map((c) => h("option", { value: c, text: c })));
    $("rf-cat").value = r ? r.category : R_CATS[0];
    $("rf-title").value = r ? r.title : "";
    $("rf-diff").value = String(r ? r.difficulty || 3 : 3);
    $("rf-prep").value = r ? r.prep_time : ""; $("rf-cook").value = r ? r.cook_time : ""; $("rf-serves").value = r ? r.serves : "";
    $("rf-notes").value = r ? r.notes : "";
    C.rating = r ? r.rating || 0 : 0; paintStars();
    fillDyn("rf-ing", r && r.ingredients); fillDyn("rf-dir", r && r.directions);
    $("ov-rview").hidden = true;
    $("ov-rform").hidden = false; $("rf").scrollTop = 0;
    setTimeout(() => $("rf-title").focus(), 50);
  }
  function closeRecipeForm() { $("ov-rform").hidden = true; const back = C.editingR; C.editingR = null; if (back && C.viewing) openRecipeView(back); }
  async function saveRecipe(e) {
    e.preventDefault();
    const row = {
      title: $("rf-title").value.trim(), category: $("rf-cat").value, difficulty: Number($("rf-diff").value) || 3,
      prep_time: $("rf-prep").value.trim(), cook_time: $("rf-cook").value.trim(), serves: $("rf-serves").value.trim(),
      rating: C.rating || null, ingredients: dynValues("rf-ing"), directions: dynValues("rf-dir"), notes: $("rf-notes").value.trim()
    };
    if (!row.title) { toast("Dê um nome para a receita."); $("rf-title").focus(); return; }
    const btn = $("rf-save"); btn.disabled = true;
    try {
      let saved;
      if (C.editingR) {
        const { data, error } = await sb.from("recipes").update(row).eq("id", C.editingR.id).select().single(); if (error) throw error; saved = data;
        C.recipes = C.recipes.map((x) => (x.id === saved.id ? saved : x));
      } else {
        const { data, error } = await sb.from("recipes").insert({ ...row, workspace_id: C.ws }).select().single(); if (error) throw error; saved = data;
        C.recipes.unshift(saved);
      }
      $("ov-rform").hidden = true; C.editingR = null;
      toast("Receita guardada."); render(); openRecipeView(saved);
    } catch (err) { fail(err); } finally { btn.disabled = false; }
  }

  /* lixeira */
  function openTrash() { renderTrash(); $("ov-rtrash").hidden = false; }
  function renderTrash() {
    const t = trashed();
    $("rt-empty").disabled = !t.length;
    $("rt-list").replaceChildren(...(t.length ? t.map((r) => h("div", { class: "trash-item" }, [
      h("div", { class: "ti-info" }, [h("div", { class: "title", text: r.title }),
        h("div", { class: "ti-meta", text: `${r.category} · excluída em ${new Date(r.deleted_at).toLocaleDateString("pt-BR")}` })]),
      h("div", { class: "ti-actions" }, [
        h("button", { type: "button", class: "btn secondary", text: "Restaurar", onclick: () => restore(r) }),
        h("button", { type: "button", class: "btn danger", text: "Excluir de vez", onclick: () => purge([r]) })
      ])
    ])) : [h("p", { class: "empty", text: "A lixeira está vazia." })]));
  }
  async function restore(r) {
    const { error } = await sb.from("recipes").update({ deleted_at: null }).eq("id", r.id);
    if (error) { fail(error); return; }
    r.deleted_at = null; render(); renderTrash(); toast("Receita restaurada.");
  }
  async function purge(list) {
    if (!list.length) return;
    const msg = list.length === 1 ? `Excluir "${list[0].title}" definitivamente? Essa ação não pode ser desfeita.`
      : `Esvaziar a lixeira? ${list.length} receitas serão excluídas definitivamente.`;
    $("ov-rtrash").hidden = true;
    const ok = await ask(msg, list.length === 1 ? "Excluir de vez" : "Esvaziar lixeira");
    $("ov-rtrash").hidden = false;
    if (!ok) return;
    const ids = list.map((r) => r.id);
    const { error } = await sb.from("recipes").delete().in("id", ids);
    if (error) { fail(error); return; }
    C.recipes = C.recipes.filter((r) => !ids.includes(r.id)); render(); renderTrash();
    toast(list.length === 1 ? "Receita excluída definitivamente." : "Lixeira esvaziada.");
  }

  function wireRecipes() {
    $("rv-close").addEventListener("click", closeRecipeView);
    $("rv-x").addEventListener("click", closeRecipeView);
    $("rv-edit").addEventListener("click", () => { const r = C.viewing; openRecipeForm(r); C.viewing = r; });
    $("rv-trash").addEventListener("click", () => C.viewing && moveToTrash(C.viewing));
    $("rf").addEventListener("submit", saveRecipe);
    $("rf-cancel").addEventListener("click", closeRecipeForm);
    $("rf-x").addEventListener("click", closeRecipeForm);
    $("rf-add-ing").addEventListener("click", () => dynLine("rf-ing", "", true));
    $("rf-add-dir").addEventListener("click", () => dynLine("rf-dir", "", true));
    for (const b of document.querySelectorAll("#rf-rating button")) b.addEventListener("click", () => { const v = Number(b.dataset.v); C.rating = C.rating === v ? 0 : v; paintStars(); });
    $("rt-close").addEventListener("click", () => ($("ov-rtrash").hidden = true));
    $("rt-empty").addEventListener("click", () => purge(trashed()));
    $("cf-ok").addEventListener("click", () => askDone(true));
    $("cf-cancel").addEventListener("click", () => askDone(false));
    for (const [ov, close] of [["ov-rview", closeRecipeView], ["ov-rform", closeRecipeForm], ["ov-rtrash", () => ($("ov-rtrash").hidden = true)], ["ov-confirm", () => askDone(false)]]) {
      $(ov).addEventListener("click", (e) => { if (e.target === $(ov)) close(); });
    }
  }
  /* ---------- Vinho ---------- */
  function openWine(w) {
    C.editingW = w;
    $("wf-h").textContent = w ? "Editar vinho" : "Novo vinho";
    $("wf-type").replaceChildren(...uniqSorted([...W_TYPES, ...C.wines.map((x) => x.wine_type)]).sort((a, b) => {
      const ia = W_TYPES.indexOf(a), ib = W_TYPES.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, "pt-BR");
    }).map((t) => h("option", { value: t, text: t })));
    const v = (k, d = "") => (w && w[k] != null ? w[k] : d);
    $("wf-name").value = v("name"); $("wf-producer").value = v("producer"); $("wf-type").value = v("wine_type", "Tinto");
    $("wf-grape").value = v("grape"); $("wf-country").value = v("country"); $("wf-region").value = v("region");
    $("wf-vintage").value = v("vintage"); $("wf-qty").value = v("quantity", 1);
    $("wf-price").value = w && w.price != null ? Number(w.price).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "";
    $("wf-loc").value = v("location"); $("wf-until").value = v("drink_until");
    $("wf-rating").value = w && w.rating ? String(w.rating) : ""; $("wf-pair").value = v("pairing"); $("wf-notes").value = v("notes");
    const dl = (id, k) => $(id).replaceChildren(...uniqSorted(C.wines.map((x) => x[k])).map((c) => h("option", { value: c })));
    dl("wf-country-list", "country"); dl("wf-region-list", "region"); dl("wf-grape-list", "grape"); dl("wf-producer-list", "producer"); dl("wf-loc-list", "location");
    $("wf-del").hidden = !w; $("wf-del").classList.remove("armed"); $("wf-del").textContent = "Excluir";
    $("ov-wine").hidden = false;
    setTimeout(() => $("wf-name").focus(), 50);
  }
  async function saveWine(e) {
    e.preventDefault();
    const row = {
      name: $("wf-name").value.trim(), producer: $("wf-producer").value.trim(), wine_type: $("wf-type").value,
      grape: $("wf-grape").value.trim(), country: $("wf-country").value.trim(), region: $("wf-region").value.trim(),
      vintage: intOrNull($("wf-vintage").value), quantity: Math.max(0, intOrNull($("wf-qty").value) ?? 0),
      price: moneyOrNull($("wf-price").value), location: $("wf-loc").value.trim(), drink_until: intOrNull($("wf-until").value),
      rating: intOrNull($("wf-rating").value), pairing: $("wf-pair").value.trim(), notes: $("wf-notes").value.trim()
    };
    if (!row.name) { toast("Dê um nome para o vinho."); $("wf-name").focus(); return; }
    const btn = $("wf-save"); btn.disabled = true;
    try {
      if (C.editingW) {
        const { data, error } = await sb.from("wines").update(row).eq("id", C.editingW.id).select().single(); if (error) throw error;
        C.wines = C.wines.map((x) => (x.id === data.id ? data : x));
      } else {
        const { data, error } = await sb.from("wines").insert({ ...row, workspace_id: C.ws }).select().single(); if (error) throw error;
        C.wines.push(data);
      }
      toast(C.editingW ? "Vinho atualizado." : "Vinho adicionado ao inventário.");
      $("ov-wine").hidden = true; C.editingW = null; render();
    } catch (err) { fail(err); } finally { btn.disabled = false; }
  }
  async function deleteWine() {
    const b = $("wf-del"), w = C.editingW; if (!w) return;
    if (!b.classList.contains("armed")) { b.classList.add("armed"); b.textContent = "Confirmar exclusão"; return; }
    const { error } = await sb.from("wines").delete().eq("id", w.id);
    if (error) { fail(error); return; }
    C.wines = C.wines.filter((x) => x.id !== w.id); $("ov-wine").hidden = true; C.editingW = null; render(); toast("Vinho excluído.");
  }

  /* ---------- Eventos ---------- */
  $("cook-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]"); if (!b) return;
    C.tab = b.dataset.tab; store("c.tab", C.tab); render(); window.scrollTo(0, 0);
  });
  $("cook-fab").addEventListener("click", () => { if (!C.ws) return; if (C.tab === "recipes") openRecipeForm(null); else openWine(null); });
  wireRecipes();
  $("wf").addEventListener("submit", saveWine);
  $("wf-cancel").addEventListener("click", () => { $("ov-wine").hidden = true; C.editingW = null; });
  $("wf-del").addEventListener("click", deleteWine);
  $("ov-wine").addEventListener("click", (e) => { if (e.target === $("ov-wine")) { $("ov-wine").hidden = true; C.editingW = null; } });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("ov-wine").hidden) { $("ov-wine").hidden = true; C.editingW = null; }
    else if (!$("ov-confirm").hidden) askDone(false);
    else if (!$("ov-rform").hidden) closeRecipeForm();
    else if (!$("ov-rtrash").hidden) $("ov-rtrash").hidden = true;
    else if (!$("ov-rview").hidden) closeRecipeView();
  });

  return {
    setWorkspace, reload,
    show() { render(); if (!C.loaded) load(); },
    get ws() { return C.ws; }
  };
}
