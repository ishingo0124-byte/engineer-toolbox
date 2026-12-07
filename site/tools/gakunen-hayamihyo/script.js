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
  const FY_MIN = 1950, FY_MAX = 2200;

  // j = 小学1年生を0とした学年の位置。小1の生まれ年区分（cohort）は 年度 - 7 - j
  const GRADES = [
    [-6, "0歳児クラス"], [-5, "1歳児クラス"], [-4, "2歳児クラス"],
    [-3, "年少（3歳児クラス）"], [-2, "年中（4歳児クラス）"], [-1, "年長（5歳児クラス）"],
    [0, "小学1年生"], [1, "小学2年生"], [2, "小学3年生"], [3, "小学4年生"], [4, "小学5年生"], [5, "小学6年生"],
    [6, "中学1年生"], [7, "中学2年生"], [8, "中学3年生"],
    [9, "高校1年生"], [10, "高校2年生"], [11, "高校3年生"],
    [12, "大学1年生"], [13, "大学2年生"], [14, "大学3年生"], [15, "大学4年生"]
  ];

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function dim(y, m) { return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }
  function validDate(y, m, d) {
    return Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d) && m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m);
  }
  function ymd(y, m, d) { return y * 10000 + m * 100 + d; }
  function waLabel(y, m, d) {
    const v = ymd(y, m, d);
    for (const era of ERAS) {
      const sv = ymd(era.start[0], era.start[1], era.start[2]);
      const ev = era.end ? ymd(era.end[0], era.end[1], era.end[2]) : Infinity;
      if (v >= sv && v <= ev) { const wy = y - era.base; return era.name + (wy === 1 ? "元" : wy) + "年" + m + "月" + d + "日"; }
    }
    return "―";
  }
  function fyLabel(fy) {
    if (fy === 2019) return "令和元年度・平成31年度";
    return waLabel(fy, 4, 1).replace(/4月1日$/, "") + "度";
  }
  function seireki(y, m, d) { return y + "年" + m + "月" + d + "日"; }

  // 生年月日。西暦・和暦のどちらでも読む。失敗時は {error}
  function parseBirth(raw) {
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
      const sv = ymd(era.start[0], era.start[1], era.start[2]);
      const ev = era.end ? ymd(era.end[0], era.end[1], era.end[2]) : Infinity;
      if (ymd(o.y, o.m, o.d) < sv || ymd(o.y, o.m, o.d) > ev) return { error: en + wy + "年" + o.m + "月" + o.d + "日は存在しません。元号の始まりと終わりを確かめてください" };
      return o;
    }
    return { error: "生年月日は「2015-02-10」「2015年2月10日」「平成27年2月10日」のように入力してください" };
  }

  // 年度。西暦4桁（「2026」「2026年度」）。空欄は今の年度（4月始まり）
  function parseFy(raw) {
    const s = tb.z2h(String(raw == null ? "" : raw)).replace(/\s+/g, "");
    if (s === "") {
      const t = new Date();
      return { fy: t.getMonth() + 1 >= 4 ? t.getFullYear() : t.getFullYear() - 1 };
    }
    const m = /^(\d{4})年?度?$/.exec(s);
    if (!m) return { error: "年度は「2026」のように西暦4桁で入力してください" };
    const fy = +m[1];
    if (fy < FY_MIN || fy > FY_MAX) return { error: "年度は" + FY_MIN + "〜" + FY_MAX + "の範囲で入力してください" };
    return { fy: fy };
  }

  // 4月2日以降生まれはその年、4月1日以前生まれは前年が区分の基準年（小学校入学の7年前）
  function cohortYear(y, m, d) { return m * 100 + d >= 402 ? y : y - 1; }

  function gradeOf(birth, fy) {
    const j = fy - 7 - cohortYear(birth.y, birth.m, birth.d);
    const g = GRADES.find((x) => x[0] === j);
    return g ? { j: j, name: g[1] } : { j: j, name: null };
  }

  function tableHtml(fy, hitJ) {
    const body = GRADES.map((g) => {
      const j = g[0];
      const c = fy - 7 - j;
      const from = seireki(c, 4, 2), to = seireki(c + 1, 4, 1);
      const wf = waLabel(c, 4, 2), wt = waLabel(c + 1, 4, 1);
      return '<tr' + (hitJ === j ? ' class="gk-hit"' : "") + "><td>" + esc(g[1]) + "</td><td>" + esc(from + "〜" + to) + "</td><td>" +
        esc(wf + "〜" + wt) + "</td><td>" + (7 + j) + "歳</td></tr>";
    }).join("");
    return "<table><thead><tr><th>学年</th><th>生まれ（西暦）</th><th>生まれ（和暦）</th><th>年度末(3/31)の満年齢</th></tr></thead><tbody>" + body + "</tbody></table>";
  }

  function run() {
    const err = $("gk-error"), box = $("gk-result"), tbl = $("gk-table");
    err.textContent = ""; box.innerHTML = "";
    const f = parseFy($("gk-fy").value);
    if (f.error) { err.textContent = "年度: " + f.error; tbl.innerHTML = ""; return; }
    const fy = f.fy;
    const raw = String($("gk-birth").value == null ? "" : $("gk-birth").value).trim();
    let hitJ = null;
    if (raw !== "") {
      const b = parseBirth(raw);
      if (b.error) { err.textContent = "生年月日: " + b.error; tbl.innerHTML = tableHtml(fy, null); return; }
      const g = gradeOf(b, fy);
      const bt = seireki(b.y, b.m, b.d) + "（" + waLabel(b.y, b.m, b.d) + "）生まれ";
      const early = b.m * 100 + b.d <= 401;
      if (g.name) {
        hitJ = g.j;
        box.innerHTML = "<p style=\"margin:0\"><strong>" + esc(fyLabel(fy)) + "（" + fy + "年度）は" + esc(g.name) + "です。</strong></p>" +
          "<p class=\"hint\" style=\"margin:6px 0 0\">" + esc(bt) + (early ? "は早生まれ（1月1日〜4月1日生まれ）で、同じ年の4月2日以降生まれより1学年上です。" : "は早生まれではありません（4月2日〜12月31日生まれ）。") + "</p>";
      } else {
        box.innerHTML = "<p style=\"margin:0\"><strong>" + esc(fyLabel(fy)) + "（" + fy + "年度）は、この表の範囲外です。</strong></p>" +
          "<p class=\"hint\" style=\"margin:6px 0 0\">" + esc(bt) + (g.j < GRADES[0][0] ? "は、0歳児クラスより下（まだ入園前）です。" : "は、大学4年生より上（卒業後）です。") + "</p>";
      }
    }
    tbl.innerHTML = tableHtml(fy, hitJ);
  }

  document.addEventListener("DOMContentLoaded", () => {
    ["gk-fy", "gk-birth"].forEach((id) => $(id).addEventListener("input", run));
    run();
  });
})();
