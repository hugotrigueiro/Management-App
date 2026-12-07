// Culinária: receitas e inventário de vinhos, guardados no Supabase no ambiente pessoal (Casa).
export function initCook(ctx) {
  const { sb, h, $, toast, fail, store } = ctx;

  const C = {
    ws: null, loaded: false, loading: null,
    recipes: [], wines: [],
    tab: store("c.tab") || "recipes",
    rq: "", rcat: "", rfav: false,
    wq: "", wtype: "", wstock: store("c.wstock") || "stock",
    viewing: null, editingR: null, editingW: null
  };

  const R_CATS = ["Entrada", "Prato principal", "Acompanhamento", "Massa", "Sopa", "Salada", "Sobremesa", "Lanche", "Café da manhã", "Pão", "Molho", "Bebida"];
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
          sb.from("recipes").select("*").eq("workspace_id", C.ws).order("title"),
          sb.from("wines").select("*").eq("workspace_id", C.ws).order("name")
        ]);
        if (r.error) throw r.error; if (w.error) throw w.error;
        C.recipes = r.data || []; C.wines = w.data || []; C.loaded = true;
        render();
        if (C.viewing && !$("ov-recipe").hidden && $("rv").hidden === false) {
          const fresh = C.recipes.find((x) => x.id === C.viewing.id); if (fresh) showRecipe(fresh);
        }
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

  function renderRecipes() {
    const cats = uniqSorted(C.recipes.map((r) => r.category));
    if (C.rcat && !cats.includes(C.rcat)) C.rcat = "";
    const q = norm(C.rq.trim());
    const list = C.recipes.filter((r) => {
      if (C.rfav && !r.favorite) return false;
      if (C.rcat && r.category !== C.rcat) return false;
      if (q && !norm([r.title, r.category, (r.tags || []).join(" "), r.ingredients, r.notes].join(" ")).includes(q)) return false;
      return true;
    }).sort((a, b) => (b.favorite - a.favorite) || a.title.localeCompare(b.title, "pt-BR"));

    const tools = h("div", { class: "tools" }, [
      h("input", { class: "search", type: "search", placeholder: "Buscar receita ou ingrediente", "aria-label": "Buscar receita", value: C.rq,
        oninput: (e) => { C.rq = e.target.value; rerenderList(); } }),
      cats.length ? selectEl("Todas as categorias", cats, C.rcat, (v) => { C.rcat = v; render(); }, "Filtrar por categoria") : null,
      h("button", { type: "button", class: "toolbtn", "aria-pressed": String(C.rfav), text: "★ Favoritas", onclick: () => { C.rfav = !C.rfav; render(); } })
    ]);
    const summary = h("div", { class: "summary" }, [
      h("span", { class: "pill", text: `${C.recipes.length} ${C.recipes.length === 1 ? "receita" : "receitas"}` }),
      C.recipes.some((r) => r.favorite) ? h("span", { class: "pill", text: `${C.recipes.filter((r) => r.favorite).length} favoritas` }) : null
    ]);
    const box = h("div", { id: "cook-list" });
    const fill = () => {
      const groups = new Map();
      for (const r of list) { const k = r.category || "Sem categoria"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
      const keys = [...groups.keys()].sort((a, b) => (a === "Sem categoria") - (b === "Sem categoria") || a.localeCompare(b, "pt-BR"));
      box.replaceChildren(...(list.length ? keys.map((k) => h("section", {}, [
        h("h2", {}, [k, h("span", { text: "· " + groups.get(k).length })]),
        h("div", { class: "cook-grid" }, groups.get(k).map(recipeCard))
      ])) : [emptyState(C.recipes.length ? "Nenhuma receita com esses filtros." : "Nenhuma receita ainda. Toque em + para adicionar a primeira.")]));
    };
    fill();
    rerenderList = () => {
      const qq = norm(C.rq.trim());
      list.length = 0;
      for (const r of C.recipes) {
        if (C.rfav && !r.favorite) continue;
        if (C.rcat && r.category !== C.rcat) continue;
        if (qq && !norm([r.title, r.category, (r.tags || []).join(" "), r.ingredients, r.notes].join(" ")).includes(qq)) continue;
        list.push(r);
      }
      list.sort((a, b) => (b.favorite - a.favorite) || a.title.localeCompare(b.title, "pt-BR"));
      fill();
    };
    return [tools, summary, box];
  }
  let rerenderList = () => {};

  function recipeCard(r) {
    const nIng = linesOf(r.ingredients).length;
    return h("article", { class: "cook-card" }, [
      h("button", { type: "button", class: "cook-open", onclick: () => openRecipeView(r) }, [
        h("span", { class: "title", text: r.title }),
        r.notes ? h("span", { class: "desc", text: r.notes }) : null,
        h("span", { class: "meta" }, [
          r.prep_minutes ? h("span", { class: "tag", text: `⏱ ${fmtMin(r.prep_minutes)}` }) : null,
          r.servings ? h("span", { class: "tag", text: `${r.servings} ${r.servings === 1 ? "porção" : "porções"}` }) : null,
          nIng ? h("span", { class: "tag", text: `${nIng} ingredientes` }) : null,
          r.rating ? h("span", { class: "tag stars", text: stars(r.rating) }) : null,
          ...(r.tags || []).slice(0, 3).map((t) => h("span", { class: "tag note", text: t }))
        ])
      ]),
      h("button", { type: "button", class: "favbtn" + (r.favorite ? " on" : ""), "aria-pressed": String(!!r.favorite), "aria-label": r.favorite ? "Tirar dos favoritos" : "Marcar como favorita", text: r.favorite ? "★" : "☆",
        onclick: () => toggleFav(r) })
    ]);
  }
  const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + (m % 60) + " min" : ""}` : `${m} min`);

  async function toggleFav(r) {
    r.favorite = !r.favorite; render();
    const { error } = await sb.from("recipes").update({ favorite: r.favorite }).eq("id", r.id);
    if (error) { r.favorite = !r.favorite; render(); fail(error); }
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

  /* ---------- Receita: ver ---------- */
  function openRecipeView(r) { C.viewing = r; showRecipe(r); $("ov-recipe").hidden = false; }
  function showRecipe(r) {
    $("rv").hidden = false; $("rf").hidden = true;
    $("rv-title").textContent = r.title;
    const meta = $("rv-meta"); meta.replaceChildren(...[
      r.category ? h("span", { class: "tag client", text: r.category }) : null,
      r.prep_minutes ? h("span", { class: "tag", text: `⏱ ${fmtMin(r.prep_minutes)}` }) : null,
      r.servings ? h("span", { class: "tag", text: `${r.servings} ${r.servings === 1 ? "porção" : "porções"}` }) : null,
      r.rating ? h("span", { class: "tag stars", text: stars(r.rating) }) : null,
      ...(r.tags || []).map((t) => h("span", { class: "tag note", text: t }))
    ].filter(Boolean));
    const ing = linesOf(r.ingredients), steps = linesOf(r.steps);
    $("rv-body").replaceChildren(...[
      ing.length ? h("div", { class: "rv-block" }, [h("h4", { text: "Ingredientes" }), h("ul", { class: "rv-ing" }, ing.map((l) => h("li", {}, [h("label", {}, [h("input", { type: "checkbox" }), h("span", { text: l })])])))]) : null,
      steps.length ? h("div", { class: "rv-block" }, [h("h4", { text: "Modo de preparo" }), h("ol", { class: "rv-steps" }, steps.map((l) => h("li", { text: l })))]) : null,
      r.notes ? h("div", { class: "rv-block" }, [h("h4", { text: "Observações" }), h("p", { class: "rv-notes", text: r.notes })]) : null,
      r.source_url ? h("div", { class: "rv-block" }, [h("h4", { text: "Fonte" }), /^https?:\/\//i.test(r.source_url)
        ? h("a", { href: r.source_url, target: "_blank", rel: "noopener", text: r.source_url })
        : h("p", { class: "rv-notes", text: r.source_url })]) : null,
      !ing.length && !steps.length && !r.notes ? h("p", { class: "hint", text: "Sem ingredientes nem modo de preparo ainda. Toque em Editar para completar." }) : null
    ].filter(Boolean));
    const fav = $("rv-fav"); fav.textContent = r.favorite ? "★ Favorita" : "☆ Favoritar"; fav.classList.toggle("on", !!r.favorite);
  }
  function closeRecipe() { $("ov-recipe").hidden = true; C.viewing = null; C.editingR = null; }

  /* ---------- Receita: editar ---------- */
  function openRecipeForm(r) {
    C.editingR = r;
    $("ov-recipe").hidden = false; $("rv").hidden = true; $("rf").hidden = false;
    $("rf-h").textContent = r ? "Editar receita" : "Nova receita";
    $("rf-title").value = r ? r.title : "";
    $("rf-cat").value = r ? r.category : "";
    $("rf-min").value = r && r.prep_minutes != null ? r.prep_minutes : "";
    $("rf-serv").value = r && r.servings != null ? r.servings : "";
    $("rf-tags").value = r ? (r.tags || []).join(", ") : "";
    $("rf-ing").value = r ? r.ingredients : "";
    $("rf-steps").value = r ? r.steps : "";
    $("rf-src").value = r ? r.source_url : "";
    $("rf-notes").value = r ? r.notes : "";
    $("rf-rating").value = r && r.rating ? String(r.rating) : "";
    $("rf-fav").checked = !!(r && r.favorite);
    $("rf-del").hidden = !r; $("rf-del").classList.remove("armed"); $("rf-del").textContent = "Excluir";
    $("rf-cat-list").replaceChildren(...uniqSorted([...R_CATS, ...C.recipes.map((x) => x.category)]).map((c) => h("option", { value: c })));
    setTimeout(() => $("rf-title").focus(), 50);
  }
  async function saveRecipe(e) {
    e.preventDefault();
    const row = {
      title: $("rf-title").value.trim(), category: $("rf-cat").value.trim(),
      prep_minutes: intOrNull($("rf-min").value), servings: intOrNull($("rf-serv").value),
      tags: uniqSorted($("rf-tags").value.split(",")), ingredients: $("rf-ing").value.trim(), steps: $("rf-steps").value.trim(),
      source_url: $("rf-src").value.trim(), notes: $("rf-notes").value.trim(),
      rating: intOrNull($("rf-rating").value), favorite: $("rf-fav").checked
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
        C.recipes.push(saved);
      }
      toast(C.editingR ? "Receita atualizada." : "Receita salva.");
      C.editingR = null; render(); openRecipeView(saved);
    } catch (err) { fail(err); } finally { btn.disabled = false; }
  }
  async function deleteRecipe() {
    const b = $("rf-del"), r = C.editingR; if (!r) return;
    if (!b.classList.contains("armed")) { b.classList.add("armed"); b.textContent = "Confirmar exclusão"; return; }
    const { error } = await sb.from("recipes").delete().eq("id", r.id);
    if (error) { fail(error); return; }
    C.recipes = C.recipes.filter((x) => x.id !== r.id); closeRecipe(); render(); toast("Receita excluída.");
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
  $("rv-close").addEventListener("click", closeRecipe);
  $("rv-edit").addEventListener("click", () => openRecipeForm(C.viewing));
  $("rv-fav").addEventListener("click", async () => { if (C.viewing) { await toggleFav(C.viewing); showRecipe(C.viewing); } });
  $("rf").addEventListener("submit", saveRecipe);
  $("rf-cancel").addEventListener("click", () => { if (C.editingR) { const r = C.editingR; C.editingR = null; showRecipe(r); } else closeRecipe(); });
  $("rf-del").addEventListener("click", deleteRecipe);
  $("wf").addEventListener("submit", saveWine);
  $("wf-cancel").addEventListener("click", () => { $("ov-wine").hidden = true; C.editingW = null; });
  $("wf-del").addEventListener("click", deleteWine);
  $("ov-recipe").addEventListener("click", (e) => { if (e.target === $("ov-recipe")) closeRecipe(); });
  $("ov-wine").addEventListener("click", (e) => { if (e.target === $("ov-wine")) { $("ov-wine").hidden = true; C.editingW = null; } });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("ov-wine").hidden) { $("ov-wine").hidden = true; C.editingW = null; }
    else if (!$("ov-recipe").hidden) closeRecipe();
  });

  return {
    setWorkspace, reload,
    show() { render(); if (!C.loaded) load(); },
    get ws() { return C.ws; }
  };
}
