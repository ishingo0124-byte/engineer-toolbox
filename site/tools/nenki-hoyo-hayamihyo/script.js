(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  // 元号境界。wareki-converter と同じ値を使う
  const ERAS = [
    { name: "明治", base: 1867, start: [1873, 1, 1], end: [1912, 7, 29] },
    { name: "大正", base: 1911, start: [1912, 7, 30], end: [1926, 12, 24] },
    { name: "昭和", base: 1925, start: [1926, 12, 25], end: [1989, 1, 7] },
    { name: "平成", base: 1988, start: [1989, 1, 8], end: [2019, 4, 30] },
    { name: "令和", base: 2018, start: [2019, 5, 1], end: null }
  ];
  const ERA_ALIAS = { M: "明治", T: "大正", S: "昭和", H: "平成", R: "令和" };
  const DEFAULT_DATE = "2024-06-15";

  // [法要名, 種類, 数]。種類 d = 命日を1日目として数えた日数（命日 + 数）、y = 満何年後の同じ月日
  const ROWS = [
    ["初七日", "d", 6, "命日から7日目"],
    ["四十九日", "d", 48, "命日から49日目"],
    ["百か日", "d", 99, "命日から100日目"],
    ["一周忌", "y", 1, "満1年"],
    ["三回忌", "y", 2, "満2年"],
    ["七回忌", "y", 6, "満6年"],
    ["十三回忌", "y", 12, "満12年"],
    ["十七回忌", "y", 16, "満16年"],
    ["二十三回忌", "y", 22, "満22年"],
    ["二十七回忌", "y", 26, "満26年"],
    ["三十三回忌", "y", 32, "満32年"],
    ["三十七回忌", "y", 36, "満36年"],
    ["五十回忌", "y", 49, "満49年"]
  ];
  const WD = ["日", "月", "火", "水", "木", "金", "土"];

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function dim(y, m) { return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }
  function ymd(o) { return o.y * 10000 + o.m * 100 + o.d; }
  function dayNum(o) { return Math.floor(Date.UTC(o.y, o.m - 1, o.d) / 86400000); }
  function weekday(o) { return WD[new Date(Date.UTC(o.y, o.m - 1, o.d)).getUTCDay()]; }
  function validDate(y, m, d) {
    return Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d) && m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m);
  }
  function addDays(o, k) {
    const t = new Date(Date.UTC(o.y, o.m - 1, o.d + k));
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  // 命日 o の n 年後。2月29日で平年なら 2月28日（adjusted = true）
  function addYears(o, n) {
    const y = o.y + n;
    if (o.m === 2 && o.d === 29 && !isLeap(y)) return { y: y, m: 2, d: 28, adjusted: true };
    return { y: y, m: o.m, d: o.d, adjusted: false };
  }
  function waLabel(o) {
    const v = ymd(o);
    for (const era of ERAS) {
      const sv = era.start[0] * 10000 + era.start[1] * 100 + era.start[2];
      const ev = era.end ? era.end[0] * 10000 + era.end[1] * 100 + era.end[2] : Infinity;
      if (v >= sv && v <= ev) { const wy = o.y - era.base; return era.name + (wy === 1 ? "元" : wy) + "年" + o.m + "月" + o.d + "日"; }
    }
    return "―";
  }
  function seireki(o) { return o.y + "年" + o.m + "月" + o.d + "日"; }
  function dateText(o) { return seireki(o) + "（" + waLabel(o) + "・" + weekday(o) + "曜日）"; }

  // 西暦・和暦のどちらでも読む。失敗時は {error}
  function parseDate(raw) {
    const s = tb.z2h(String(raw == null ? "" : raw)).replace(/\s+/g, "");
    let m = /^(\d{4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})日?$/.exec(s);
    if (m) {
      const o = { y: +m[1], m: +m[2], d: +m[3] };
      if (!validDate(o.y, o.m, o.d)) return { error: "存在しない日付です" };
      if (o.y < 1873) return { error: "1873年（明治6年）より前の日付は対象外です" };
      return o;
    }
    m = /^(明治|大正|昭和|平成|令和|[MTSHR])(元|\d{1,3})年(\d{1,2})月(\d{1,2})日?$/i.exec(s);
    if (m) {
      const en = ERA_ALIAS[m[1].toUpperCase()] || m[1];
      const era = ERAS.find((e) => e.name === en);
      const wy = m[2] === "元" ? 1 : +m[2];
      if (wy < 1) return { error: "和暦の年は1以上（元年）で入力してください" };
      const o = { y: era.base + wy, m: +m[3], d: +m[4] };
      if (!validDate(o.y, o.m, o.d)) return { error: "存在しない日付です" };
      const sv = era.start[0] * 10000 + era.start[1] * 100 + era.start[2];
      const ev = era.end ? era.end[0] * 10000 + era.end[1] * 100 + era.end[2] : Infinity;
      if (ymd(o) < sv || ymd(o) > ev) return { error: en + wy + "年" + o.m + "月" + o.d + "日は存在しません。元号の始まりと終わりを確かめてください" };
      return o;
    }
    return { error: "日付は「2024-06-15」「2024年6月15日」「令和6年6月15日」のように入力してください" };
  }
  function todayObj() {
    const t = new Date();
    return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() };
  }

  // 全行の日付を作る
  function buildRows(death) {
    return ROWS.map((r) => {
      const date = r[1] === "d" ? Object.assign(addDays(death, r[2]), { adjusted: false }) : addYears(death, r[2]);
      return { name: r[0], how: r[3], date: date };
    });
  }

  // base より前=過去、同日=今日、最初の未来の行=次、それ以降=これから
  function statuses(rows, base) {
    const b = ymd(base);
    let nextFound = false;
    return rows.map((r) => {
      const v = ymd(r.date);
      if (v < b) return "past";
      if (v === b) { nextFound = true; return "today"; }
      if (!nextFound) { nextFound = true; return "next"; }
      return "future";
    });
  }
  const STATUS_TEXT = { past: "済み", today: "今日", next: "次の法要", future: "これから" };

  function tableHtml(death, base) {
    const rows = buildRows(death);
    const st = statuses(rows, base);
    let anyAdj = false;
    const body = rows.map((r, i) => {
      if (r.date.adjusted) anyAdj = true;
      return '<tr class="nh-' + st[i] + '"><td>' + esc(r.name) + "</td><td>" + esc(r.how) + "</td><td>" +
        esc(seireki(r.date)) + (r.date.adjusted ? "※" : "") + "</td><td>" + esc(waLabel(r.date)) + "</td><td>" + weekday(r.date) + "</td><td>" + STATUS_TEXT[st[i]] + "</td></tr>";
    }).join("");
    return "<table><thead><tr><th>法要</th><th>数え方</th><th>年月日（西暦）</th><th>和暦</th><th>曜日</th><th>状況</th></tr></thead><tbody>" + body + "</tbody></table>" +
      (anyAdj ? '<p class="hint">※ 命日が2月29日のため、平年の年は2月28日で表示しています。3月1日とする考え方もあり、寺や家によって違うことがあります。</p>' : "");
  }

  function run() {
    const err = $("nh-error"), box = $("nh-result"), tbl = $("nh-table");
    err.textContent = ""; box.innerHTML = "";
    const raw = String($("nh-date").value == null ? "" : $("nh-date").value).trim();
    const death = parseDate(raw === "" ? DEFAULT_DATE : raw);
    if (death.error) { err.textContent = "命日: " + death.error; tbl.innerHTML = ""; return; }
    const baseRaw = String($("nh-base").value == null ? "" : $("nh-base").value).trim();
    let base;
    if (baseRaw === "") base = todayObj();
    else { base = parseDate(baseRaw); if (base.error) { err.textContent = "基準日: " + base.error; tbl.innerHTML = ""; return; } }
    if (ymd(death) > ymd(base)) {
      err.textContent = baseRaw === "" ? "命日が今日より後になっています。日付を確かめてください" : "命日が基準日より後になっています。日付を確かめてください";
      tbl.innerHTML = ""; return;
    }

    const rows = buildRows(death);
    const st = statuses(rows, base);
    const elapsed = dayNum(base) - dayNum(death);
    let html = '<dl class="result-grid">';
    function row(k, v) { html += "<dt>" + esc(k) + "</dt><dd><span>" + esc(v) + "</span></dd>"; }
    row("命日", dateText(death));
    row("基準日", dateText(base) + (baseRaw === "" ? "（今日）" : ""));
    row("命日から", elapsed === 0 ? "命日当日です（1日目）" : "命日を1日目として" + (elapsed + 1) + "日目");
    const ti = st.findIndex((s) => s === "today" || s === "next");
    if (ti < 0) {
      row("次の法要", "五十回忌まで、すべて過ぎています");
    } else {
      const r = rows[ti];
      const until = dayNum(r.date) - dayNum(base);
      row("次の法要", r.name + "：" + dateText(r.date));
      row("次まで", until === 0 ? "今日です" : "あと" + until + "日");
    }
    const pi = st.lastIndexOf("past");
    if (pi >= 0) row("直近の済んだ法要", rows[pi].name + "：" + dateText(rows[pi].date));
    if (death.m === 2 && death.d === 29) row("2月29日の扱い", "平年の年忌は2月28日として表示（3月1日とする考え方もあります）");
    html += "</dl>";
    box.innerHTML = html;
    tbl.innerHTML = tableHtml(death, base);
  }

  document.addEventListener("DOMContentLoaded", () => {
    ["nh-date", "nh-base"].forEach((id) => $(id).addEventListener("input", run));
    run();
  });
})();
