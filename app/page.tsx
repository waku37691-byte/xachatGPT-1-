"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase";

type Profile = {
  id: string;
  username: string | null;
  role: string | null;
  avatar_url: string | null;
};

type Channel = {
  id: number;
  name: string;
  description: string;
  owner_id: string | null;
  last_activity_at: string;
  room_category: "official" | "free";
  room_type: "open" | "password" | "monarchy";
};

type Message = {
  id: number;
  channel_id: number;
  user_id: string | null;
  content: string;
  created_at: string;
  profiles?: Profile | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
};

const members = [
  {
    name: "EXRiXiS",
    role: "LEADER",
    tags: ["建築", "PVP"],
    bio: "リーダーです。建築勢、PVPです。よろしくお願いします！！",
    joined: "2025.01.21",
  },
  { name: "野獣先輩1919", role: "MEMBER", tags: ["建築", "PVP"] },
  { name: "dc.jp_XA", role: "MEMBER", tags: ["建築", "PVP"] },
  { name: "SummerSky", role: "MEMBER", tags: ["建築"] },
  { name: "seri", role: "MEMBER", tags: ["建築"] },
  { name: "SI_SAN", role: "MEMBER", tags: ["PVP"] },
  { name: "REN_ZEAL", role: "MEMBER", tags: ["PVP"] },
];

export default function Home() {
  const supabase = useMemo(() => createClient(), []);

  const [sessionUser, setSessionUser] = useState<any>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [authMessage, setAuthMessage] = useState("");

  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelId, setChannelId] = useState(1);
  const [roomLoading, setRoomLoading] = useState(false);
  const [roomError, setRoomError] = useState("");

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomDescription, setNewRoomDescription] = useState("");

  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const [attachment, setAttachment] = useState<File | null>(null);
  const [showAuth, setShowAuth] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  const configured = !!supabase;

  const currentChannel = channels.find(
    (channel) => channel.id === channelId
  );

  // ルーム一覧を取得
  async function fetchChannels(): Promise<Channel[]> {
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("channels")
      .select(
        "id,name,description,owner_id,last_activity_at,room_category,room_type"
      )
      .in("room_category", ["official", "free"])
      .eq("room_type", "open")
      .order("last_activity_at", { ascending: false });

    if (error) throw error;

    return (data ?? []) as Channel[];
  }

  // ログイン状態の確認
  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSessionUser(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSessionUser(session?.user ?? null);
      }
    );

    return () => listener.subscription.unsubscribe();
  }, [supabase]);

  // プロフィール取得
  useEffect(() => {
    if (!supabase || !sessionUser) {
      setProfile(null);
      return;
    }

    supabase
      .from("profiles")
      .select("*")
      .eq("id", sessionUser.id)
      .maybeSingle()
      .then(({ data }) => {
        setProfile(data as Profile | null);
      });
  }, [supabase, sessionUser]);

  // ルーム一覧取得
  useEffect(() => {
    if (!supabase || !sessionUser) {
      setChannels([]);
      setRoomError("");
      return;
    }

    let alive = true;

    async function loadChannels() {
      setRoomLoading(true);
      setRoomError("");

      try {
        const list = await fetchChannels();

        if (!alive) return;

        setChannels(list);

        if (
          list.length > 0 &&
          !list.some((channel) => channel.id === channelId)
        ) {
          setChannelId(list[0].id);
        }

        if (list.length === 0) {
          setRoomError("利用できるルームがありません。");
        }
      } catch (error: any) {
        if (alive) {
          setRoomError(
            error.message ?? "ルーム一覧を取得できませんでした。"
          );
        }
      } finally {
        if (alive) setRoomLoading(false);
      }
    }

    loadChannels();

    return () => {
      alive = false;
    };
  }, [supabase, sessionUser]);

  // チャット取得・リアルタイム更新
  useEffect(() => {
    if (!supabase || !sessionUser) {
      setMessages([]);
      return;
    }

    let alive = true;

    const load = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select(
          "id,channel_id,user_id,content,created_at,attachment_url,attachment_name,profiles(id,username,role,avatar_url)"
        )
        .eq("channel_id", channelId)
        .order("created_at", { ascending: true })
        .limit(100);

      if (alive && !error && data) {
        setMessages(data as unknown as Message[]);
      }
    };

    load();

    const realtimeChannel = supabase
      .channel(`xa-messages-${channelId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `channel_id=eq.${channelId}`,
        },
        () => load()
      )
      .subscribe();

    return () => {
      alive = false;
      supabase.removeChannel(realtimeChannel);
    };
  }, [supabase, sessionUser, channelId]);

  // 最新メッセージへスクロール
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ログイン・新規登録
  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthMessage("");

    if (!supabase) {
      setAuthMessage("Supabaseの設定がまだ完了していません。");
      return;
    }

    setBusy(true);

    try {
      if (authMode === "signup") {
        if (!inviteCode.trim()) {
          throw new Error("招待コードを入力してください。");
        }

        const { data: invite, error: inviteError } =
          await supabase.rpc("redeem_invite", {
            invite_code: inviteCode.trim(),
          });

        if (inviteError || !invite) {
          throw new Error("招待コードが正しくないか、使用済みです。");
        }

        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { username },
          },
        });

        if (error) throw error;

        setAuthMessage(
          "登録メールを確認してください。メール認証後にログインできます。"
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;

        setShowAuth(false);
      }
    } catch (err: any) {
      setAuthMessage(err.message ?? "認証に失敗しました。");
    } finally {
      setBusy(false);
    }
  }

  // ルーム作成
  async function createRoom(e: React.FormEvent) {
    e.preventDefault();

    if (!supabase || !sessionUser) return;

    const name = newRoomName.trim();
    const description = newRoomDescription.trim();

    if (!name) {
      setRoomError("ルーム名を入力してください。");
      return;
    }

    setBusy(true);
    setRoomError("");

    try {
      const { data, error } = await supabase.rpc("create_free_channel", {
        p_name: name,
        p_description: description,
      });

      if (error) throw error;

      const updatedChannels = await fetchChannels();

      setChannels(updatedChannels);

      const returnedId = Number(data);

      const createdRoom =
        updatedChannels.find((room) => room.id === returnedId) ??
        updatedChannels.find(
          (room) =>
            room.owner_id === sessionUser.id && room.name === name
        );

      if (createdRoom) {
        setChannelId(createdRoom.id);
      } else {
        throw new Error(
          "ルームは作成された可能性がありますが、一覧から確認できませんでした。"
        );
      }

      setNewRoomName("");
      setNewRoomDescription("");
      setShowCreateRoom(false);
    } catch (err: any) {
      setRoomError(err.message ?? "ルームを作成できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  // メッセージ送信
  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();

    if (!supabase || !sessionUser || (!draft.trim() && !attachment)) {
      return;
    }

    setBusy(true);

    try {
      let attachment_url: string | null = null;
      let attachment_name: string | null = null;

      if (attachment) {
        const safeName = `${Date.now()}-${attachment.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "_"
        )}`;

        const path = `${sessionUser.id}/${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from("chat-uploads")
          .upload(path, attachment, { upsert: false });

        if (uploadError) throw uploadError;

        const { data } = supabase.storage
          .from("chat-uploads")
          .getPublicUrl(path);

        attachment_url = data.publicUrl;
        attachment_name = attachment.name;
      }

      const { error } = await supabase.from("messages").insert({
        channel_id: channelId,
        user_id: sessionUser.id,
        content: draft.trim(),
        attachment_url,
        attachment_name,
      });

      if (error) throw error;

      setDraft("");
      setAttachment(null);

      if (fileRef.current) {
        fileRef.current.value = "";
      }
    } catch (err: any) {
      alert(err.message ?? "メッセージを送信できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  // ログアウト
  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
    }

    setProfile(null);
  }

  return (
    <>
      <header className="topbar">
        <a className="brand" href="#home">
          <img src="/xa-logo.webp" alt="XAロゴ" />
          <span>
            XA <small>COMMUNITY</small>
          </span>
        </a>

        <button
          className="menu-toggle"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="メニュー"
        >
          ☰
        </button>

        <nav className={menuOpen ? "open" : ""}>
          <a href="#about" onClick={() => setMenuOpen(false)}>
            XAについて
          </a>
          <a href="#members" onClick={() => setMenuOpen(false)}>
            メンバー
          </a>
          <a href="#play" onClick={() => setMenuOpen(false)}>
            XAプレイ
          </a>
          <a href="#community" onClick={() => setMenuOpen(false)}>
            コミュニティ
          </a>

          {sessionUser ? (
            <button className="nav-button" onClick={signOut}>
              ログアウト
            </button>
          ) : (
            <button
              className="nav-button"
              onClick={() => setShowAuth(true)}
            >
              ログイン
            </button>
          )}
        </nav>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-copy">
            <p className="eyebrow">✦ MINEFUN.IO コミュニティ</p>

            <h1>
              XAへ
              <br />
              <em>ようこそ</em>
            </h1>

            <p className="hero-lead">
              仲間とつながり、遊び、挑戦する。
              <br />
              minefun.ioで活動するグループ「XA」のコミュニティ。
            </p>

            <div className="actions">
              <a className="button red" href="#about">
                XAについて ↗
              </a>
              <a className="button ghost" href="#members">
                メンバーを見る
              </a>
            </div>

            <p className="note">
              XAの非公式コミュニティサイト · MINEFUN.IOとは別の運営です
            </p>
          </div>

          <div className="hero-logo">
            <div className="orbit" />
            <img src="/xa-logo.webp" alt="XAチームロゴ" />
            <span>XAチーム / コミュニティ</span>
          </div>

          <div className="scroll-hint">
            01 / コミュニティ <span>スクロールして見る ↓</span>
          </div>
        </section>

        <section className="section" id="about">
          <div className="heading">
            <p className="eyebrow">01 — XAについて</p>
            <h2>
              XAとは<em>？</em>
            </h2>
          </div>

          <div className="about">
            <div className="big-x">
              X<span>A</span>
            </div>

            <div>
              <h3>minefun.ioで活動する、仲間のグループ。</h3>
              <p>
                XAは、minefun.io上でつながったメンバーが集まるグループです。
                建築やPVPなど、それぞれの得意分野を活かしながら活動しています。
              </p>
              <p className="muted">
                このサイトはXAのコミュニティ用に制作した非公式サイトです。
                minefun.io公式サイトではありません。
              </p>
            </div>
          </div>
        </section>

        <section className="section members" id="members">
          <div className="heading">
            <p className="eyebrow">02 — メンバー</p>
            <h2>
              XA <em>チーム</em>
            </h2>
            <p className="muted">
              自己紹介・アイコンは本人確認後に追加できます。
            </p>
          </div>

          <div className="member-grid">
            {members.map((m, i) => (
              <article
                className={`member ${i === 0 ? "leader" : ""}`}
                key={m.name}
              >
                <div className="member-head">
                  <span>
                    {m.role === "LEADER" ? "★ リーダー" : "メンバー"}
                  </span>
                  <small>{String(i + 1).padStart(2, "0")}</small>
                </div>

                <div className="avatar">
                  {i === 0 ? "EX" : m.name.slice(0, 2)}
                </div>

                <h3>{m.name}</h3>

                <div className="tags">
                  {m.tags.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>

                <p>{m.bio ?? "自己紹介は本人確認後に掲載。"}</p>

                {m.joined && (
                  <small className="joined">
                    minefun.io参加日 · {m.joined}
                  </small>
                )}
              </article>
            ))}
          </div>

          <div className="guest">
            <b>？　myuu — 所属確認中</b>
            <p>
              オープンチャットには参加していますが、
              XAへの正式加入は未確認のため、正式メンバー一覧とは分けています。
            </p>
          </div>
        </section>

        <section className="section play" id="play">
          <div className="heading">
            <p className="eyebrow">03 — XAプレイ</p>
            <h2>
              ゲームに<em>参加</em>
            </h2>
          </div>

          <div className="play-panel">
            <div>
              <div className="x-mark">X</div>
              <h3>MINEFUNで遊ぼう</h3>
              <p>
                XAプレイからminefun.ioへ。
                埋め込み表示が許可されている場合は、
                ゲームをこのページ内に表示できるようにします。
              </p>

              <a
                className="button red"
                href="https://minefun.io/"
                target="_blank"
                rel="noreferrer"
              >
                minefun.ioを開く ↗
              </a>

              <p className="muted tiny">
                埋め込み表示の可否はminefun.io側の設定や
                端末側の制限に依存します。
              </p>
            </div>

            <div className="game-area">
              <span>＋</span>
              <b>XAプレイエリア</b>
              <small>ゲームの埋め込み設定が必要です</small>
            </div>
          </div>
        </section>

        <section className="section" id="join">
          <div className="heading">
            <p className="eyebrow">04 — 参加案内</p>
            <h2>
              XAに<em>入りたい？</em>
            </h2>
          </div>

          <div className="join">
            <div>
              <h3>XAの仲間になりたい？</h3>
              <p>
                参加方法や募集状況については、XAのメンバーに確認してください。
                参加条件・招待方法は決まり次第ここに掲載できます。
              </p>
            </div>

            <b>
              JOIN
              <br />
              XA
            </b>
          </div>
        </section>

        <section className="section community" id="community">
          <div className="heading">
            <p className="eyebrow">05 — コミュニティ</p>
            <h2>
              仲間と<em>つながろう</em>
            </h2>
            <p className="muted">
              メンバー限定のチャットスペース。ログイン後に利用できます。
            </p>
          </div>

          {!sessionUser ? (
            <div className="locked">
              <div className="lock">▣</div>
              <h3>メンバー限定</h3>
              <p>
                チャットを利用するにはログインしてください。
                新規登録にはXA管理者からの招待コードが必要です。
              </p>

              <button
                className="button red"
                onClick={() => setShowAuth(true)}
              >
                ログイン / 新規登録
              </button>

              {!configured && (
                <small>
                  ※接続設定前のプレビューです。
                  Supabaseの設定を行うと認証が有効になります。
                </small>
              )}
            </div>
          ) : (
            <div className="chat-shell">
              <aside className="chat-side">
                <div className="chat-side-title">XA サーバー</div>

                <div style={{ margin: "12px 0" }}>
                  <div
                    style={{
                      fontSize: "12px",
                      color: "#999",
                      marginBottom: "8px",
                    }}
                  >
                    ルーム一覧
                  </div>

                  {roomLoading && (
                    <p style={{ fontSize: "12px", color: "#aaa" }}>
                      読み込み中...
                    </p>
                  )}

                  {channels.map((room) => (
                    <button
                      key={room.id}
                      className={channelId === room.id ? "selected" : ""}
                      onClick={() => setChannelId(room.id)}
                    >
                      # {room.name}
                    </button>
                  ))}

                  {!roomLoading && channels.length === 0 && (
                    <p style={{ fontSize: "12px", color: "#aaa" }}>
                      ルームがありません。
                    </p>
                  )}
                </div>

                <button
                  className="nav-button"
                  style={{
                    width: "100%",
                    marginBottom: "12px",
                    textAlign: "left",
                  }}
                  onClick={() => {
                    setShowCreateRoom(!showCreateRoom);
                    setRoomError("");
                  }}
                >
                  ＋ ルームを作成
                </button>

                {showCreateRoom && (
                  <form
                    onSubmit={createRoom}
                    style={{
                      background: "#171717",
                      border: "1px solid #383838",
                      borderRadius: "8px",
                      padding: "12px",
                      marginBottom: "14px",
                    }}
                  >
                    <b style={{ fontSize: "13px" }}>新しいルーム</b>

                    <input
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                      placeholder="ルーム名"
                      maxLength={30}
                      required
                      style={{
                        display: "block",
                        width: "100%",
                        boxSizing: "border-box",
                        marginTop: "10px",
                        padding: "9px",
                        background: "#242424",
                        color: "white",
                        border: "1px solid #555",
                        borderRadius: "5px",
                      }}
                    />

                    <textarea
                      value={newRoomDescription}
                      onChange={(e) =>
                        setNewRoomDescription(e.target.value)
                      }
                      placeholder="ルームの説明（任意）"
                      maxLength={200}
                      rows={3}
                      style={{
                        display: "block",
                        width: "100%",
                        boxSizing: "border-box",
                        marginTop: "8px",
                        padding: "9px",
                        background: "#242424",
                        color: "white",
                        border: "1px solid #555",
                        borderRadius: "5px",
                        resize: "vertical",
                      }}
                    />

                    <button
                      className="button red full"
                      disabled={busy}
                      style={{ marginTop: "10px" }}
                    >
                      {busy ? "作成中..." : "作成する"}
                    </button>

                    <button
                      type="button"
                      className="nav-button"
                      style={{ width: "100%", marginTop: "6px" }}
                      onClick={() => setShowCreateRoom(false)}
                    >
                      キャンセル
                    </button>
                  </form>
                )}

                {roomError && (
                  <p
                    style={{
                      color: "#ff7777",
                      fontSize: "12px",
                      overflowWrap: "anywhere",
                    }}
                  >
                    {roomError}
                  </p>
                )}

                <div className="user-chip">
                  <span className="online-dot" />
                  <div>
                    <b>{profile?.username ?? "メンバー"}</b>
                    <small>オンライン</small>
                  </div>
                </div>
              </aside>

              <div className="chat-main">
                <div className="chat-title">
                  # {currentChannel?.name ?? "ルーム"}
                  <small>
                    {currentChannel?.description || "XAメンバーチャット"}
                  </small>
                </div>

                <div className="messages">
                  {messages.map((msg) => (
                    <div
                      className={`message ${
                        msg.user_id === sessionUser.id ? "mine" : ""
                      }`}
                      key={msg.id}
                    >
                      <div className="message-avatar">
                        {(msg.profiles?.username ?? "XA")
                          .slice(0, 1)
                          .toUpperCase()}
                      </div>

                      <div>
                        <div className="message-meta">
                          <b>{msg.profiles?.username ?? "XAメンバー"}</b>
                          <time>
                            {new Date(msg.created_at).toLocaleString("ja-JP")}
                          </time>
                        </div>

                        {msg.content && <p>{msg.content}</p>}

                        {msg.attachment_url && (
                          <a
                            className="attachment"
                            href={msg.attachment_url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            📎 {msg.attachment_name ?? "添付ファイルを開く"}
                          </a>
                        )}
                      </div>
                    </div>
                  ))}

                  {messages.length === 0 && (
                    <div className="empty-chat">
                      まだメッセージはありません。
                      最初の投稿をしてみよう！
                    </div>
                  )}

                  <div ref={chatEnd} />
                </div>

                <form className="composer" onSubmit={sendMessage}>
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="メッセージを入力..."
                    maxLength={2000}
                  />

                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,video/*,audio/*"
                    hidden
                    onChange={(e) =>
                      setAttachment(e.target.files?.[0] ?? null)
                    }
                  />

                  <button
                    type="button"
                    className="attach"
                    onClick={() => fileRef.current?.click()}
                    aria-label="ファイルを添付"
                  >
                    ＋
                  </button>

                  <button className="send" disabled={busy}>
                    {busy ? "送信中..." : "送信"}
                  </button>

                  {attachment && (
                    <small className="file-picked">
                      {attachment.name}
                    </small>
                  )}
                </form>
              </div>
            </div>
          )}
        </section>
      </main>

      <footer>
        <a href="#home">
          XA <span>COMMUNITY</span>
        </a>
        <p>XAの非公式コミュニティサイト</p>
        <small>
          © 2026 XA COMMUNITY · MINEFUN.IO公式サイトではありません
        </small>
      </footer>

      {showAuth && (
        <div
          className="modal-backdrop"
          onClick={() => setShowAuth(false)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="close"
              onClick={() => setShowAuth(false)}
              aria-label="閉じる"
            >
              ×
            </button>

            <p className="eyebrow">XA メンバーエリア</p>

            <h2>
              {authMode === "login" ? "おかえりなさい" : "XAに参加しよう"}
            </h2>

            <div className="auth-tabs">
              <button
                className={authMode === "login" ? "active" : ""}
                onClick={() => {
                  setAuthMode("login");
                  setAuthMessage("");
                }}
              >
                ログイン
              </button>

              <button
                className={authMode === "signup" ? "active" : ""}
                onClick={() => {
                  setAuthMode("signup");
                  setAuthMessage("");
                }}
              >
                新規登録
              </button>
            </div>

            <form onSubmit={handleAuth}>
              {authMode === "signup" && (
                <>
                  <label>
                    表示名
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      maxLength={24}
                    />
                  </label>

                  <label>
                    招待コード
                    <input
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      required
                    />
                  </label>
                </>
              )}

              <label>
                メールアドレス
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </label>

              <label>
                パスワード
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </label>

              <button className="button red full" disabled={busy}>
                {busy
                  ? "処理中..."
                  : authMode === "login"
                    ? "ログイン"
                    : "アカウントを作成"}
              </button>
            </form>

            {authMessage && (
              <p className="auth-message">{authMessage}</p>
            )}

            <small className="muted">
              パスワードは8文字以上。
              登録にはXA管理者が発行した招待コードが必要です。
            </small>
          </div>
        </div>
      )}
    </>
  );
}
