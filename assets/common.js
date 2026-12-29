/* ばんえいAI予想：共通の部品（データ読み込み・枠番・根拠の文章化） */
"use strict";
const B = (window.B = {});
B.esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
B.pct0 = (v) => (v == null || !isFinite(v) ? "—" : Math.round(v * 100) + "%");
B.pct1 = (v) => (v == null || !isFinite(v) ? "—" : (v * 100).toFixed(1) + "%");
B.WD = "日月火水木金土";
B.SRC = { retro: "後付け", site: "当日", app: "アプリ" };
B.AXES = [["ability", "能力・実績"], ["time", "近走の時計"], ["moist", "馬場水分の適性"], ["weight", "重量・馬体"], ["rider", "騎手・乗り方"]];
B.AXIS_NAME = Object.fromEntries(B.AXES);
B.BASE5 = ["alpha", "beta", "gamma", "delta", "zeta"];
B.AI_SHORT = { alpha: "アルファ", beta: "ベータ", gamma: "ガンマ", delta: "デルタ", zeta: "ゼータ" };
B.dlabel = (d) => { const t = new Date(d + "T00:00:00+09:00"); return `${+d.slice(5, 7)}月${+d.slice(8, 10)}日（${B.WD[t.getDay()]}）`; };
B.get = async (p) => { const r = await fetch(p + "?t=" + Date.now()); if (!r.ok) throw new Error(p); return r.json(); };
B.qs = (k) => new URLSearchParams(location.search).get(k);

/* 枠番：出走頭数から JRA と同じ割り振り（9頭以上は外の枠から2頭ずつ） */
B.waku = (u, n) => { u = +u; n = +n; if (!(n > 8)) return Math.min(8, u); const single = 16 - n; return u <= single ? u : single + Math.ceil((u - single) / 2); };
B.wk = (u, n, w, lg) => `<span class="wk wk${w || B.waku(u, n)}${lg ? " lg" : ""}">${B.esc(u)}</span>`;

/* 1 レースを読みやすい形に：一致の印・確率・5体の◎の数・根拠 */
B.view = (r) => {
  const I = r.ais && r.ais.itchi, n = (r.runners || []).length || (I ? I.p.length : 0);
  const byU = {}; (r.runners || []).forEach((x) => (byU[String(x.umaban)] = x));
  const rows = (I ? I.p : []).map((x) => {
    const u = String(+x[0]), ru = byU[u] || {};
    const p1 = +x[1], p3 = Math.min(1, +x[1] + +x[2] + +x[3]);
    const ms = B.BASE5.map((k) => { const q = r.ais[k] && r.ais[k].p.find((y) => String(+y[0]) === u); return q ? q[4] || "" : ""; });
    return { u, name: ru.horse_name || "", jockey: ru.jockey || "", bw: ru.body_weight, bd: ru.body_diff, waku: ru.waku, why: ru.why || null,
      mark: x[4] || "", p1, p3, nH: ms.filter((m) => m === "◎").length, nHO: ms.filter((m) => m === "◎" || m === "○").length, ms };
  });
  const fin = {}; (r.result || []).forEach((u, k) => (fin[String(+u)] = k + 1));
  rows.forEach((x) => (x.fin = fin[x.u] || null));
  const order = { "◎": 0, "○": 1, "▲": 2, "△": 3, "": 9 };
  rows.sort((a, b) => order[a.mark] - order[b.mark] || b.p3 - a.p3);
  const H = rows.find((x) => x.mark === "◎"), O = rows.find((x) => x.mark === "○");
  // ★注目：逆転あり（一致2番手で◎2体以上）、なければ一致の◎○以外で◎を付けたAIがいる馬
  let star = null, starWhy = "";
  if (r.rec && r.rec.rev) { star = rows.find((x) => x.u === String(r.rec.rev)); starWhy = "逆転あり"; }
  if (!star) { const c = rows.filter((x) => x.mark !== "◎" && x.mark !== "○" && x.nH >= 1).sort((a, b) => b.nH - a.nH || b.p1 - a.p1)[0]; if (c) { star = c; starWhy = "一部のAIが本命"; } }
  // 評価軸の順位（レース内）
  const rankOf = {};
  B.AXES.forEach(([k]) => { const s = rows.filter((x) => x.why).map((x) => x.why.axes[k]).sort((a, b) => b - a); rankOf[k] = (v) => 1 + s.findIndex((y) => y === v); });
  return { n, rows, H, O, star, starWhy, rankOf };
};

/* なぜ来そうか：3行サマリー（データにある事実だけで作る） */
B.summary = (x, V, role) => {
  const L = [];
  L.push(`AI5体のうち<b>${x.nH}体</b>が本命（◎）${x.nHO > x.nH ? `、${x.nHO}体が◎か○` : ""}。1着の見込み<b class="num">${B.pct0(x.p1)}</b>、3着以内<b class="num">${B.pct0(x.p3)}</b>。`);
  if (x.why) {
    const b = x.why.best;
    if (b) L.push(`一番の強みは<b>「${B.AXIS_NAME[b]}」</b>で、出走${V.n}頭の中で<b>${V.rankOf[b](x.why.axes[b])}番目</b>の評価${b === "moist" ? "（今日の馬場水分での走りの見込み）" : ""}。`);
    else L.push("どの評価軸でも突き抜けた強みはなく、総合点で上位。");
    if (x.why.warn && x.why.warn.length) L.push(`気をつけたい点：${x.why.warn.map(B.esc).join("、")}。`);
    else if (x.why.worst) L.push(`弱みは「${B.AXIS_NAME[x.why.worst]}」。${x.why.lastFin ? `前走は${x.why.lastFin}着。` : ""}`);
    else L.push(x.why.lastFin ? `前走は${x.why.lastFin}着。目立った弱みはなし。` : "目立った弱みはなし。");
  } else {
    L.push(role === "star" ? "評価が割れている馬。上位の印の馬が崩れたときの相手候補。" : "この日の予想は後から計算したもので、根拠の内訳は残っていません。");
  }
  return `<div class="sum"><div class="h">AIの解説</div><ol>${L.map((s) => `<li>${s}</li>`).join("")}</ol></div>`;
};
B.tags = (x, extra) => {
  const t = [];
  if (x.nH >= 4) t.push(`<span class="tag ai">AI${x.nH}体が◎</span>`);
  if (extra) t.push(`<span class="tag ai">${B.esc(extra)}</span>`);
  (x.why ? x.why.tags : []).forEach((s) => t.push(`<span class="tag">${B.esc(s)}</span>`));
  (x.why ? x.why.warn : []).slice(0, 1).forEach((s) => t.push(`<span class="tag w">${B.esc(s.replace(/（.*）/, ""))}</span>`));
  return t.length ? `<div class="tags">${t.slice(0, 4).join("")}</div>` : "";
};
B.bars = (x) => !x.why ? "" : `<div class="bars">${B.AXES.map(([k, l]) => { const v = x.why.axes[k]; return `<div class="bar${x.why.best === k ? " best" : ""}"><span>${l}</span><span class="t"><i style="width:${Math.max(3, v)}%"></i></span><b>${v}</b></div>`; }).join("")}</div>`;

/* レースの傾向ひとこと */
B.oneword = (r, V) => {
  const R = r.rec, H = V.H; if (!R || !H) return "";
  const split = V.rows.filter((x) => x.nH >= 1).length;
  if (R.tier === "◎" && H.nH >= 4) return `AIの評価がそろった<b>堅めのレース</b>。${H.u}番${B.esc(H.name)}を5体中${H.nH}体が本命に推しています。`;
  if (R.tier === "◎") return `本命の信頼度は高め。ただし◎を付けたAIは${H.nH}体で、相手選びは慎重に。`;
  if (split >= 3) return `AIの本命が<b>${split}頭に割れた混戦</b>。無理に買わず見送りが無難です。`;
  if (R.tier === "○") return `本命はいるものの、3着以内の見込みが基準（75%）に届かないレース。`;
  return `抜けた馬がいない<b>混戦模様</b>。どの馬にも来る可能性があります。`;
};
/* 判定と理由 */
B.verdict = (r) => {
  const R = r.rec; if (!R) return "";
  return R.buy
    ? `<div class="verdict buy"><div class="v">買い推奨</div><div class="w">一致の◎の3着以内の見込みが<b>${B.pct0(R.p3)}</b>（自信度◎）。過去、この自信度の◎は1着 約47%・3着以内 約80%でした。</div></div>`
    : `<div class="verdict skip"><div class="v">見送り推奨</div><div class="w">一致の◎の3着以内の見込みは${B.pct0(R.p3)}（自信度${R.tier}）。基準の75%に届かないため、このレースは見送ります。</div></div>`;
};
B.hitBadge = (ok) => (ok == null ? "" : ok ? '<span class="badge hit">的中</span>' : '<span class="badge miss">外れ</span>');

/* 発走時刻・投票締切（締切はネット投票の発走2分前）。今日のレースは締切までの残り時間も出す */
B.at = (d, hm) => new Date(`${d}T${hm}:00+09:00`);
B.left = (ms) => { const m = Math.ceil(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + "分" : ""}` : `${m}分`; };
B.tm = (d, r, cls) => !r.post_time ? "" :
  `<span class="tm${cls ? " " + cls : ""}" data-d="${d}" data-p="${r.post_time}" data-c="${r.close_time || r.post_time}"${r.result ? ' data-done="1"' : ""}>` +
  `<span>発走 <b>${r.post_time}</b></span><span>締切 <b>${r.close_time || "—"}</b></span><em class="cd"></em></span>`;
B.tick = () => {
  const now = Date.now();
  document.querySelectorAll(".tm[data-p]").forEach((el) => {
    const c = B.at(el.dataset.d, el.dataset.c), p = B.at(el.dataset.d, el.dataset.p), cd = el.querySelector(".cd");
    let t = "", k = "";
    if (el.dataset.done) t = "";
    else if (now < c && c - now <= 6 * 3600e3) { t = "締切まで " + B.left(c - now); k = c - now <= 10 * 60e3 ? "soon" : "open"; }
    else if (now >= c && now < p.getTime() + 15 * 60e3) { t = now < p ? "締切済み・まもなく発走" : "発走済み・結果待ち"; k = "shut"; }
    if (cd) { cd.textContent = t; cd.className = "cd " + k; }
  });
};
B.startTick = () => { B.tick(); if (!B._tk) B._tk = setInterval(B.tick, 20000); };
