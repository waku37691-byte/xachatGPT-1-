# XA COMMUNITY — Next.js + Supabase

XAの赤×黒デザインを使った、メンバー向けコミュニティサイトの開発版です。

## 今回入っている機能
- レスポンシブなXA紹介ページ / メンバー一覧 / XA PLAY / 参加案内
- Supabase Authによるメール・パスワードログイン
- 招待コードによる新規登録（DB側でコードをハッシュ化して検証）
- Supabase Postgresのグループチャット（general / builds / pvp）
- Realtimeによる新着メッセージ更新
- 画像・動画・音声ファイルのアップロード（50MB上限）
- XAロゴ（提供された画像が含まれる場合）

## まだ実装していない機能
- 個人DMと既読状態
- 音声・ビデオ通話 / 画面共有
- 管理者向けWeb画面（招待コードの発行・メンバー管理）
- チャットの編集・通報・モデレーション
- ファイルの自動削除や容量管理
- minefun.ioのiframe埋め込み（外部サイトの許可を確認できていないため、現状は外部リンク）
これらは次段階で追加が必要です。今の時点で完成済みと誤認しないでください。

## 必要なアカウント
1. GitHub: https://github.com/
2. Supabase: https://supabase.com/
3. Vercel: https://vercel.com/

無料プランで始められますが、無料枠・休止条件・容量制限があります。Supabase Freeは一定期間アクセスがないプロジェクトが一時停止される場合があり、バックアップも有料プランと同じではありません。大事なチャットを「永久保存」できる保証はありません。

## ローカルで起動
Node.js 20.9以上を用意し、プロジェクトのフォルダで実行:

```bash
npm install
cp .env.example .env.local
npm run dev
```

Windows PowerShellなら `Copy-Item .env.example .env.local` でコピーできます。

## Supabase設定
1. SupabaseでNew projectを作る。
2. Project Settings > APIからProject URLとanon/public keyをコピー。
3. `.env.local` の `NEXT_PUBLIC_SUPABASE_URL` と `NEXT_PUBLIC_SUPABASE_ANON_KEY` に設定。
4. Supabase Dashboard > SQL Editorで `supabase/schema.sql` 全体を実行。
5. SQLファイル末尾のコメントに従い、招待コードを1つ発行する。
6. Authentication > URL ConfigurationでローカルURLと公開URLを設定する。
7. Authentication > ProvidersでEmailを有効にし、メール確認を設定する。

**注意:** `service_role` / secret keyは絶対にブラウザ側の環境変数に入れないこと。

## デプロイ（無料URL）
1. GitHubで空のrepository `xa-community` を作る。
2. このフォルダの中身をrepositoryにアップロードする。
3. VercelにGitHubでログインし、Add New > ProjectからrepositoryをImportする。
4. Environment VariablesにSupabase URLとanon/public keyを設定する。
5. Deployを押す。
6. Vercelが利用可能な `.vercel.app` ドメインを割り当てる。`xa-community.vercel.app` が空いているとは限らず、実際の割り当て名を確認する。
7. Supabase AuthenticationのSite URLとRedirect URLsに実際の公開URLを追加する。

## ビルド確認
Node.jsを用意できる環境で `npm install` と `npm run build` を実行してから公開してください。
