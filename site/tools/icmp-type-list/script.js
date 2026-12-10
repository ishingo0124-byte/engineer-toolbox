(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  const ITEMS = [
    // ICMPv4
    { v: "v4", type: 0, code: 0, en: "Echo Reply", ja: "エコー応答", rfc: "RFC 792", warn: "",
      desc: "ping（Echo Request）に対する正常な応答です。",
      cause: "応答が返ればIP到達性はありますが、上位のTCP/UDPポートが空いている保証にはなりません。" },
    { v: "v4", type: 3, code: 0, en: "Destination Unreachable: Net Unreachable", ja: "宛先ネットワーク到達不能", rfc: "RFC 792", warn: "",
      desc: "宛先ネットワークへの経路がルーターのルーティングテーブルに存在しません。",
      cause: "デフォルトゲートウェイ未設定、静的ルート漏れ、BGP/OSPFの経路喪失で出ます。" },
    { v: "v4", type: 3, code: 1, en: "Destination Unreachable: Host Unreachable", ja: "宛先ホスト到達不能", rfc: "RFC 792", warn: "",
      desc: "宛先ネットワークまでは届いたが、対象ホストからARP応答がない等で到達できません。",
      cause: "対象サーバー停止、IPアドレス誤り、同一L2内のVLAN不一致・ケーブル抜けなどで出ます。" },
    { v: "v4", type: 3, code: 2, en: "Destination Unreachable: Protocol Unreachable", ja: "プロトコル到達不能", rfc: "RFC 792", warn: "",
      desc: "宛先ホストが指定されたIPプロトコル番号（GREやESPなど）に対応していません。",
      cause: "VPN終端機器ではないホストにGRE/IPsecパケットを送った際などに出ます。" },
    { v: "v4", type: 3, code: 3, en: "Destination Unreachable: Port Unreachable", ja: "ポート到達不能", rfc: "RFC 792", warn: "",
      desc: "宛先ホストは生きているが、指定されたUDPポートで待ち受けるプロセスがありません。",
      cause: "UDP版tracerouteの終点判定に使われます。DNS/NTP等のサービス停止時にも返ります。" },
    { v: "v4", type: 3, code: 4, en: "Destination Unreachable: Fragmentation Needed and DF was Set", ja: "フラグメンテーションが必要だがDFビットが立っている", rfc: "RFC 792 / RFC 1191", warn: "PMTUD必須・遮断厳禁",
      desc: "経路上のMTUより大きいパケットにDF（分割禁止）が付いていたため転送できません。",
      cause: "PPPoE・VPN・トンネル区間のMTU不一致で発生。FWで遮断するとPath MTU Discoveryが壊れ、pingは通るのにHTTPS/SSHだけ固まります。" },
    { v: "v4", type: 3, code: 5, en: "Destination Unreachable: Source Route Failed", ja: "ソースルート失敗", rfc: "RFC 792", warn: "",
      desc: "IPオプションで指定されたソースルーティングに失敗しました。",
      cause: "セキュリティ上の理由から現代のルーターではソースルートを拒否するのが一般的です。" },
    { v: "v4", type: 3, code: 9, en: "Communication with Destination Network is Administratively Prohibited", ja: "宛先ネットワークへの通信が管理上禁止", rfc: "RFC 1122", warn: "",
      desc: "管理ポリシーにより宛先ネットワークへの通信が禁止されています。",
      cause: "ルーターのACLやファイアウォールが拒否応答（REJECT）を返す設定のときに出ます。" },
    { v: "v4", type: 3, code: 10, en: "Communication with Destination Host is Administratively Prohibited", ja: "宛先ホストへの通信が管理上禁止", rfc: "RFC 1122", warn: "",
      desc: "管理ポリシーにより宛先ホストへの通信が禁止されています。",
      cause: "ホスト単位のファイアウォールルール（iptables の --reject-with icmp-host-prohibited 等）で返ります。" },
    { v: "v4", type: 3, code: 13, en: "Communication Administratively Prohibited", ja: "管理上の理由による通信禁止", rfc: "RFC 1812", warn: "",
      desc: "ルーターやファイアウォールのフィルタリング規則により通信が明示的に拒否されました。",
      cause: "Linux の iptables / nftables やルーターACLで REJECT（admin-prohibited）設定時に出ます。DROP の場合は無応答になります。" },
    { v: "v4", type: 5, code: 0, en: "Redirect Datagram for the Network", ja: "ネットワーク向けリダイレクト", rfc: "RFC 792", warn: "",
      desc: "より適切な次ホップのルーターがあることを送信元ホストへ通知します（ネットワーク単位）。",
      cause: "同一サブネットに複数ルーターがある構成で出ます。なりすまし対策で無効化する現場も多いです。" },
    { v: "v4", type: 5, code: 1, en: "Redirect Datagram for the Host", ja: "ホスト向けリダイレクト", rfc: "RFC 792", warn: "",
      desc: "特定ホスト宛てについて、より近いゲートウェイを使うよう通知します。",
      cause: "非対称経路やサブネットマスクの設定ミス（/24 と /25 の混在など）が手がかりになります。" },
    { v: "v4", type: 8, code: 0, en: "Echo Request", ja: "エコー要求（ping）", rfc: "RFC 792", warn: "",
      desc: "相手ホストのIP到達性を確認する ping の要求パケットです。",
      cause: "応答がなくてもFWでICMPがDROPされているだけで、TCPサービスは稼働している場合があります。" },
    { v: "v4", type: 11, code: 0, en: "Time Exceeded: Time to Live exceeded in transit", ja: "転送中のTTL超過", rfc: "RFC 792", warn: "tracerouteで使用",
      desc: "パケットのTTLが途中で0になり、ルーターが破棄しました。",
      cause: "traceroute の各ホップ特定に使われます。通常の通信で出る場合はルーティングループが強く疑われます。" },
    { v: "v4", type: 11, code: 1, en: "Time Exceeded: Fragment Reassembly Time Exceeded", ja: "フラグメント再構成のタイムアウト", rfc: "RFC 792", warn: "",
      desc: "分割されたIPパケットの一部が一定時間内に揃わず、受信側で破棄されました。",
      cause: "経路上での一部フラグメント欠落、VPNのMTU問題、ステートフルFWによる断片パケット破棄で出ます。" },
    { v: "v4", type: 12, code: 0, en: "Parameter Problem: Pointer indicates the error", ja: "パラメータ異常（ポインタ位置に誤り）", rfc: "RFC 792", warn: "",
      desc: "IPヘッダーの内容に不正があり処理できませんでした（Pointerが誤り位置を示します）。",
      cause: "ネットワーク機器のバグ、壊れたパケット生成ツール、不正なIPオプションなどで稀に出ます。" },
    { v: "v4", type: 13, code: 0, en: "Timestamp Request", ja: "タイムスタンプ要求", rfc: "RFC 792", warn: "",
      desc: "相手の現在時刻（UTC 0時からのミリ秒）を問い合わせます。",
      cause: "脆弱性診断ツールから飛ぶことが多く、セキュリティ基準でブロック対象にされることがあります。" },
    { v: "v4", type: 14, code: 0, en: "Timestamp Reply", ja: "タイムスタンプ応答", rfc: "RFC 792", warn: "",
      desc: "Type 13 の Timestamp Request に対する応答です。",
      cause: "現在では時刻同期に NTP/PTP を使うため、通常の運用で必要になる場面はほぼありません。" },

    // ICMPv6
    { v: "v6", type: 1, code: 0, en: "Destination Unreachable: No route to destination", ja: "宛先への経路なし", rfc: "RFC 4443", warn: "",
      desc: "宛先IPv6プレフィックスへの経路がルーティングテーブルに見つかりません。",
      cause: "IPv6のデフォルトルート未配布（RA未受信）やルーティング設定漏れで発生します。" },
    { v: "v6", type: 1, code: 1, en: "Destination Unreachable: Communication administratively prohibited", ja: "管理上の理由による通信禁止", rfc: "RFC 4443", warn: "",
      desc: "ファイアウォールやACLによりIPv6通信が明示的に拒否されました。",
      cause: "ip6tables / nftables やルーターのIPv6フィルタで REJECT 設定された通信で返ります。" },
    { v: "v6", type: 1, code: 2, en: "Destination Unreachable: Beyond scope of source address", ja: "送信元アドレスのスコープ外", rfc: "RFC 4443", warn: "",
      desc: "リンクローカルアドレス（fe80::/10）等の送信元で、別リンクのグローバル宛先へ送ろうとしました。",
      cause: "IPv6の送信元アドレス選択ミスや、グローバルアドレス未付与のインターフェースからの送信で出ます。" },
    { v: "v6", type: 1, code: 3, en: "Destination Unreachable: Address unreachable", ja: "宛先アドレス到達不能", rfc: "RFC 4443", warn: "",
      desc: "近隣探索（NDP）で宛先のリンク層アドレスを解決できない等、ホストに到達できません。",
      cause: "対象ホストの停止、IPv6無効化、L2スイッチのフィルタリングなどで発生します（v4のHost Unreachable相当）。" },
    { v: "v6", type: 1, code: 4, en: "Destination Unreachable: Port unreachable", ja: "ポート到達不能", rfc: "RFC 4443", warn: "",
      desc: "宛先ホストの指定UDPポートで待ち受けているサービスがありません。",
      cause: "IPv6版 traceroute6 の到達点や、UDPサービス停止時に返ります。" },
    { v: "v6", type: 2, code: 0, en: "Packet Too Big", ja: "パケットサイズ超過（MTU超過）", rfc: "RFC 4443", warn: "PMTUD必須・遮断厳禁",
      desc: "次ホップのリンクMTUを超えるIPv6パケットを転送できないため、許容MTUを通知します。",
      cause: "IPv6は途中ルーターでのフラグメンテーションを行わないため、v4以上に重要。FWで遮断すると通信が止まります。" },
    { v: "v6", type: 3, code: 0, en: "Time Exceeded: Hop limit exceeded in transit", ja: "転送中のホップリミット超過", rfc: "RFC 4443", warn: "traceroute6で使用",
      desc: "IPv6パケットの Hop Limit（v4のTTL相当）が0になり破棄されました。",
      cause: "traceroute6 の経路調査や、IPv6ルーティングループ発生時に出ます。" },
    { v: "v6", type: 3, code: 1, en: "Time Exceeded: Fragment reassembly time exceeded", ja: "フラグメント再構成のタイムアウト", rfc: "RFC 4443", warn: "",
      desc: "送信元で分割されたIPv6フラグメントが受信側で揃わず破棄されました。",
      cause: "断片化パケットを落とすファイアウォールや経路上のパケットロスで発生します。" },
    { v: "v6", type: 4, code: 0, en: "Parameter Problem: Erroneous header field encountered", ja: "ヘッダーフィールド異常", rfc: "RFC 4443", warn: "",
      desc: "IPv6ヘッダーまたは拡張ヘッダーに不正なフィールドが検出されました。",
      cause: "不正パケットやミドルボックスによるヘッダー破損時に返ります。" },
    { v: "v6", type: 128, code: 0, en: "Echo Request", ja: "エコー要求（ping6）", rfc: "RFC 4443", warn: "",
      desc: "IPv6での ping 要求です（ICMPv4の Type 8 に相当）。",
      cause: "v4 の Type 8 と番号がまったく異なるため、FWルール作成時の書き間違いに注意が必要です。" },
    { v: "v6", type: 129, code: 0, en: "Echo Reply", ja: "エコー応答（ping6）", rfc: "RFC 4443", warn: "",
      desc: "IPv6での ping 応答です（ICMPv4の Type 0 に相当）。",
      cause: "疎通確認の基本。リンクローカル宛て（fe80::）の ping にはインターフェース指定が必要です。" },
    { v: "v6", type: 133, code: 0, en: "Router Solicitation (RS)", ja: "ルーター要請（NDP）", rfc: "RFC 4861", warn: "NDP必須・遮断厳禁",
      desc: "ホスト起動時などに、同一リンク上のルーターへ RA の送信を要求します。",
      cause: "SLAAC によるIPv6アドレス自動設定の起点。FWで止めるとアドレス取得が遅れたり失敗します。" },
    { v: "v6", type: 134, code: 0, en: "Router Advertisement (RA)", ja: "ルーター広告（NDP）", rfc: "RFC 4861", warn: "NDP必須・遮断厳禁",
      desc: "ルーターがプレフィックス情報・デフォルトゲートウェイ・MTUなどをリンク内へ広告します。",
      cause: "IPv6のデフォルトルート取得に必須。遮断すると同一サブネット外へ一切通信できなくなります。" },
    { v: "v6", type: 135, code: 0, en: "Neighbor Solicitation (NS)", ja: "近隣要請（NDP / ARP相当）", rfc: "RFC 4861", warn: "NDP必須・遮断厳禁",
      desc: "IPv6アドレスからMACアドレスを解決したり、重複アドレス検出（DAD）を行います。",
      cause: "IPv4のARPに相当する中核機能。ICMPv6を全遮断すると通信不能になる最大の理由です。" },
    { v: "v6", type: 136, code: 0, en: "Neighbor Advertisement (NA)", ja: "近隣広告（NDP / ARP応答相当）", rfc: "RFC 4861", warn: "NDP必須・遮断厳禁",
      desc: "Neighbor Solicitation に対する応答として自身のMACアドレスを通知します。",
      cause: "これが届かないと送信側は相手のMACアドレスを解決できず、Type 1 Code 3（Address Unreachable）になります。" },
    { v: "v6", type: 137, code: 0, en: "Redirect Message", ja: "リダイレクト（NDP）", rfc: "RFC 4861", warn: "",
      desc: "同一リンク上のより適切な次ホップをルーターがホストへ通知します。",
      cause: "ICMPv4 Type 5 に相当。セキュリティ上、ホスト側で無視する設定にする場合もあります。" }
  ];

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function matchItem(item, rawQuery, verFilter) {
    if (verFilter !== "all" && item.v !== verFilter) return false;
    const z2h = (window.tb && window.tb.z2h) ? window.tb.z2h : (x) => x.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    let q = z2h(String(rawQuery || "")).trim().toLowerCase();
    if (!q) return true;

    // v4 / v6 プレフィックスを抽出
    let qVer = null;
    if (/\b(?:icmpv6|ipv6|v6)\b/.test(q)) {
      qVer = "v6";
      q = q.replace(/\b(?:icmpv6|ipv6|v6)\b/g, " ").trim();
    } else if (/\b(?:icmpv4|ipv4|v4)\b/.test(q)) {
      qVer = "v4";
      q = q.replace(/\b(?:icmpv4|ipv4|v4)\b/g, " ").trim();
    }
    if (qVer && item.v !== qVer) return false;
    if (!q) return true;

    // "type 3 code 4" / "3 4" / "3/4" / "3:4" / "3-4" のような2数値検索
    const pair = q.match(/^(?:type\s*)?(\d+)\s*(?:code\s*|[/:\s,-]+)\s*(\d+)$/);
    if (pair) {
      return item.type === parseInt(pair[1], 10) && item.code === parseInt(pair[2], 10);
    }
    // 単一の数値または "type 11"
    const single = q.match(/^(?:type\s*)?(\d+)$/);
    if (single) {
      return item.type === parseInt(single[1], 10);
    }
    // テキスト全文検索（空白区切りAND）
    const hay = [
      item.v === "v4" ? "icmpv4 v4" : "icmpv6 v6",
      "type " + item.type,
      "code " + item.code,
      item.type + "/" + item.code,
      item.en, item.ja, item.rfc, item.warn, item.desc, item.cause
    ].join(" ").toLowerCase();
    return q.split(/\s+/).every((tok) => hay.indexOf(tok) !== -1);
  }

  function run() {
    const q = $("icmp-search").value;
    const ver = $("icmp-ver").value;
    const hit = ITEMS.filter((it) => matchItem(it, q, ver));
    $("icmp-count").textContent = hit.length + "件を表示中（全" + ITEMS.length + "件収録：ICMPv4 " +
      ITEMS.filter((x) => x.v === "v4").length + "件 / ICMPv6 " + ITEMS.filter((x) => x.v === "v6").length + "件）";
    if (!hit.length) {
      $("icmp-results").innerHTML = '<p class="icmp-empty">一致するタイプ・コードがありません。数字（例: 3 4、128）や英語名（例: Unreachable、MTU）で試してください。</p>';
      return;
    }
    $("icmp-results").innerHTML = hit.map((it) => {
      const verLabel = it.v === "v4" ? "ICMPv4" : "ICMPv6";
      const warnTag = it.warn ? '<span class="icmp-warn">' + esc(it.warn) + "</span>" : "";
      return '<div class="icmp-item">' +
        '<div class="icmp-head">' +
        '<span class="icmp-ver">' + verLabel + "</span>" +
        '<span class="icmp-code">Type ' + it.type + " / Code " + it.code + "</span>" +
        '<span class="icmp-name">' + esc(it.ja) + "（" + esc(it.en) + "）</span>" +
        '<span class="icmp-rfc">' + esc(it.rfc) + "</span>" +
        warnTag +
        "</div>" +
        '<p class="icmp-desc">' + esc(it.desc) + "</p>" +
        '<p class="icmp-cause"><strong>現場の原因・注意点：</strong>' + esc(it.cause) + "</p>" +
        "</div>";
    }).join("");
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("icmp-search").addEventListener("input", run);
    $("icmp-ver").addEventListener("change", run);
    document.querySelectorAll(".actions button[data-q]").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("icmp-search").value = btn.getAttribute("data-q");
        $("icmp-ver").value = "all";
        run();
      });
    });
    run();
  });
})();
