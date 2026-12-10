tcpdump のログに `ICMP type 3 code 4` や `ICMPv6 type 2` と出ているけれど、とっさに意味が出てこない。
ファイアウォールで ICMP をどこまで許可してよいのか、毎回 RFC を引き直している。
ICMPv4 と ICMPv6 で番号がごちゃ混ぜになりやすい。
このツールは、ICMPv4 と ICMPv6 の主要なタイプ・コード番号（計34件）を番号やキーワードで即時検索し、意味と現場でよくある発生原因を確認できる一覧表です。

## 使い方

1. 検索欄にタイプ番号とコード番号を入れます。`3 4`、`type 3 code 13`、`3/4`、`v6 2` のどれでも反応します。全角の数字やスペースも自動で半角にそろえます。
2. キーワードでも探せます。たとえば `MTU`、`traceroute`、`NDP`、`Unreachable` などを入れると、英語名・日本語訳・原因の説明からまとめて絞り込みます。
3. バージョンのプルダウンで「ICMPv4 のみ」「ICMPv6 のみ」に絞ると、番号の取り違えを防げます。

ここまでが検索の基本です。

4. よく調べる項目は検索欄の下にショートカットボタンを置きました。「v4 Type 3 Code 4（MTU）」や「v6 NDP（133〜136）」などを押すと一発で該当項目だけを開けます。

## 仕組み・計算式

ICMP（Internet Control Message Protocol）は、IP ネットワークの到達確認やエラー通知を担うプロトコルです。ヘッダーの先頭 1 バイトが「Type（大分類）」、次の 1 バイトが「Code（詳細な理由）」を表します。

この一覧の根拠は、ICMPv4 が RFC 792（基本仕様）、RFC 1122・RFC 1812（ルーター・ホストのエラーコード拡張）、RFC 1191（Path MTU Discovery）、ICMPv6 が RFC 4443（基本仕様）と RFC 4861（Neighbor Discovery Protocol: NDP）、および IANA の公式レジストリ「ICMP Parameters」「ICMPv6 Parameters」です。

ICMPv6 では、Type の値そのものにルールがあります。RFC 4443 第2.1節により、0〜127 はエラーメッセージ（Destination Unreachable や Packet Too Big など）、128〜255 は情報メッセージ（Echo Request/Reply や NDP の近隣探索など）と明確に分かれています。

一覧の検索ロジックはブラウザ内の JavaScript だけで動きます。入力文字を半角・小文字へ正規化したうえで、`v4`/`v6` の指定を抽出し、「数値2つ（Type＋Code）」「数値1つ（Type一致）」「空白区切りのANDキーワード検索」の順に判定しています。

## 計算例

このツールの検索ロジックを Node.js 上で実際に実行して確認した例です。

**例1：`3 4` と入れた場合（代表例）。**
全34件のうち 1 件だけヒットします。ICMPv4 の `Type 3 / Code 4`（Fragmentation Needed and DF was Set、RFC 792 / RFC 1191）が表示され、「PMTUD必須・遮断厳禁」の赤ラベルと、VPN・PPPoE 区間の MTU 不一致で起きる解説が出ます。全角で `３　４` と入れてバージョンを ICMPv4 に絞った場合も同じく 1 件でした。

**例2：`type 3 code 13` と入れた場合。**
ICMPv4 の `Type 3 / Code 13`（Communication Administratively Prohibited、RFC 1812）の 1 件が返ります。Linux の iptables やルーターの ACL で REJECT 設定に当たったときの定番メッセージです。

**例3：`v6 2` と `135` を入れた場合（IPv6 の確認）。**
`v6 2` は ICMPv6 の `Type 2 / Code 0`（Packet Too Big、RFC 4443）の 1 件、`135` は ICMPv6 の `Type 135 / Code 0`（Neighbor Solicitation、RFC 4861）の 1 件が出ました。キーワードで `NDP` と打つと、133〜137 に加えて Address Unreachable（Type 1 Code 3）を含む 6 件がまとまって表示されます。

**例4：`999` と入れた場合（境界値）。**
Type は 0〜255 の 1 バイト値なので該当なしとなり、「0件を表示中」と検索のヒントだけが出ます。エラーで画面が止まることはありません。

## よくある間違い

**「セキュリティのため ICMP は全部ブロック」にしてしまう。**
ファイアウォール設計で、思考停止して ICMP を全面遮断していませんか？ ICMPv4 の `Type 3 / Code 4` や ICMPv6 の `Type 2` を落とすと、Path MTU Discovery（PMTUD）が機能しなくなります。結果として、小さいパケットの ping や TCP 3ウェイハンドシェイクは通るのに、大きなデータを流す HTTPS や SSH の瞬間に無言で固まる「PMTUD ブラックホール」が起きます。

**IPv6 で ICMPv6 を全部止めて通信不能にする。**
正直なところ、IPv6 の障害調査でいちばん冷や汗をかくのがこれです。IPv6 には ARP がなく、MAC アドレス解決もデフォルトゲートウェイの取得も ICMPv6 の NDP（Type 133〜136）が担っています。ICMPv6 を全遮断すると、同じサブネット内の機器とすら通信できなくなります。

**ICMPv4 と ICMPv6 の番号を混同する。**
ping の Echo Request は、ICMPv4 が `Type 8` なのに ICMPv6 は `Type 128` です。Destination Unreachable も v4 は `Type 3`、v6 は `Type 1` と別物です。ip6tables やクラウドのセキュリティグループに v4 の番号をそのまま書くと、意図しない通信を許可したり必要な通信を止めたりします。

## よくある質問

### Q. ファイアウォールで最低限許可すべき ICMP はどれですか？
A. ICMPv4 では、少なくとも `Type 3 / Code 4`（Fragmentation Needed）は Path MTU Discovery のため通すのが基本です。運用監視を行うなら `Type 0`・`Type 8`（ping）と `Type 11`（traceroute 用の Time Exceeded）も範囲を絞って許可します。ICMPv6 では `Type 2`（Packet Too Big）と、同一リンク内の NDP（`Type 133〜136`）が必須です（詳細は RFC 4890）。

### Q. ping がタイムアウトしたのに、Web ページは開けます。故障ですか？
A. 故障とは限りません。多くのクラウド環境やファイアウォールは、ICMPv4 の `Type 8`（Echo Request）を DROP（無応答）にしているためです。疎通確認をしたい場合は、TCP ポートへの接続確認（`nc -zv` や `curl` など）と組み合わせて切り分けてください。

### Q. すべての IANA 登録タイプが載っていますか？
A. 障害調査やファイアウォール設計で現場によく出る 34 件（ICMPv4 18件・ICMPv6 16件）に絞っています。廃止済み（Deprecated）や実験用のコードは省いています。

### Q. 入力した検索語はどこかに送られますか？
A. 送られません。一覧データも検索処理もすべてブラウザ内で完結しています。
