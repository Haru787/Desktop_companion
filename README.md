# KGCS 練習用シミュレーター

**完全ローカル動作・非公開用途専用**

DSJ KGCS の UI と操作感を再現した練習用シミュレーターです。  
実際のドローン通信機能は一切含まれません。

## 起動方法

```bash
# 方法1: ブラウザで直接開く
open index.html

# 方法2: ローカルサーバー（推奨）
python3 -m http.server 8080
# → http://localhost:8080 を開く
```

## 画面一覧

| 画面 | 操作方法 |
|------|----------|
| **Drones List** | 上部左の **ドローンアイコン** → 機体一覧・ステータス確認 |
| **2D Map** | Drones List タブ横の「2D Map」 |
| **Tools** | Drones List 画面で、テーブルと Monitoring の間の縦ツールバー |
| **Flow Menu** | 上部の **歯車アイコン** → Survey → Animation → ... → Authorize |
| **Show Mode** | 上部の **花火アイコン** → ショー中画面 |

## 練習フロー（マニュアル準拠）

1. 上部 **歯車** → **Survey** → Start で RTK 測量シミュレーション
2. **Animation** → ファイル読み込み → Show Parameters 調整
3. **Paths Mapping** → Grid 設定 → Index Drones to GRID → Confirm
4. **Geofence** → パラメータ設定 → Generate Polygon → Confirm
5. **Upload** → Upload Start
6. **Show Data** → ショー時間設定 → Upload Start
7. **Authorize** → Authorize 100 drones to fly
8. 上部 **花火** → **Show Mode** で監視・緊急コマンド練習

## 操作のヒント

- テーブルの **Status** 列クリック → Pre-Arm Error の表示切替
- チェックボックス → 機体選択（ヘッダーの Selected 数が変わる）
- テーブル右端の **←** → Tools メニュー展開
- Tools 縦バーの各アイコン → Arming / LED Control / Parameters へ直接遷移
- 2D Map 右クリック → Show Center Here
- Tools → Arming → Arm/Disarm トグル

## 注意

- インターネット不要（地図は CSS グラデーションで代替）
- 外部サービスへの通信なし
- `.pdf_refs/` は参照用 PDF 画像（gitignore 済み）
