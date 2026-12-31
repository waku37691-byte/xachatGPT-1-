 "use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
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

const publicMembers = [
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

function errorMessage(error: unknown, fallback: string) {
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return fallback;
}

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
  const [showAuth, setShowAuth] = useState(false);

  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelId, setChannelId] = useState<number>(1);
  const [roomLoading, setRoomLoading] = useState(false);
  const [roomError, setRoomError] = useState("");
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomDescription, setNewRoomDescription] = useState("");

  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  const configured = Boolean(supabase);
  const currentChannel = channels.find((channel) => channel.id === channelId);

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

  // ログイン状態を監視
  useEffect(() => {
    if (!supabase) return;

    let active = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (active && !error) setSessionUser(data.session?.user ?? null);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUser(session?.user ?? null);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [supabase]);

  // 自分のプロフィールを取得
  useEffect(() => {
    if (!supabase || !sessionUser) {
      setProfile(null);
      return;
    }

    let active = true;

    async function loadProfile() {
      const { data, error } = await supabase!
        .from("profiles")
        .select("id,username,role,avatar_url")
        .eq("id", sessionUser.id)
        .maybeSingle();

      if (active && !error) setProfile(data as Profile | null);
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, [supabase, sessionUser]);

  // ルーム一覧を取得
  useEffect(() => {
    if (!supabase || !sessionUser) {
      setChannels([]);
      setRoomError("");
      return;
    }

    let active = true;

    async function loadChannels() {
      setRoomLoading(true);
      setRoomError("");

      try {
        const list = await fetchChannels();
        if (!active) return;

        setChannels(list);
        if (list.length > 0 && !list.some((room) => room.id === channelId)) {
          setChannelId(list[0].id);
        }
        if (list.length === 0) setRoomError("利用できるルームがありません。");
      } catch (error) {
        if (active) {
          setRoomError(
            errorMessage(error, "ルーム一覧を取得できませんでした。")
          );
        }
      } finally {
        if (active) setRoomLoading(false);
      }
    }

    loadChannels();

    return () => {
      active = false;
    };
  }, [supabase, sessionUser]);

  // メッセージ取得とリアルタイム更新
  useEffect(() => {
    if (!supabase || !sessionUser) {
      setMessages([]);
      return;
    }

    let active = true;

    async function loadMessages() {
      const { data, error } = await supabase!
        .from("messages")
        .select(
          "id,channel_id,user_id,content,created_at,attachment_url,attachment_name,profiles(id,username,role,avatar_url)"
        )
        .eq("channel_id", channelId)
        .order("created_at", { ascending: true })
        .limit(100);

      if (active && !error && data) {
        setMessages(data as unknown as Message[]);
      }
    }

    loadMessages();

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
        () => loadMessages()
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(realtimeChannel);
    };
  }, [supabase, sessionUser, channelId]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ログイン・新規登録
  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthMessage("");

    if (!supabase) {
      setAuthMessage("Supabaseの設定がまだ完了していません。");
      return;
    }

    setBusy(true);

    try {
      if (authMode === "signup") {
        const cleanUsername = username.trim();
        const cleanInviteCode = inviteCode.trim();

        if (!cleanUsername) {
          throw new Error("表示名を入力してください。");
        }

        if (password.length < 8) {
          throw new Error("パスワードは8文字以上にしてください。");
        }

        // 招待コードは空欄でもOK。入力された場合はDB側の認証トリガーで確認する。
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              username: cleanUsername,
              invite_code: cleanInviteCode,
            },
          },
        });

        if (error) throw error;

        setAuthMessage(
          "登録メールを確認してください。メール認証が完了すると登録が確定します。"
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;
        setShowAuth(false);
        setAuthMessage("");
      }
    } catch (error) {
      setAuthMessage(errorMessage(error, "認証に失敗しました。"));
    } finally {
      setBusy(false);
    }
  }

  // ルーム作成
  async function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
          (room) => room.owner_id === sessionUser.id && room.name === name
        );

      if (!createdRoom) {
        throw new Error(
          "ルームは作成された可能性がありますが、一覧から確認できませんでした。"
        );
      }

      setChannelId(createdRoom.id);
      setNewRoomName("");
      setNewRoomDescription("");
      setShowCreateRoom(false);
    } catch (error) {
      setRoomError(errorMessage(error, "ルームを作成できませんでした。"));
    } finally {
      setBusy(false);
    }
  }

  // メッセージ送信
  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !sessionUser || (!draft.trim() && !attachment)) return;

    setBusy(true);

    try {
      let attachmentUrl: string | null = null;
      let attachmentName: string | null = null;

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

        attachmentUrl = data.publicUrl;
        attachmentName = attachment.name;
      }

      const { error } = await supabase.from("messages").insert({
        channel_id: channelId,
        user_id: sessionUser.id,
        content: draft.trim(),
        attachment_url: attachmentUrl,
        attachment_name: attachmentName,
      });

      if (error) throw error;

      setDraft("");
      setAttachment(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (error) {
      alert(errorMessage(error, "メッセージを送信できませんでした。"));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut();
    setProfile(null);
    setMessages([]);
    setChannels([]);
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
          onClick={() => setMenuOpen((open) => !open)}
          aria-label="メニュー"
          aria-expanded={menuOpen}
        >
          ☰
        </button>

        <nav className={menuOpen ? "open" : ""}>
          <a href="#about" onClick={() => setMenuOpen(false)}>XAについて</a>
          <a href="#members" onClick={() => setMenuOpen(false)}>メンバー</a>
          <a href="#play" onClick={() => setMenuOpen(false)}>XAプレイ</a>
          <a href="#community" onClick={() => setMenuOpen(false)}>コミュニティ</a>
          {sessionUser ? (
            <button className="nav-button" onClick={signOut}>ログアウト</button>
          ) : (
            <button className="nav-button" onClick={() => setShowAuth(true)}>
              ログイン
            </button>
          )}
        </nav>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-copy">
            <p className="eyebrow">✦ MINEFUN.IO コミュニティ</p>
            <h1>XAへ<br /><em>ようこそ</em></h1>
            <p className="hero-lead">
              仲間とつながり、遊び、挑戦する。<br />
              minefun.ioで活動するグループ「XA」のコミュニティ。
            </p>
            <div className="actions">
              <a className="button red" href="#about">XAについて ↗</a>
              <a className="button ghost" href="#members">メンバーを見る</a>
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
            <h2>XAとは<em>？</em></h2>
          </div>
          <div className="about">
            <div className="big-x">X<span>A</span></div>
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
            <h2>XA <em>チーム</em></h2>
            <p className="muted">自己紹介・アイコンは本人確認後に追加できます。</p>
          </div>

          <div className="member-grid">
            {publicMembers.map((member, index) => (
              <article
                className={`member ${index === 0 ? "leader" : ""}`}
                key={member.name}
              >
                <div className="member-head">
                  <span>{member.role === "LEADER" ? "★ リーダー" : "メンバー"}</span>
                  <small>{String(index + 1).padStart(2, "0")}</small>
                </div>
                <div className="avatar">
                  {index === 0 ? "EX" : member.name.slice(0, 2)}
                </div>
                <h3>{member.name}</h3>
                <div className="tags">
                  {member.tags.map((tag) => <span key={tag}>{tag}</span>)}
                </div>
                <p>{member.bio ?? "自己紹介は本人確認後に掲載。"}</p>
                {member.joined && (
                  <small className="joined">minefun.io参加日 · {member.joined}</small>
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
            <h2>ゲームに<em>参加</em></h2>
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
                埋め込み表示の可否はminefun.io側の設定や端末側の制限に依存します。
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
            <h2>XAに<em>入りたい？</em></h2>
          </div>
          <div className="join">
            <div>
              <h3>XAの仲間になりたい？</h3>
              <p>
                参加方法や募集状況については、XAのメンバーに確認してください。
                参加条件・招待方法は決まり次第ここに掲載できます。
              </p>
            </div>
            <b>JOIN<br />XA</b>
          </div>
        </section>

        <section className="section community" id="community">
          <div className="heading">
            <p className="eyebrow">05 — コミュニティ</p>
            <h2>仲間と<em>つながろう</em></h2>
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
                一般登録は招待コード不要です。XAメンバー・開発者は専用コードで登録できます。
              </p>
              <button className="button red" onClick={() => setShowAuth(true)}>
                ログイン / 新規登録
              </button>
              {!configured && (
                <small>
                  ※接続設定前のプレビューです。Supabaseの設定を行うと認証が有効になります。
                </small>
              )}
            </div>
          ) : (
            <div className="chat-shell">
              <aside className="chat-side">
                <div className="chat-side-title">XA サーバー</div>

                <div style={{ margin: "12px 0" }}>
                  <div style={{ fontSize: "12px", color: "#999", marginBottom: "8px" }}>
                    ルーム一覧
                  </div>

                  {roomLoading && (
                    <p style={{ fontSize: "12px", color: "#aaa" }}>読み込み中...</p>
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
                    <p style={{ fontSize: "12px", color: "#aaa" }}>ルームがありません。</p>
                  )}
                </div>

                <button
                  className="nav-button"
                  style={{ width: "100%", marginBottom: "12px", textAlign: "left" }}
                  onClick={() => {
                    setShowCreateRoom((value) => !value);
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
                      onChange={(event) => setNewRoomName(event.target.value)}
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
                      onChange={(event) => setNewRoomDescription(event.target.value)}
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
                    <small>
                      {profile?.role === "developer"
                        ? "DEVELOPER"
                        : profile?.role === "admin"
                          ? "XA MEMBER"
                          : "オンライン"}
                    </small>
                  </div>
                </div>
              </aside>

              <div className="chat-main">
                <div className="chat-title">
                  # {currentChannel?.name ?? "ルーム"}
                  <small>{currentChannel?.description || "XAメンバーチャット"}</small>
                </div>

                <div className="messages">
                  {messages.map((message) => (
                    <div
                      className={`message ${message.user_id === sessionUser.id ? "mine" : ""}`}
                      key={message.id}
                    >
                      <div className="message-avatar">
                        {(message.profiles?.username ?? "XA").slice(0, 1).toUpperCase()}
                      </div>
                      <div>
                        <div className="message-meta">
                          <b>{message.profiles?.username ?? "XAメンバー"}</b>
                          <time>{new Date(message.created_at).toLocaleString("ja-JP")}</time>
                        </div>
                        {message.content && <p>{message.content}</p>}
                        {message.attachment_url && (
                          <a
                            className="attachment"
                            href={message.attachment_url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            📎 {message.attachment_name ?? "添付ファイルを開く"}
                          </a>
                        )}
                      </div>
                    </div>
                  ))}

                  {messages.length === 0 && (
                    <div className="empty-chat">
                      まだメッセージはありません。最初の投稿をしてみよう！
                    </div>
                  )}
                  <div ref={chatEnd} />
                </div>

                <form className="composer" onSubmit={sendMessage}>
                  <input
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="メッセージを入力..."
                    maxLength={2000}
                  />
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,video/*,audio/*"
                    hidden
                    onChange={(event) => setAttachment(event.target.files?.[0] ?? null)}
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
                  {attachment && <small className="file-picked">{attachment.name}</small>}
                </form>
              </div>
            </div>
          )}
        </section>
      </main>

      <footer>
        <a href="#home">XA <span>COMMUNITY</span></a>
        <p>XAの非公式コミュニティサイト</p>
        <small>© 2026 XA COMMUNITY · MINEFUN.IO公式サイトではありません</small>
      </footer>

      {showAuth && (
        <div className="modal-backdrop" onClick={() => setShowAuth(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <button
              className="close"
              onClick={() => setShowAuth(false)}
              aria-label="閉じる"
            >
              ×
            </button>

            <p className="eyebrow">XA メンバーエリア</p>
            <h2>{authMode === "login" ? "おかえりなさい" : "XAに参加しよう"}</h2>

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
                      onChange={(event) => setUsername(event.target.value)}
                      required
                      maxLength={24}
                      autoComplete="nickname"
                    />
                  </label>
                  <label>
                    招待コード（任意）
                    <input
                      value={inviteCode}
                      onChange={(event) => setInviteCode(event.target.value)}
                      placeholder="一般登録の場合は空欄でOK"
                      autoComplete="off"
                    />
                  </label>
                </>
              )}

              <label>
                メールアドレス
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  autoComplete="email"
                />
              </label>

              <label>
                パスワード
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={8}
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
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

            {authMessage && <p className="auth-message">{authMessage}</p>}

            <small className="muted">
              パスワードは8文字以上。一般登録は招待コード不要です。
              XAメンバー・開発者は専用コードを入力してください。
              登録後はメール認証が必要です。
            </small>
          </div>
        </div>
      )}
    </>
  );
}
