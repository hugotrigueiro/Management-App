// Fitness: treinos do Hugo (Simples e Completo), registro diário por exercício, ofensiva e gráficos.
// Cada pessoa vê só os próprios registros (RLS por user_id).
export function initFitness(ctx) {
  const { sb, h, $, toast, fail, store } = ctx;

  const PLANS = {
    simples: {
      nome: "Simples", series: 1, desc: "1 série · todo dia",
      grupos: [
        ["Braços", [["flexao", "Flexões clássicas", 10, "rep"], ["flexao_militar", "Flexões militares", 5, "rep"], ["rosca", "Roscas simultâneas (giro de punho)", 10, "rep"]]],
        ["Core", [["prancha", "Prancha até a fadiga", null, "seg"]]],
        ["Ombro", [["elevacao", "Elevações laterais", 5, "rep"]]],
        ["Trapézio", [["encolhimento", "Encolhimento de ombros (com halteres)", 10, "rep"]]],
        ["Pernas", [["murphy", "Agachamento Murphy", 10, "rep"]]]
      ]
    },
    completo: {
      nome: "Completo", series: 3, desc: "3 séries",
      grupos: [
        ["Braços", [["flexao", "Flexões clássicas", 10, "rep"], ["flexao_militar", "Flexões militares", 5, "rep"], ["rosca", "Roscas simultâneas (giro de punho)", 10, "rep"]]],
        ["Core", [["abdominal", "Abdominais", 20, "rep"], ["prancha", "Prancha até a fadiga", null, "seg"]]],
        ["Ombro", [["elevacao", "Elevações laterais", 5, "rep"]]],
        ["Trapézio", [["remada_alta", "Remadas altas", 10, "rep"]]],
        ["Pernas", [["bulgaro", "Agachamento búlgaro (com halteres)", 5, "rep"], ["murphy", "Agachamento Murphy", 10, "rep"]]],
        ["Costas", [["pulldown", "Pull down", 5, "rep"]]],
        ["Hábitos", [["caminhada", "Caminhar", 3, "km", 1]]]
      ]
    }
  };
  const UNIT = { rep: "rep.", seg: "seg", km: "km" };

  const F = {
    uid: null, loaded: false, loading: null, logs: [],
    plan: store("f.plan") === "completo" ? "completo" : "simples",
    day: null, chartEx: null, timer: null
  };
  const pad = (n) => String(n).padStart(2, "0");
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => isoOf(new Date());
  const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return isoOf(d); };
  const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const fmtDay = (s) => { const d = parse(s); return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`; };
  const num = (v, u) => (u === "km" ? Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : String(Math.round(Number(v))));
  const fmtSec = (s) => (s >= 60 ? `${Math.floor(s / 60)}min ${pad(Math.round(s % 60))}s` : `${Math.round(s)}s`);
  const show = (v, u) => (u === "seg" ? fmtSec(v) : `${num(v, u)} ${UNIT[u]}`);
  const exercises = (plan) => PLANS[plan].grupos.flatMap(([g, xs]) => xs.map(([k, n, t, u, s]) => ({ k, n, t, u, g, sets: s || PLANS[plan].series })));

  /* ---------- Dados ---------- */
  const key = (w, d, e) => `${w}|${d}|${e}`;
  let idx = new Map();
  function reindex() { idx = new Map(F.logs.map((l) => [key(l.workout, l.log_date, l.exercise), l])); }
  async function load() {
    if (F.loading) return F.loading;
    F.loading = (async () => {
      try {
        if (!F.uid) { const { data } = await sb.auth.getSession(); F.uid = data && data.session ? data.session.user.id : null; }
        const { data, error } = await sb.from("fit_logs").select("*").order("log_date");
        if (error) throw error;
        F.logs = (data || []).map((l) => ({ ...l, sets: (l.sets || []).map(Number) })); reindex(); F.loaded = true; render();
      } catch (e) {
        console.error(e);
        $("fit-root").replaceChildren(h("div", { class: "notice" }, [h("strong", { text: "Não consegui carregar os treinos." }), h("span", { text: "Verifique a conexão e tente de novo." })]));
      } finally { F.loading = null; }
    })();
    return F.loading;
  }
  const total = (l) => (l ? l.sets.reduce((a, b) => a + (Number(b) || 0), 0) : 0);
  function doneDays(plan) {
    const s = new Set();
    for (const l of F.logs) if (l.workout === plan && total(l) > 0) s.add(l.log_date);
    return s;
  }
  function streaks(plan) {
    const s = doneDays(plan), t = today();
    let start = s.has(t) ? t : addDays(t, -1), cur = 0;
    while (s.has(start)) { cur++; start = addDays(start, -1); }
    const sorted = [...s].sort();
    let best = 0, run = 0, prev = null;
    for (const d of sorted) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
    return { cur, best, total: s.size, todayDone: s.has(t), days: s };
  }

  const pending = new Map();
  function queueSave(plan, day, ex, sets) {
    const k = key(plan, day, ex);
    const clean = sets.map((v) => (v === "" || v == null || isNaN(v) ? null : Math.max(0, Number(v))));
    let l = idx.get(k);
    if (!l) { l = { workout: plan, log_date: day, exercise: ex, sets: [] }; F.logs.push(l); idx.set(k, l); }
    l.sets = clean.map((v) => (v == null ? 0 : v));
    l._empty = clean.every((v) => v == null || v === 0);
    paintStatus("Salvando…");
    clearTimeout(pending.get(k));
    pending.set(k, setTimeout(() => persist(l, k), 600));
    renderSummary();
  }
  async function persist(l, k) {
    pending.delete(k);
    try {
      if (l._empty) {
        if (l.id) { const { error } = await sb.from("fit_logs").delete().eq("id", l.id); if (error) throw error; }
        F.logs = F.logs.filter((x) => x !== l); reindex();
      } else {
        const row = { user_id: F.uid, workout: l.workout, log_date: l.log_date, exercise: l.exercise, sets: l.sets };
        const { data, error } = await sb.from("fit_logs").upsert(row, { onConflict: "user_id,workout,log_date,exercise" }).select().single();
        if (error) throw error;
        if (data && data.id) l.id = data.id;
      }
      if (!pending.size) paintStatus("Salvo");
      renderSummary();
    } catch (e) { paintStatus("Não salvou"); fail(e); }
  }
  function paintStatus(t) { const el = $("fit-status"); if (el) el.textContent = t; }

  /* ---------- Render ---------- */
  function render() {
    for (const b of document.querySelectorAll("#fit-tabs button")) b.setAttribute("aria-pressed", String(b.dataset.plan === F.plan));
    const root = $("fit-root");
    if (!F.loaded) { root.replaceChildren(h("p", { class: "fin-status", text: "Carregando…" })); return; }
    if (!F.day) F.day = today();
    const exs = exercises(F.plan);
    if (!F.chartEx || !exs.some((e) => e.k === F.chartEx)) F.chartEx = "all";
    root.replaceChildren(
      h("div", { id: "fit-summary" }),
      h("div", { class: "fit-grid" }, [renderLog(exs), h("div", { id: "fit-charts", class: "fit-card" })])
    );
    renderSummary();
  }

  function renderSummary() {
    const box = $("fit-summary"); if (!box) return;
    const st = streaks(F.plan), t = today();
    const strip = [];
    for (let i = 13; i >= 0; i--) {
      const d = addDays(t, -i), dd = parse(d);
      strip.push(h("span", { class: "fit-dot" + (st.days.has(d) ? " on" : "") + (d === t ? " today" : ""), title: fmtDay(d) }, [h("i"), h("b", { text: DIAS[dd.getDay()].slice(0, 1).toUpperCase() })]));
    }
    const msg = st.cur === 0 ? (st.total ? "A ofensiva zerou. Hoje é um bom dia para recomeçar." : "Registre o primeiro treino para começar a ofensiva.")
      : st.todayDone ? "Treino de hoje feito." : "Falta o treino de hoje para manter a ofensiva.";
    box.replaceChildren(h("div", { class: "fit-hero" + (st.cur && !st.todayDone ? " risk" : "") }, [
      h("div", { class: "fit-streak" }, [h("b", { text: String(st.cur) }), h("span", { text: st.cur === 1 ? "dia de ofensiva" : "dias de ofensiva" })]),
      h("div", { class: "fit-hero-body" }, [
        h("p", { class: "fit-msg", text: msg }),
        h("div", { class: "fit-strip", "aria-label": "Últimos 14 dias" }, strip),
        h("div", { class: "fit-stats" }, [
          h("span", {}, [h("b", { text: String(st.best) }), " recorde"]),
          h("span", {}, [h("b", { text: String(st.total) }), st.total === 1 ? " dia treinado" : " dias treinados"])
        ])
      ])
    ]));
    renderCharts();
  }

  function renderLog(exs) {
    const plan = PLANS[F.plan], day = F.day, isToday = day === today();
    const head = h("div", { class: "fit-dayhead" }, [
      h("button", { type: "button", class: "toolbtn", "aria-label": "Dia anterior", text: "‹", onclick: () => { F.day = addDays(F.day, -1); render(); } }),
      h("div", { class: "fit-daylbl" }, [h("b", { text: isToday ? "Hoje" : fmtDay(day) }), h("span", { text: isToday ? fmtDay(day) : plan.desc })]),
      h("button", { type: "button", class: "toolbtn", "aria-label": "Próximo dia", text: "›", disabled: isToday || null, onclick: () => { F.day = addDays(F.day, 1); render(); } })
    ]);
    const groups = plan.grupos.map(([g, xs]) => h("div", { class: "fit-group" }, [
      h("h3", { text: g }),
      ...xs.map(([k]) => exRow(exs.find((e) => e.k === k), day))
    ]));
    return h("div", { class: "fit-card fit-log" }, [
      head,
      ...groups,
      h("div", { class: "fit-foot" }, [
        h("button", { type: "button", class: "btn secondary", text: "✓ Marcar tudo na meta", onclick: () => fillAll(exs, day) }),
        h("span", { id: "fit-status", class: "hint", text: "" })
      ])
    ]);
  }

  function exRow(e, day) {
    const l = idx.get(key(F.plan, day, e.k));
    const vals = Array.from({ length: e.sets }, (_, i) => (l && l.sets[i] ? l.sets[i] : ""));
    const inputs = vals.map((v, i) => {
      const inp = h("input", {
        type: "number", inputmode: e.u === "km" ? "decimal" : "numeric", min: "0", step: e.u === "km" ? "0.1" : "1",
        value: v === "" ? "" : String(v), placeholder: e.u === "seg" ? "seg" : "–",
        "aria-label": `${e.n}${e.sets > 1 ? ", série " + (i + 1) : ""}`
      });
      inp.addEventListener("input", () => collect());
      return inp;
    });
    const collect = () => { queueSave(F.plan, day, e.k, inputs.map((x) => x.value === "" ? "" : Number(x.value.replace(",", ".")))); paintRowTotal(); };
    const tot = h("span", { class: "fit-tot" });
    const paintRowTotal = () => {
      const s = inputs.reduce((a, x) => a + (Number(x.value) || 0), 0);
      const meta = e.t != null ? e.t * e.sets : null;
      tot.textContent = s ? show(s, e.u) : "";
      tot.className = "fit-tot" + (meta != null && s >= meta ? " ok" : "");
    };
    paintRowTotal();
    const extra = e.u === "seg"
      ? h("button", { type: "button", class: "toolbtn fit-timer", text: "⏱ Cronometrar", onclick: (ev) => toggleTimer(ev.currentTarget, inputs, collect) })
      : e.t != null ? h("button", { type: "button", class: "toolbtn", text: "Meta", title: "Preencher com a meta", onclick: () => { inputs.forEach((x) => { x.value = String(e.t); }); collect(); } }) : null;
    return h("div", { class: "fit-ex" }, [
      h("div", { class: "fit-exname" }, [h("span", { text: e.n }), h("small", { text: e.t != null ? `meta ${num(e.t, e.u)} ${UNIT[e.u]}${e.sets > 1 ? ` × ${e.sets}` : ""}` : (e.sets > 1 ? `até a fadiga × ${e.sets}` : "até a fadiga") })]),
      h("div", { class: "fit-sets" }, [...inputs, extra, tot])
    ]);
  }

  function toggleTimer(btn, inputs, collect) {
    if (F.timer) {
      const secs = Math.round((Date.now() - F.timer.t0) / 1000);
      clearInterval(F.timer.iv);
      const target = F.timer.inputs.find((x) => !x.value) || F.timer.inputs[F.timer.inputs.length - 1];
      target.value = String(secs); F.timer.collect();
      F.timer.btn.textContent = "⏱ Cronometrar"; F.timer.btn.classList.remove("on");
      const same = F.timer.btn === btn; F.timer = null;
      toast(`Prancha: ${fmtSec(secs)}.`);
      if (same) return;
    }
    const t0 = Date.now();
    btn.classList.add("on");
    const iv = setInterval(() => { btn.textContent = `■ Parar ${fmtSec((Date.now() - t0) / 1000)}`; }, 250);
    btn.textContent = "■ Parar 0s";
    F.timer = { t0, iv, btn, inputs, collect };
  }

  function fillAll(exs, day) {
    for (const e of exs) {
      if (e.t == null) continue;
      const l = idx.get(key(F.plan, day, e.k));
      if (l && total(l) > 0) continue;
      queueSave(F.plan, day, e.k, Array(e.sets).fill(e.t));
    }
    render(); toast("Exercícios com meta preenchidos. A prancha fica para você cronometrar.");
  }

  /* ---------- Gráficos ---------- */
  function renderCharts() {
    const box = $("fit-charts"); if (!box) return;
    const exs = exercises(F.plan), t = today(), N = 30;
    const days = Array.from({ length: N }, (_, i) => addDays(t, i - N + 1));
    const chips = h("div", { class: "fit-chips", role: "group", "aria-label": "Exercício" }, [["all", "Todos"], ...exs.map((e) => [e.k, e.n.replace(/ \(.*\)/, "")])].map(([k, n]) =>
      h("button", { type: "button", "aria-pressed": String(F.chartEx === k), text: n, onclick: () => { F.chartEx = k; renderCharts(); } })));
    const sel = F.chartEx === "all" ? exs : exs.filter((e) => e.k === F.chartEx);
    box.replaceChildren(
      h("div", { class: "fit-chead" }, [h("h3", { text: "Quanto você fez por dia" }), h("span", { class: "hint", text: "últimos 30 dias" })]),
      chips,
      h("div", { class: "fit-charts" + (sel.length === 1 ? " one" : "") }, sel.map((e) => miniChart(e, days, sel.length === 1)))
    );
  }

  function miniChart(e, days, big) {
    const vals = days.map((d) => total(idx.get(key(F.plan, d, e.k))));
    const meta = e.t != null ? e.t * e.sets : null;
    const mx = Math.max(meta || 0, ...vals, 1);
    const W = 300, H = big ? 150 : 70, gap = 2, bw = (W - gap * (days.length - 1)) / days.length;
    const bars = vals.map((v, i) => {
      const bh = v ? Math.max(3, (v / mx) * (H - 4)) : 0;
      const ok = meta != null && v >= meta;
      return `<rect x="${(i * (bw + gap)).toFixed(1)}" y="${(H - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" class="${v ? (ok ? "ok" : "part") : ""}"><title>${fmtDay(days[i])}: ${v ? show(v, e.u) : "nada"}</title></rect>`;
    }).join("");
    const line = meta != null ? `<line x1="0" x2="${W}" y1="${(H - (meta / mx) * (H - 4)).toFixed(1)}" y2="${(H - (meta / mx) * (H - 4)).toFixed(1)}" class="meta"/>` : "";
    const feitos = vals.filter((v) => v > 0);
    const sum = feitos.reduce((a, b) => a + b, 0);
    const svg = h("div", { class: "fit-svg" });
    svg.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${e.n}">${line}${bars}</svg>`;
    return h("div", { class: "fit-mini" }, [
      h("div", { class: "fit-mhead" }, [h("b", { text: e.n }), h("span", { text: feitos.length ? `${feitos.length} dias · média ${show(sum / feitos.length, e.u)}` : "sem registros" })]),
      svg,
      big ? h("div", { class: "fit-axis" }, [h("span", { text: fmtDay(days[0]) }), h("span", { text: "hoje" })]) : null
    ]);
  }

  /* ---------- Eventos ---------- */
  $("fit-tabs").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-plan]"); if (!b) return;
    F.plan = b.dataset.plan; store("f.plan", F.plan); render();
  });

  return { show() { render(); if (!F.loaded) load(); }, reload: () => load() };
}
