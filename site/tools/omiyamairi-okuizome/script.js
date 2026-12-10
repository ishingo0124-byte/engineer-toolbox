(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MIN_YEAR = 1873;
  const MAX_YEAR = 2200;
  const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
  const DAY_MS = 86400000;

  const ERAS = [
    { name: "明治", key: "M", base: 1867, start: [1873, 1, 1], end: [1912, 7, 29] },
    { name: "大正", key: "T", base: 1911, start: [1912, 7, 30], end: [1926, 12, 24] },
    { name: "昭和", key: "S", base: 1925, start: [1926, 12, 25], end: [1989, 1, 7] },
    { name: "平成", key: "H", base: 1988, start: [1989, 1, 8], end: [2019, 4, 30] },
    { name: "令和", key: "R", base: 2018, start: [2019, 5, 1], end: null }
  ];

  function ymd(y, m, d) { return y * 10000 + m * 100 + d; }
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function dim(y, m) { return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }
  function validDate(y, m, d) {
    return Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d) && m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m);
  }
  function eraLabel(era, wy) { return era.name + (wy === 1 ? "元年" : wy + "年"); }
  function warekiAt(y, m, d) {
    const v = ymd(y, m, d);
    for (let i = 0; i < ERAS.length; i++) {
      const e = ERAS[i];
      const sv = ymd(e.start[0], e.start[1], e.start[2]);
      const ev = e.end ? ymd(e.end[0], e.end[1], e.end[2]) : Infinity;
      if (v >= sv && v <= ev) return eraLabel(e, y - e.base);
    }
    return "";
  }
  function addDays(y, m, d, n) {
    const dt = new Date(Date.UTC(y, m - 1, d) + n * DAY_MS);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), w: dt.getUTCDay() };
  }
  function addMonths(y, m, d, n) {
    const total = (y * 12 + (m - 1)) + n;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    const maxD = dim(ny, nm);
    const clamped = d > maxD;
    const nd = clamped ? maxD : d;
    const dt = new Date(Date.UTC(ny, nm - 1, nd));
    return { y: ny, m: nm, d: nd, w: dt.getUTCDay(), clamped: clamped };
  }
  function fmtCell(obj) {
    const wa = warekiAt(obj.y, obj.m, obj.d);
    const wd = WEEK[obj.w];
    const badge = (obj.w === 0 || obj.w === 6) ? '<span class="omo-we">週末</span>' : "";
    return "<strong>" + obj.y + "年" + obj.m + "月" + obj.d + "日（" + wd + "）</strong>" + badge +
      (wa ? '<span class="omo-sub">' + wa + obj.m + "月" + obj.d + "日</span>" : "");
  }

  function parseBirth(raw) {
    const z2h = (window.tb && window.tb.z2h) ? window.tb.z2h : (x) => x.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    const s = z2h(String(raw == null ? "" : raw)).replace(/[\s　]/g, "");
    if (s === "") return { error: "生年月日（または出産予定日）を入力してください。" };
    let year, month = null, day = null, m;
    if ((m = s.match(/^(\d{4})(?:[-\/.年](\d{1,2})[-\/.月](\d{1,2})日?)?年?$/))) {
      year = parseInt(m[1], 10);
      if (m[2]) { month = parseInt(m[2], 10); day = parseInt(m[3], 10); }
    } else if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) {
      year = parseInt(m[1], 10); month = parseInt(m[2], 10); day = parseInt(m[3], 10);
    } else if ((m = s.match(/^(明治|大正|昭和|平成|令和|[MTSHRmtshr])(元|\d{1,2})(?:年|[.\-\/])?(?:(\d{1,2})(?:月|[.\-\/])(\d{1,2})日?)?$/))) {
      const nm = m[1];
      const era = ERAS.find((e) => e.name === nm || e.key === nm.toUpperCase());
      const wy = m[2] === "元" ? 1 : parseInt(m[2], 10);
      if (wy < 1) return { error: "和暦の年は1以上（元年）で入力してください。" };
      year = era.base + wy;
      if (m[3]) {
        month = parseInt(m[3], 10); day = parseInt(m[4], 10);
        if (!validDate(year, month, day)) return { error: "存在しない日付です。" };
        if (warekiAt(year, month, day).indexOf(era.name) !== 0) {
          return { error: era.name + wy + "年" + month + "月" + day + "日は存在しません。元号の境目を確認してください。" };
        }
      }
    } else {
      return { error: "「2026-04-10」「2026/4/10」「令和8年4月10日」のような形で入力してください。" };
    }
    if (month === null) return { error: "月と日まで入力してください（年だけでは生後日数を計算できません）。" };
    if (year < MIN_YEAR || year > MAX_YEAR) return { error: "生まれ年は" + MIN_YEAR + "〜" + MAX_YEAR + "年の範囲で入力してください。" };
    if (!validDate(year, month, day)) return { error: "存在しない日付です。" };
    return { year: year, month: month, day: day };
  }

  function buildRows(y, m, d, sex) {
    const rows = [
      { name: "お七夜（命名式）", guide: "生後7日目", days1: 6, days0: 7, note: "出産した日を1日目と数える習慣が多く、退院のタイミングに合わせて行う家庭もあります。" }
    ];
    if (sex === "boy" || sex === "both") {
      rows.push({ name: "お宮参り（男の子）", guide: "生後31日目", days1: 30, days0: 31, note: "地域によっては32日目や生後1か月頃。真夏・真冬は生後2〜3か月頃にずらすこともあります。" });
    }
    if (sex === "girl" || sex === "both") {
      rows.push({ name: "お宮参り（女の子）", guide: "生後32日目", days1: 31, days0: 32, note: "地域によっては33日目や生後1か月頃。1か月健診で外出許可が出てから日程を決めるのが安心です。" });
    }
    rows.push(
      { name: "お食い初め（百日祝い）", guide: "生後100日目", days1: 99, days0: 100, note: "地域により110日目・120日目に行う風習もあります。家族がそろう前後の土日を選ぶことが多いです。" }
    );
    const half = addMonths(y, m, d, 6);
    const first = addMonths(y, m, d, 12);
    return { dayRows: rows, half: half, first: first };
  }

  function run() {
    const err = $("omo-error"), box = $("omo-result"), note = $("omo-note");
    err.textContent = ""; box.innerHTML = ""; note.textContent = "";
    const p = parseBirth($("omo-birth").value);
    if (p.error) { err.textContent = p.error; return; }
    const sex = $("omo-sex").value;
    const birth = addDays(p.year, p.month, p.day, 0);
    const data = buildRows(p.year, p.month, p.day, sex);
    let h = '<div class="hint">基準日：' + p.year + "年" + p.month + "月" + p.day + "日（" + warekiAt(p.year, p.month, p.day) + "・" + WEEK[birth.w] + "曜日）</div>";
    h += '<div style="overflow-x:auto"><table class="omo-tbl"><thead><tr>' +
      '<th>行事（目安）</th><th>生まれた日を1日目<span class="omo-sub">（伝統的な数え方）</span></th>' +
      '<th>生まれた日を0日目<span class="omo-sub">（満日数での加算）</span></th></tr></thead><tbody>';
    data.dayRows.forEach((r) => {
      const d1 = addDays(p.year, p.month, p.day, r.days1);
      const d0 = addDays(p.year, p.month, p.day, r.days0);
      h += "<tr><td><strong>" + r.name + '</strong><span class="omo-sub">' + r.guide + "</span></td>" +
        "<td>" + fmtCell(d1) + '<span class="omo-sub">出生日＋' + r.days1 + "日</span></td>" +
        "<td>" + fmtCell(d0) + '<span class="omo-sub">出生日＋' + r.days0 + "日</span></td></tr>";
    });
    const halfSub = data.half.clamped ? "応答日がないため月末日を表示" : "6か月後の同日";
    const firstSub = data.first.clamped ? "平年のため2月28日を表示（3月1日に祝う家庭もあり）" : "満1年の同日";
    h += '<tr><td><strong>ハーフバースデー</strong><span class="omo-sub">生後6か月</span></td>' +
      '<td colspan="2">' + fmtCell(data.half) + '<span class="omo-sub">' + halfSub + "</span></td></tr>";
    h += '<tr><td><strong>1歳の誕生日</strong><span class="omo-sub">初誕生日</span></td>' +
      '<td colspan="2">' + fmtCell(data.first) + '<span class="omo-sub">' + firstSub + "</span></td></tr>";
    h += "</tbody></table></div>";
    box.innerHTML = h;
    const extra = [];
    if (data.half.clamped) extra.push("6か月後の月に同じ日がないため、ハーフバースデーは月末日（" + data.half.m + "月" + data.half.d + "日）を表示しています。");
    if (data.first.clamped) extra.push("2月29日生まれの平年の1歳は2月28日を表示しています（民法上の年齢加算は誕生日前日の24時、お祝いは2月28日か3月1日に行う家庭が多いです）。");
    note.textContent = extra.join(" ");
  }

  document.addEventListener("DOMContentLoaded", () => {
    ["omo-birth", "omo-sex"].forEach((id) => {
      $(id).addEventListener("input", run);
      $(id).addEventListener("change", run);
    });
    run();
  });
})();
