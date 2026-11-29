import { auth, db, ADMIN_UIDS, NG_WORDS, TAGS, TIMES, SERVERS, REPORT_REASONS, PAGE_SIZE, FETCH_LIMIT, POST_COOLDOWN_MS, JOIN_TYPES, POLICIES, BUMP_INTERVAL_MS, STALE_DAYS, QUICK_COMMENTS, ACTIVITY_STATUSES, EXPIRE_OPTIONS, SITE_NOTICE, ALLOWED_URL_HOSTS, BAD_URL_PATTERNS } from "./firebase-config.js";
import { onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, reauthenticateWithCredential, EmailAuthProvider, deleteUser }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, addDoc, updateDoc, deleteDoc, doc, getDoc, getDocs, setDoc, query, where, orderBy, limit, onSnapshot, serverTimestamp, arrayUnion, arrayRemove, increment }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = s => document.querySelector(s);
const KIND = { friend: "フレンド募集", guild: "ギルド募集" };
const REACT = { apply: "申請しました！", interest: "興味あり！" };
const TYPES = ["all", "friend", "guild", "follow", "bookmark", "mine"];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const opts = (arr, first) => (first ? `<option value="">${first}</option>` : "") + arr.map(v => `<option>${v}</option>`).join("");
const ms = ts => ts?.toMillis?.() ?? Date.now();
const fmt = ts => { const d = ts?.toDate?.(); return d ? d.toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "送信中"; };
const hasNg = text => { const t = text.toLowerCase().replace(/\s/g, ""); return NG_WORDS.find(w => t.includes(w.toLowerCase().replace(/\s/g, ""))); };
const isAdmin = () => !!user && ADMIN_UIDS.includes(user.uid);
const siteUrl = () => location.origin + location.pathname;

let user = null, profile = {}, posts = [], notes = [], reports = [], lists = { following: [], blocked: [], bookmarks: [] };
let type = "all", page = 1, signup = false, loaded = false, editingId = null, reportingId = null, lastPost = null, detail = null;
let q = "", fTime = "", fServer = "", fSort = "new", fOpen = true;
let pendingPost = "";
let unsubNotes, unsubReports, unsubLists, unsubC, unsubR;
const fTags = new Set(), tTags = new Set();
let banned = false, reported = new Set();

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.id); toast.id = setTimeout(() => t.classList.remove("show"), 2400);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch { const t = Object.assign(document.createElement("textarea"), { value: text }); document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); }
}
function chips(box, set, onChange) {
  box.innerHTML = TAGS.map(t => `<span class="chip" role="button" tabindex="0" data-t="${t}">${t}</span>`).join("");
  const toggle = el => { const t = el.dataset.t; set.has(t) ? set.delete(t) : set.add(t); el.classList.toggle("on", set.has(t)); onChange?.(); };
  box.addEventListener("click", e => e.target.dataset.t && toggle(e.target));
  box.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset.t) { e.preventDefault(); toggle(e.target); } });
}
const syncChips = (box, set) => box.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", set.has(c.dataset.t)));
function notify(to, text) {
  if (!user || to === user.uid) return;
  addDoc(collection(db, "notifications"), { to, from: user.uid, read: false, createdAt: serverTimestamp(), text }).catch(() => {});
}
const myName = () => profile.name || "ユーザー";

// ---------- 初期UI ----------
$("#fTime").innerHTML = opts(TIMES, "活動時間帯: すべて");
$("#fServer").innerHTML = opts(SERVERS, "サーバー: すべて");
$("#tTime").innerHTML = opts(TIMES); $("#pStatus").innerHTML = opts(ACTIVITY_STATUSES, "未設定"); $("#hdrStatus").innerHTML = opts(ACTIVITY_STATUSES, "ステータス: 未設定"); $("#tServer").innerHTML = opts(SERVERS); $("#pServer").innerHTML = opts(SERVERS, "未設定");
$("#tJoin").innerHTML = opts(JOIN_TYPES); $("#tPolicy").innerHTML = opts(POLICIES); $("#rReason").innerHTML = opts(REPORT_REASONS);
chips($("#fTags"), fTags, changed); chips($("#tTags"), tTags);
document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => b.closest("dialog").close());
document.querySelectorAll("[name=kind]").forEach(r => r.onchange = () => { $("#guildFields").hidden = document.querySelector("[name=kind]:checked").value !== "guild"; });

// ---------- URLパラメータ ----------
function readURL() {
  const p = new URLSearchParams(location.search);
  type = TYPES.includes(p.get("type")) ? p.get("type") : "all";
  fTags.clear(); (p.get("tag") || "").split(",").filter(Boolean).forEach(t => TAGS.includes("#" + t) && fTags.add("#" + t));
  fServer = SERVERS.includes(p.get("server")) ? p.get("server") : ""; fTime = TIMES.includes(p.get("time")) ? p.get("time") : "";
  q = p.get("q") || ""; fSort = ["new", "old", "upd"].includes(p.get("sort")) ? p.get("sort") : "new"; fOpen = p.get("open") !== "0";
  pendingPost = /^[A-Za-z0-9]{10,40}$/.test(p.get("post") || "") ? p.get("post") : "";
}
function writeURL() {
  const p = new URLSearchParams();
  if (type !== "all") p.set("type", type);
  if (fTags.size) p.set("tag", [...fTags].map(t => t.slice(1)).join(","));
  if (fServer) p.set("server", fServer); if (fTime) p.set("time", fTime); if (q) p.set("q", q);
  if (fSort !== "new") p.set("sort", fSort); if (!fOpen) p.set("open", "0");
  history.replaceState(null, "", p.toString() ? "?" + p : location.pathname);
}
function applyUI() {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.type === type));
  $("#q").value = q; $("#fTime").value = fTime; $("#fServer").value = fServer; $("#fSort").value = fSort; $("#fOpen").checked = fOpen;
  syncChips($("#fTags"), fTags);
}
function changed() { page = 1; q = $("#q").value.trim(); fTime = $("#fTime").value; fServer = $("#fServer").value; fSort = $("#fSort").value; fOpen = $("#fOpen").checked; writeURL(); render(); }
function resetAll() { type = "all"; q = fTime = fServer = ""; fSort = "new"; fOpen = true; fTags.clear(); page = 1; applyUI(); writeURL(); render(); }
["#q", "#fTime", "#fServer", "#fSort", "#fOpen"].forEach(s => $(s).oninput = changed);
$("#tabs").onclick = e => { if (e.target.dataset.type) { type = e.target.dataset.type; page = 1; applyUI(); writeURL(); render(); } };
$("#home").onclick = e => { e.preventDefault(); document.querySelectorAll("dialog[open]").forEach(d => d.close()); resetAll(); scrollTo({ top: 0, behavior: "smooth" }); };
readURL(); applyUI();

// ---------- 認証 ----------
function setSignup(v) {
  signup = v; $("#authTitle").textContent = v ? "新規登録" : "ログイン"; $("#authSubmit").textContent = v ? "登録する" : "ログイン";
  $("#authToggle").textContent = v ? "ログインに切り替え" : "新規登録に切り替え"; $("#agreeBox").hidden = !v; $("#authReset").hidden = v;
  $("#aPass").autocomplete = v ? "new-password" : "current-password";
}
$("#btnLogin").onclick = () => { $("#authErr").textContent = ""; setSignup(false); $("#dlgAuth").showModal(); };
$("#authToggle").onclick = () => setSignup(!signup);
$("#btnLogout").onclick = () => signOut(auth).then(() => toast("ログアウトしました"));
const AUTH_ERR = {
  "auth/invalid-credential": "メールアドレスまたはパスワードが違います", "auth/wrong-password": "パスワードが違います", "auth/email-already-in-use": "このメールアドレスは登録済みです",
  "auth/weak-password": "パスワードは6文字以上にしてください", "auth/invalid-email": "メールアドレスの形式が正しくありません",
  "auth/too-many-requests": "試行回数が多すぎます。しばらく待ってから再度お試しください", "auth/operation-not-allowed": "Firebaseコンソールでメール/パスワード認証を有効にしてください"
};
$("#authForm").onsubmit = async e => {
  e.preventDefault();
  if (signup && !$("#aAgree").checked) { $("#authErr").textContent = "利用規約への同意が必要です"; return; }
  try {
    await (signup ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(auth, $("#aEmail").value.trim(), $("#aPass").value);
    $("#dlgAuth").close(); $("#authForm").reset(); toast(signup ? "登録しました" : "ログインしました");
  } catch (err) { $("#authErr").textContent = AUTH_ERR[err.code] || `エラー: ${err.code}`; }
};
$("#authReset").onclick = async () => {
  const email = $("#aEmail").value.trim();
  if (!email) { $("#authErr").textContent = "再設定するメールアドレスを入力してください"; return; }
  try { await sendPasswordResetEmail(auth, email); $("#authErr").textContent = ""; toast("再設定メールを送信しました"); }
  catch (err) { $("#authErr").textContent = AUTH_ERR[err.code] || `エラー: ${err.code}`; }
};
onAuthStateChanged(auth, async u => {
  user = u; profile = {}; notes = []; reports = []; banned = false; loadReported(); lists = { following: [], blocked: [], bookmarks: [] };
  unsubNotes?.(); unsubReports?.(); unsubLists?.(); unsubNotes = unsubReports = unsubLists = null;
  if (u) {
    try { const s = await getDoc(doc(db, "users", u.uid)); profile = s.exists() ? s.data() : {}; } catch {}
    try { banned = (await getDoc(doc(db, "banned", u.uid))).exists(); } catch {}
    unsubLists = onSnapshot(doc(db, "lists", u.uid), s => { const d = s.data() || {}; lists = { following: d.following || [], blocked: d.blocked || [], bookmarks: d.bookmarks || [] }; render(); }, () => {});
    unsubNotes = onSnapshot(query(collection(db, "notifications"), where("to", "==", u.uid), limit(30)),
      s => { notes = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)); drawBell(); }, () => {});
    if (isAdmin()) unsubReports = onSnapshot(query(collection(db, "reports"), orderBy("createdAt", "desc"), limit(50)), s => { reports = s.docs.map(d => ({ id: d.id, ...d.data() })); drawAdmin(); }, () => {});
  }
  ["#btnLogout", "#btnNew", "#btnProfile", "#btnBell", "#btnSettings", "#tabMine", "#tabFollow", "#tabBm", "#hdrStatus"].forEach(s => $(s).hidden = !u);
  $("#btnLogin").hidden = !!u; $("#btnAdmin").hidden = !isAdmin(); $("#banBar").hidden = !banned;
  if (!u && ["mine", "follow", "bookmark"].includes(type)) { type = "all"; applyUI(); writeURL(); }
  $("#userLabel").textContent = u ? (profile.name || u.email) : ""; $("#hdrStatus").value = profile.status || "";
  drawBell(); render();
});

// ---------- プロフィール・フォロー・ブロック・ブックマーク ----------
const pTimes = new Set(), pTagSet = new Set();
mkChips($("#pTimes"), TIMES, pTimes); mkChips($("#pTags"), TAGS, pTagSet);
function mkChips(box, items, set) {
  box.innerHTML = items.map(t => `<span class="chip" role="button" tabindex="0" data-t="${t}">${t}</span>`).join("");
  const toggle = el => { const t = el.dataset.t; set.has(t) ? set.delete(t) : set.add(t); el.classList.toggle("on", set.has(t)); };
  box.addEventListener("click", e => e.target.dataset.t && toggle(e.target));
  box.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset.t) { e.preventDefault(); toggle(e.target); } });
}
const avatarHTML = name => `<div class="pf-avatar" aria-hidden="true">${esc(([...(name || "?")][0] || "?").toUpperCase())}</div>`;
function drawMyHead() {
  const mine = posts.filter(p => p.ownerId === user.uid);
  $("#pfHead").innerHTML = `<div class="pf-banner"></div><div class="pf-top">${avatarHTML(profile.name)}</div>
    <h2 class="pf-name">${esc(profile.name || "名前未設定")}</h2>${profile.status ? `<span class="st-badge">● ${esc(profile.status)}</span>` : ""}
    <div class="pf-counts"><span><b>${lists.following.length}</b> フォロー中</span><span><b>${mine.length}</b> 募集</span></div>`;
}
$("#btnProfile").onclick = () => {
  $("#pName").value = profile.name || ""; $("#pUid").value = profile.uid || ""; $("#pServer").value = profile.server || "";
  $("#pChar").value = profile.char || ""; $("#pBio").value = profile.bio || ""; $("#pStatus").value = profile.status || "";
  $("#pX").value = profile.xId || ""; $("#pDiscord").value = profile.discordId || "";
  pTimes.clear(); (profile.activeTimes || []).forEach(t => pTimes.add(t)); syncChips($("#pTimes"), pTimes);
  pTagSet.clear(); (profile.profileTags || []).forEach(t => pTagSet.add(t)); syncChips($("#pTags"), pTagSet);
  drawMyHead(); $("#dlgProfile").showModal();
};
$("#profileForm").onsubmit = async e => {
  e.preventDefault();
  const x = $("#pX").value.trim().replace(/^@/, "");
  if (x && !/^[A-Za-z0-9_]{1,15}$/.test(x)) { toast("X IDは英数字とアンダースコア（15文字以内）で入力してください"); return; }
  const p = { name: $("#pName").value.trim(), uid: $("#pUid").value.trim(), server: $("#pServer").value, char: $("#pChar").value.trim(), bio: $("#pBio").value.trim(),
    status: $("#pStatus").value, activeTimes: [...pTimes], profileTags: [...pTagSet], xId: x, discordId: $("#pDiscord").value.trim() };
  const bad = badText([p.name, p.char, p.bio, p.discordId].join(" ")); if (bad) { toast(bad); return; }
  try {
    await setDoc(doc(db, "users", user.uid), { ...p, updatedAt: serverTimestamp() }, { merge: true });
    profile = { ...profile, ...p }; ucache.delete(user.uid); $("#userLabel").textContent = p.name || user.email; $("#hdrStatus").value = p.status;
    $("#dlgProfile").close(); toast("プロフィールを保存しました"); render();
  }
  catch { toast("保存に失敗しました"); }
};
$("#hdrStatus").onchange = async () => {
  const s = $("#hdrStatus").value;
  try { await setDoc(doc(db, "users", user.uid), { status: s, updatedAt: serverTimestamp() }, { merge: true }); profile.status = s; render(); toast("ステータスを更新しました"); }
  catch { toast("更新できませんでした"); }
};
async function toggleList(key, val, labels) {
  if (!user) { toast("ログインが必要です"); return; }
  const on = lists[key].includes(val);
  lists[key] = on ? lists[key].filter(x => x !== val) : [...lists[key], val];
  try { await setDoc(doc(db, "lists", user.uid), { [key]: on ? arrayRemove(val) : arrayUnion(val) }, { merge: true }); if (key === "following") setDoc(doc(db, "users", user.uid), { followingCount: lists.following.length }, { merge: true }).catch(() => {}); toast(labels[on ? 1 : 0]); }
  catch { lists[key] = on ? [...lists[key], val] : lists[key].filter(x => x !== val); toast("更新できませんでした"); }
  render();
}
const toggleFollow = uid => toggleList("following", uid, ["フォローしました", "フォローを解除しました"]);
const toggleBlock = uid => toggleList("blocked", uid, ["ブロックしました（この人の募集とコメントを非表示にします）", "ブロックを解除しました"]);
const toggleBm = id => toggleList("bookmarks", id, ["ブックマークしました", "ブックマークを外しました"]);

// ---------- 投稿・編集 ----------
function openPost(p) {
  editingId = p?.id || null;
  $("#postTitleH").textContent = p ? "募集を編集" : "募集を投稿"; $("#postSubmit").textContent = p ? "変更を保存" : "投稿する"; $("#postErr").textContent = "";
  document.querySelector(`[name=kind][value=${p?.kind || "friend"}]`).checked = true; $("#guildFields").hidden = (p?.kind || "friend") !== "guild";
  $("#tTitle").value = p?.title || ""; $("#tName").value = p?.name ?? (profile.name || ""); $("#tUid").value = p?.gameUid ?? (profile.uid || "");
  $("#tServer").value = p?.server || profile.server || SERVERS[0]; $("#tTime").value = p?.time || TIMES[0]; $("#tContact").value = p?.contact || ""; $("#tBody").value = p?.body || "";
  $("#tMembers").value = p?.members ?? ""; $("#tCapacity").value = p?.capacity ?? ""; $("#tJoin").value = p?.joinType || JOIN_TYPES[0]; $("#tPolicy").value = p?.policy || POLICIES[0];
  fillExpire(p); tTags.clear(); (p?.tags || []).forEach(t => tTags.add(t)); syncChips($("#tTags"), tTags); $("#dlgPost").showModal();
}
$("#btnNew").onclick = () => {
  if (banBlock()) return;
  const wait = POST_COOLDOWN_MS - (Date.now() - Number(localStorage.getItem("nte_last_post") || 0));
  if (wait > 0) { toast(`連続投稿は制限しています。あと${Math.ceil(wait / 1000)}秒お待ちください`); return; }
  openPost(null);
};
$("#postForm").onsubmit = async e => {
  e.preventDefault();
  if (banBlock()) return;
  const kind = document.querySelector("[name=kind]:checked").value, g = kind === "guild";
  const data = {
    kind, title: $("#tTitle").value.trim(), name: $("#tName").value.trim(), gameUid: $("#tUid").value.trim(), server: $("#tServer").value,
    tags: [...tTags], time: $("#tTime").value, contact: $("#tContact").value.trim(), body: $("#tBody").value.trim(),
    members: g ? Number($("#tMembers").value || 0) : null, capacity: g ? Number($("#tCapacity").value || 0) : null,
    joinType: g ? $("#tJoin").value : null, policy: g ? $("#tPolicy").value : null,
    ...expireFields()
  };
  const bad = badText([data.title, data.name, data.contact, data.body].join(" ")); if (bad) { $("#postErr").textContent = bad + "。内容を修正してください。"; return; }
  if (g && (data.capacity < 1 || data.members > data.capacity)) { $("#postErr").textContent = "定員は1以上にし、現在の人数は定員以下にしてください。"; return; }
  try {
    if (editingId) { await updateDoc(doc(db, "posts", editingId), { ...data, updatedAt: serverTimestamp() }); $("#dlgPost").close(); toast("募集を更新しました"); loadPosts(); }
    else {
      await addDoc(collection(db, "posts"), { ...data, status: "open", commentCount: 0, reactionCount: 0, ownerId: user.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      localStorage.setItem("nte_last_post", String(Date.now())); lastPost = data; loadPosts(); $("#dlgPost").close(); $("#dlgDone").showModal();
    }
  } catch { $("#postErr").textContent = "保存に失敗しました。ログイン状態を確認してください。"; }
};
function shareURL(p) {
  const text = `【NTE ${KIND[p.kind]}】${p.title}\nUID: ${p.gameUid}\n${(p.tags || []).join(" ")}`;
  return "https://twitter.com/intent/tweet?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(siteUrl());
}
$("#doneShare").onclick = () => lastPost && window.open(shareURL(lastPost), "_blank", "noopener");

// ---------- 一覧 ----------
async function loadPosts() {
  try { const s = await getDocs(query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(FETCH_LIMIT))); posts = s.docs.map(d => ({ id: d.id, ...d.data() })); }
  catch { toast("募集を読み込めませんでした。Firestoreのルールを確認してください。"); }
  loaded = true; render(); await openPending();
}
$("#btnRefresh").onclick = async () => {
  const b = $("#btnRefresh"); b.disabled = true; ucache.clear(); await loadPosts(); toast("最新の投稿を読み込みました"); setTimeout(() => b.disabled = false, 5000);
};
loadPosts();

const visible = () => posts.filter(p => !lists.blocked.includes(p.ownerId));
function drawStats() {
  const open = visible().filter(p => p.status !== "closed" && !isExpired(p)), cnt = {};
  open.forEach(p => (p.tags || []).forEach(t => cnt[t] = (cnt[t] || 0) + 1));
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 3);
  $("#stats").innerHTML = `<span>募集中 <b>${open.length}</b>件</span><span>フレンド <b>${open.filter(p => p.kind === "friend").length}</b></span><span class="g">ギルド <b>${open.filter(p => p.kind === "guild").length}</b></span>
    <span>人気タグ: ${top.length ? top.map(([t, n]) => `${esc(t)}(${n})`).join("　") : "まだありません"}</span>`;
}
function render() {
  drawStats(); $("#tabBm").textContent = `ブックマーク (${lists.bookmarks.length})`;
  if (!loaded) { $("#list").innerHTML = '<div class="skel"></div>'.repeat(6); $("#count").textContent = "読み込み中…"; $("#pager").innerHTML = ""; return; }
  const kw = q.toLowerCase(), me = user?.uid;
  const rows = visible().filter(p =>
    (type === "all" || (type === "mine" ? p.ownerId === me : type === "follow" ? lists.following.includes(p.ownerId) : type === "bookmark" ? lists.bookmarks.includes(p.id) : p.kind === type)) &&
    (!fOpen || (p.status !== "closed" && !isExpired(p))) && (!fTime || p.time === fTime) && (!fServer || p.server === fServer) &&
    [...fTags].every(t => (p.tags || []).includes(t)) && (!kw || [p.title, p.body, p.gameUid, p.name].some(v => (v || "").toLowerCase().includes(kw))));
  rows.sort((a, b) => fSort === "old" ? ms(a.createdAt) - ms(b.createdAt) : fSort === "upd" ? ms(b.updatedAt) - ms(a.updatedAt) : ms(b.createdAt) - ms(a.createdAt));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE)); page = Math.min(page, pages);
  $("#count").textContent = `${rows.length}件の募集`;
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  $("#list").innerHTML = rows.length ? pageRows.map(card).join("") : emptyHTML(); prefetchProfiles(pageRows.map(p => p.ownerId));
  $("#pager").innerHTML = pages > 1 ? `<button class="btn" data-pg="${page - 1}" ${page <= 1 ? "disabled" : ""}>前へ</button><span class="muted">${page} / ${pages}</span><button class="btn" data-pg="${page + 1}" ${page >= pages ? "disabled" : ""}>次へ</button>` : "";
}
function emptyHTML() {
  const msg = type === "follow" ? "フォロー中のプレイヤーの募集はまだありません。" : type === "bookmark" ? "ブックマークした募集はまだありません。" : "条件に合う募集が見つかりませんでした。";
  return `<div class="empty"><svg class="ill" viewBox="0 0 120 90" aria-hidden="true"><circle cx="60" cy="45" r="34" fill="none" stroke="#35e6ff" stroke-opacity=".5" stroke-width="2"/><circle cx="60" cy="45" r="20" fill="none" stroke="#35e6ff" stroke-opacity=".35" stroke-width="2"/><path d="M60 45 L88 28" stroke="#ff3d8b" stroke-width="2"/><circle cx="60" cy="45" r="3" fill="#35e6ff"/><path d="M96 70l8 8m0-8l-8 8" stroke="#8a92ad" stroke-width="2"/></svg>
    <p>${msg}</p><p class="muted">キーワードを短くする、タグを減らす、「募集中のみ」を外すと見つかりやすくなります。</p>
    <button class="btn primary" data-reset>検索条件をすべてリセット</button></div>`;
}
const bumpLeft = p => Math.max(0, BUMP_INTERVAL_MS - (Date.now() - (p.bumpedAt?.toMillis?.() ?? 0)));
const leftTxt = l => `${Math.floor(l / 3600000)}時間${Math.ceil((l % 3600000) / 60000)}分`;
const bumpLabel = p => { const l = bumpLeft(p); return l > 0 ? `再浮上まで ${leftTxt(l)}` : "更新（再浮上）"; };
setInterval(() => document.querySelectorAll("[data-bump]").forEach(b => { const p = posts.find(x => x.id === b.dataset.bump); if (p) b.textContent = bumpLabel(p); }), 30000);

function card(p) {
  const mine = user && p.ownerId === user.uid, closed = p.status === "closed", g = p.kind === "guild", expired = isExpired(p);
  const stale = Date.now() - ms(p.updatedAt || p.createdAt) > STALE_DAYS * 86400000;
  const bm = lists.bookmarks.includes(p.id);
  const acts = `<button class="btn" data-detail="${p.id}">詳細・コメント</button>` + (user ? `<button class="btn ${bm ? "on" : ""}" data-bm="${p.id}">${bm ? "★ 保存済み" : "☆ 気になる"}</button>` : "") + `<button class="btn" data-share="${p.id}">Xでポスト</button><button class="btn" data-link="${p.id}">個別リンクをコピー</button>` +
    (mine ? `<button class="btn" data-edit="${p.id}">編集</button><button class="btn" data-repost="${p.id}">コピーして再募集</button><button class="btn" data-bump="${p.id}">${bumpLabel(p)}</button><button class="btn" data-toggle="${p.id}">${closed ? "募集を再開" : "募集を締め切る"}</button><button class="btn danger" data-del="${p.id}">削除</button>`
      : (user ? (reported.has(p.id) ? '<button class="btn" disabled>通報済み</button>' : `<button class="btn" data-report="${p.id}">通報</button>`) : "") + (isAdmin() ? `<button class="btn danger" data-del="${p.id}">削除(管理者)</button>` : ""));
  return `<article class="card ${esc(p.kind)} ${closed || expired ? "closed" : ""}">
    <span class="badge">${KIND[p.kind] || ""}</span>${closed ? '<span class="status">募集終了</span>' : expired ? '<span class="status">期限切れ</span>' : ""}${g && p.capacity > 0 && p.members >= p.capacity ? '<span class="warn-badge">満員目安</span>' : ""}${stale && !closed ? '<span class="warn-badge">更新から2週間経過</span>' : ""}
    <h3>${esc(p.title)}</h3>
    <div class="meta"><button class="name-btn" data-user="${esc(p.ownerId)}">${esc(p.name)}</button>${statusBadge(p.ownerId)}<span>サーバー: ${esc(p.server)}</span><span>時間帯: ${esc(p.time)}</span></div>
    ${g ? `<div class="meta"><span>人数: ${esc(p.members)}/${esc(p.capacity)}人</span><span>加入: ${esc(p.joinType)}</span><span>方針: ${esc(p.policy)}</span></div>` : ""}
    <div class="uid"><span>UID ${esc(p.gameUid)}</span><button class="btn" data-copy="${esc(p.gameUid)}">UIDをコピー</button></div>
    <div class="chips">${(p.tags || []).map(t => `<span class="chip static">${esc(t)}</span>`).join("")}</div>
    <p class="body">${esc(p.body)}</p>
    <div class="meta"><span>💬 ${Math.max(0, p.commentCount || 0)}</span><span>👍 ${Math.max(0, p.reactionCount || 0)}</span></div>
    <div class="foot"><span>${p.contact ? "連絡先: " + esc(p.contact) : ""}</span><span>${fmt(p.updatedAt || p.createdAt)}</span></div>
    <div class="card-actions">${acts}</div>
  </article>`;
}
$("#pager").onclick = e => { const n = Number(e.target.dataset.pg); if (n) { page = n; render(); scrollTo({ top: 0, behavior: "smooth" }); } };
$("#list").onclick = async e => {
  const d = e.target.dataset, find = id => posts.find(p => p.id === id);
  if (d.reset !== undefined) resetAll();
  if (d.copy) { await copy(d.copy); toast("UIDをコピーしました！"); }
  if (d.detail) openDetail(d.detail);
  if (d.user) openUser(d.user);
  if (d.link) { await copy(siteUrl() + "?post=" + d.link); toast("個別リンクをコピーしました"); }
  if (d.bm) toggleBm(d.bm);
  if (d.share) window.open(shareURL(find(d.share)), "_blank", "noopener");
  if (d.edit && !banBlock()) openPost(find(d.edit));
  if (d.repost && !banBlock()) {
    const wait = POST_COOLDOWN_MS - (Date.now() - Number(localStorage.getItem("nte_last_post") || 0));
    if (wait > 0) { toast(`連続投稿は制限しています。あと${Math.ceil(wait / 1000)}秒お待ちください`); return; }
    openPost({ ...find(d.repost), id: null }); $("#postTitleH").textContent = "募集を再投稿"; $("#postSubmit").textContent = "投稿する";
  }
  if (d.bump) {
    const p = find(d.bump), l = bumpLeft(p);
    if (l > 0) { toast(`再浮上はあと${leftTxt(l)}後に実行できます`); return; }
    try { await updateDoc(doc(db, "posts", p.id), { updatedAt: serverTimestamp(), bumpedAt: serverTimestamp(), ...(p.expireKind ? { expiresAt: calcExpire(p.expireKind) } : {}) }); toast("募集を再浮上しました"); await loadPosts(); } catch { toast("更新できませんでした"); }
  }
  if (d.toggle) {
    const p = find(d.toggle), next = p.status === "closed" ? "open" : "closed";
    try { await updateDoc(doc(db, "posts", p.id), { status: next, updatedAt: serverTimestamp(), ...(next === "open" && p.expireKind ? { expiresAt: calcExpire(p.expireKind) } : {}) }); toast(next === "closed" ? "募集を締め切りました" : "募集を再開しました"); await loadPosts(); } catch { toast("更新できませんでした"); }
  }
  if (d.del && confirm("この募集を削除しますか？ 元に戻せません。")) { try { await deleteDoc(doc(db, "posts", d.del)); toast("募集を削除しました"); await loadPosts(); } catch { toast("削除できませんでした"); } }
  if (d.report) { reportingId = d.report; $("#rNote").value = ""; $("#dlgReport").showModal(); }
};

// ---------- 詳細・リアクション・コメント ----------
function openDetail(id) {
  detail = { id, comments: [], reacts: [] }; unsubC?.(); unsubR?.();
  unsubC = onSnapshot(query(collection(db, "posts", id, "comments"), orderBy("createdAt", "asc"), limit(100)), s => { detail.comments = s.docs.map(d => ({ id: d.id, ...d.data() })); drawDetail(); }, () => {});
  unsubR = onSnapshot(collection(db, "posts", id, "reactions"), s => { detail.reacts = s.docs.map(d => d.data()); drawDetail(); }, () => {});
  $("#cForm").hidden = !user; $("#cLogin").hidden = !!user; $("#cText").value = ""; drawDetail(); $("#dlgDetail").showModal();
}
$("#dlgDetail").addEventListener("close", () => { unsubC?.(); unsubR?.(); detail = null; });
function drawDetail() {
  if (!detail) return; const p = posts.find(x => x.id === detail.id);
  if (!p) { $("#detHead").innerHTML = '<p class="muted">この募集は削除されました。</p>'; return; }
  const mine = detail.reacts.find(r => r.uid === user?.uid)?.type, cm = detail.comments.filter(c => !lists.blocked.includes(c.uid));
  $("#detHead").innerHTML = `<h2>${esc(p.title)}</h2><p class="body">${esc(p.body)}</p>
    <div class="react">${Object.entries(REACT).map(([k, v]) => `<button class="btn ${mine === k ? "on" : ""}" data-react="${k}">${v} ${detail.reacts.filter(r => r.type === k).length}</button>`).join("")}</div>
    <h3>コメント (${cm.length})</h3><div class="plain-list">${cm.length ? cm.map(c => `<div class="cm"><div class="muted"><span>${esc(c.name)} ${c.uid === p.ownerId ? '<span class="own-badge">投稿主</span>' : ""}${c.checkedByOwner ? '<span class="chk-badge">✓ 投稿主確認済み</span>' : ""} ・ ${fmt(c.createdAt)}</span><span>${user && p.ownerId === user.uid && c.uid !== p.ownerId ? `<button class="chk-btn" data-ccheck="${c.id}">${c.checkedByOwner ? "確認を解除" : "確認済みにする"}</button>` : ""}${user && (c.uid === user.uid || p.ownerId === user.uid || isAdmin()) ? `<button data-cdel="${c.id}">削除</button>` : ""}</span></div>${esc(c.text)}</div>`).join("") : '<p class="muted">まだコメントはありません。</p>'}</div>`;
}
$("#detHead").onclick = async e => {
  const d = e.target.dataset; if (!detail) return; const p = posts.find(x => x.id === detail.id);
  if (d.react) {
    if (!user) { toast("ログインが必要です"); return; }
    const ref = doc(db, "posts", detail.id, "reactions", user.uid), cur = detail.reacts.find(r => r.uid === user.uid)?.type;
    try {
      if (cur === d.react) { await deleteDoc(ref); await bumpCount(p.id, "reactionCount", -1); }
      else { await setDoc(ref, { uid: user.uid, type: d.react, createdAt: serverTimestamp() }); if (!cur) await bumpCount(p.id, "reactionCount", 1); notify(p.ownerId, `「${p.title}」に「${REACT[d.react]}」のリアクションが届きました（${myName()}さん）`); }
    } catch { toast("操作できませんでした"); }
  }
  if (d.ccheck) {
    const c = detail.comments.find(x => x.id === d.ccheck);
    try { await updateDoc(doc(db, "posts", detail.id, "comments", c.id), { checkedByOwner: !c.checkedByOwner }); if (!c.checkedByOwner) notify(c.uid, `「${p.title}」の投稿主があなたのコメントを確認しました`); }
    catch { toast("更新できませんでした"); }
  }
  if (d.cdel) { try { await deleteDoc(doc(db, "posts", detail.id, "comments", d.cdel)); await bumpCount(detail.id, "commentCount", -1); } catch { toast("削除できませんでした"); } }
};
$("#cForm").onsubmit = async e => {
  e.preventDefault();
  if (banBlock()) return; const text = $("#cText").value.trim(), p = posts.find(x => x.id === detail?.id); if (!p || !text) return;
  const bad = badText(text); if (bad) { toast(bad); return; }
  try { await addDoc(collection(db, "posts", p.id, "comments"), { uid: user.uid, name: myName(), text, createdAt: serverTimestamp() }); await bumpCount(p.id, "commentCount", 1); $("#cText").value = ""; notify(p.ownerId, `「${p.title}」に${myName()}さんからコメントが届きました`); }
  catch { toast("コメントできませんでした"); }
};

// ---------- 公開プロフィール ----------
async function openUser(uid) {
  $("#userBody").innerHTML = '<p class="muted">読み込み中…</p>'; $("#dlgUser").showModal();
  try {
    const [u, ps] = await Promise.all([getDoc(doc(db, "users", uid)), getDocs(query(collection(db, "posts"), where("ownerId", "==", uid), limit(30)))]);
    const pf = u.exists() ? u.data() : {}; ucache.set(uid, pf);
    const hist = ps.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.createdAt) - ms(a.createdAt)), self = user?.uid === uid;
    const openN = hist.filter(p => p.status !== "closed" && !isExpired(p)).length, chipsOf = a => (a || []).map(t => `<span class="chip static">${esc(t)}</span>`).join("");
    const xl = /^[A-Za-z0-9_]{1,15}$/.test(pf.xId || "") ? `<a href="https://x.com/${esc(pf.xId)}" target="_blank" rel="noopener noreferrer">𝕏 @${esc(pf.xId)}</a>` : "";
    $("#userBody").innerHTML = `<div class="pf-banner"></div>
      <div class="pf-top">${avatarHTML(pf.name)}<div class="row">${user && !self ? `<button class="btn" data-ufollow="${esc(uid)}">${lists.following.includes(uid) ? "フォロー解除" : "フォローする"}</button><button class="btn danger" data-ublock="${esc(uid)}">${lists.blocked.includes(uid) ? "ブロック解除" : "ブロックする"}</button>` : ""}</div></div>
      <h2 class="pf-name">${esc(pf.name || "名前未設定")}</h2>${pf.status ? `<span class="st-badge">● ${esc(pf.status)}</span>` : ""}
      <p class="pf-bio">${esc(pf.bio || "自己紹介はまだありません。")}</p>
      <div class="pf-counts"><span><b>${self ? lists.following.length : pf.followingCount || 0}</b> フォロー中</span><span><b>${hist.length}</b> 募集</span><span><b>${openN}</b> 募集中</span></div>
      <div class="pf-tabs"><button class="tab active" data-ptab="about">プロフィール</button><button class="tab" data-ptab="posts">過去の募集 (${hist.length})</button></div>
      <div id="pfAbout">
        ${pf.uid ? `<div class="uid"><span>UID ${esc(pf.uid)}</span><button class="btn" data-ucopy="${esc(pf.uid)}">UIDをコピー</button></div>` : ""}
        <div class="meta" style="margin:8px 0"><span>サーバー: ${esc(pf.server || "未設定")}</span><span>推しキャラ: ${esc(pf.char || "未設定")}</span></div>
        ${pf.activeTimes?.length ? `<p class="muted">活動時間帯</p><div class="chips">${chipsOf(pf.activeTimes)}</div>` : ""}
        ${pf.profileTags?.length ? `<p class="muted">プレイスタイル・好きなタグ</p><div class="chips">${chipsOf(pf.profileTags)}</div>` : ""}
        ${xl || pf.discordId ? `<div class="meta" style="margin-top:10px">${xl}${pf.discordId ? `<span>Discord: ${esc(pf.discordId)}</span>` : ""}</div>` : ""}
      </div>
      <div id="pfPosts" class="plain-list" hidden>${hist.length ? hist.map(p => `<div class="item"><b>${esc(p.title)}</b><br><span class="muted">${KIND[p.kind] || ""} ・ ${fmt(p.createdAt)}${p.status === "closed" ? " ・ 募集終了" : isExpired(p) ? " ・ 期限切れ" : ""}</span></div>`).join("") : '<p class="muted">募集履歴はありません。</p>'}</div>`;
  } catch { $("#userBody").innerHTML = '<p class="muted">プロフィールを読み込めませんでした。</p>'; }
}
$("#userBody").onclick = async e => {
  const d = e.target.dataset;
  if (d.ptab) { $("#pfAbout").hidden = d.ptab !== "about"; $("#pfPosts").hidden = d.ptab !== "posts"; e.currentTarget.querySelectorAll("[data-ptab]").forEach(b => b.classList.toggle("active", b === e.target)); }
  if (d.ucopy) { await copy(d.ucopy); toast("UIDをコピーしました！"); }
  if (d.ufollow) { await toggleFollow(d.ufollow); e.target.textContent = lists.following.includes(d.ufollow) ? "フォロー解除" : "フォローする"; }
  if (d.ublock) { await toggleBlock(d.ublock); e.target.textContent = lists.blocked.includes(d.ublock) ? "ブロック解除" : "ブロックする"; }
};

// ---------- 設定（ブロック管理・退会） ----------
$("#btnSettings").onclick = async () => {
  $("#delErr").textContent = ""; $("#delForm").reset(); $("#dlgSettings").showModal(); drawBlocks();
};
async function drawBlocks() {
  const box = $("#blockList");
  if (!lists.blocked.length) { box.innerHTML = '<p class="muted">ブロック中のユーザーはいません。</p>'; return; }
  const names = await Promise.all(lists.blocked.map(async id => { try { return (await getDoc(doc(db, "users", id))).data()?.name || id.slice(0, 8) + "…"; } catch { return id.slice(0, 8) + "…"; } }));
  box.innerHTML = lists.blocked.map((id, i) => `<div class="item"><b>${esc(names[i])}</b><div class="row"><button class="btn" data-unblock="${esc(id)}">ブロック解除</button></div></div>`).join("");
}
$("#blockList").onclick = async e => { if (e.target.dataset.unblock) { await toggleBlock(e.target.dataset.unblock); drawBlocks(); } };
$("#delForm").onsubmit = async e => {
  e.preventDefault();
  if (!$("#dAgree").checked) { $("#delErr").textContent = "確認のチェックボックスにチェックしてください"; return; }
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, $("#dPass").value));
  } catch (err) { $("#delErr").textContent = AUTH_ERR[err.code] || `再認証に失敗しました: ${err.code}`; return; }
  try {
    const uid = user.uid, mine = await getDocs(query(collection(db, "posts"), where("ownerId", "==", uid)));
    for (const p of mine.docs) {
      for (const sub of ["comments", "reactions"]) { const s = await getDocs(collection(p.ref, sub)); await Promise.all(s.docs.map(d => deleteDoc(d.ref))); }
      await deleteDoc(p.ref);
    }
    await Promise.all([deleteDoc(doc(db, "users", uid)), deleteDoc(doc(db, "lists", uid))]);
    await deleteUser(user);
    $("#dlgSettings").close(); toast("アカウントを削除しました");
  } catch (err) { $("#delErr").textContent = `削除に失敗しました（${err.code || "権限エラー"}）。もう一度ログインしてお試しください。`; }
};

// ---------- 通報・通知・管理者 ----------
$("#reportForm").onsubmit = async e => {
  e.preventDefault(); const p = posts.find(x => x.id === reportingId); if (!p) return;
  try {
    await setDoc(doc(db, "reports", `${p.id}_${user.uid}`), { postId: p.id, postTitle: p.title, postOwner: p.ownerId, reporter: user.uid, reason: $("#rReason").value, note: $("#rNote").value.trim(), createdAt: serverTimestamp() });
    notify(p.ownerId, `あなたの募集「${p.title}」が通報されました。内容を見直してください。`); reported.add(p.id); try { localStorage.setItem("nte_reported_" + user.uid, JSON.stringify([...reported])); } catch {} render(); $("#dlgReport").close(); toast("通報を受け付けました");
  } catch { toast("通報できませんでした（同じ募集には1回のみ通報できます）"); }
};
function drawBell() {
  const n = notes.filter(x => !x.read).length; $("#bellCount").hidden = !n; $("#bellCount").textContent = n;
  $("#bellList").innerHTML = notes.length ? notes.map(x => `<div class="item ${x.read ? "" : "unread"}">${esc(x.text)}<br><span class="muted">${fmt(x.createdAt)}</span></div>`).join("") : '<p class="muted">通知はありません。</p>';
}
$("#btnBell").onclick = () => $("#dlgBell").showModal();
$("#bellRead").onclick = async () => { try { await Promise.all(notes.filter(x => !x.read).map(x => updateDoc(doc(db, "notifications", x.id), { read: true }))); } catch { toast("更新できませんでした"); } };
function drawAdmin() {
  $("#adminList").innerHTML = reports.length ? reports.map(r => `<div class="item"><b>${esc(r.postTitle)}</b><br>理由: ${esc(r.reason)}${r.note ? " / " + esc(r.note) : ""}<br><span class="muted">${fmt(r.createdAt)}${posts.some(p => p.id === r.postId) ? "" : " ・投稿は削除済み"}</span>
    <div class="row"><button class="btn danger" data-adel="${esc(r.postId)}">投稿を削除</button><button class="btn" data-adismiss="${esc(r.id)}">通報を解決済みにする</button><button class="btn danger" data-aban="${esc(r.postOwner)}">投稿者をBANする</button><button class="btn" data-aunban="${esc(r.postOwner)}">BAN解除</button></div></div>`).join("") : '<p class="muted">通報はありません。</p>';
}
$("#btnAdmin").onclick = () => { drawAdmin(); $("#dlgAdmin").showModal(); };
$("#adminList").onclick = async e => {
  const d = e.target.dataset;
  try {
    if (d.adel && confirm("この投稿を削除しますか？")) { await deleteDoc(doc(db, "posts", d.adel)); toast("投稿を削除しました"); await loadPosts(); }
    if (d.aban && confirm("この投稿者をBAN（利用停止）しますか？")) { await setDoc(doc(db, "banned", d.aban), { by: user.uid, createdAt: serverTimestamp() }); toast("投稿者をBANしました"); }
    if (d.aunban) { await deleteDoc(doc(db, "banned", d.aunban)); toast("BANを解除しました"); }
    if (d.adismiss) { await deleteDoc(doc(db, "reports", d.adismiss)); toast("通報を解決済みにしました"); }
  } catch { toast("操作できませんでした"); }
};

// ---------- 追加機能：件数・BAN・URL検査・通報済み・お知らせ・FAQ ----------
async function bumpCount(id, field, n) {
  try {
    await updateDoc(doc(db, "posts", id), { [field]: increment(n) });
    const p = posts.find(x => x.id === id); if (p) { p[field] = Math.max(0, (p[field] || 0) + n); render(); }
  } catch {}
}
function banBlock() { if (banned) { toast("利用停止中のため、投稿・編集・コメントはできません"); return true; } return false; }
function loadReported() {
  try { reported = new Set(JSON.parse(localStorage.getItem("nte_reported_" + (user?.uid || "")) || "[]")); } catch { reported = new Set(); }
}
function badUrl(text) {
  if (BAD_URL_PATTERNS.some(re => re.test(text))) return true;
  const urls = text.match(/(?:https?:\/\/|www\.)[^\s]+/gi) || [];
  return urls.some(u => {
    try { const h = new URL(u.startsWith("www.") ? "https://" + u : u).hostname.toLowerCase().replace(/^www\./, ""); return !ALLOWED_URL_HOSTS.some(a => h === a || h.endsWith("." + a)); }
    catch { return true; }
  });
}
function badText(text) { return hasNg(text) ? "使用できない表現が含まれています" : badUrl(text) ? "許可されていないURLが含まれています（短縮URL・外部リンクは使用できません）" : ""; }

(function notice() {
  const KEY = "nte_notice_closed";
  let closed = ""; try { closed = localStorage.getItem(KEY) || ""; } catch {}
  if (SITE_NOTICE?.text && closed !== SITE_NOTICE.id) { $("#noticeText").textContent = SITE_NOTICE.text; $("#notice").hidden = false; }
  $("#noticeClose").onclick = () => { try { localStorage.setItem(KEY, SITE_NOTICE.id); } catch {} $("#notice").hidden = true; };
})();
$("#btnFaq").onclick = () => $("#dlgFaq").showModal();

// ---------- 追加機能：定型文・ステータス・期限・個別リンク ----------
$("#quickCm").innerHTML = QUICK_COMMENTS.map((t, i) => `<button type="button" class="btn" data-qi="${i}">${esc(t)}</button>`).join("");
$("#quickCm").onclick = e => {
  const i = e.target.dataset.qi; if (i === undefined) return;
  const t = $("#cText"), add = QUICK_COMMENTS[i];
  t.value = (t.value ? t.value + (/\s$/.test(t.value) ? "" : " ") + add : add).slice(0, t.maxLength);
  t.focus(); t.setSelectionRange(t.value.length, t.value.length);
};
const ucache = new Map();
function statusBadge(uid) {
  const s = uid === user?.uid ? profile.status : ucache.get(uid)?.status;
  return s ? `<span class="st-badge">● ${esc(s)}</span>` : "";
}
async function prefetchProfiles(uids) {
  const need = [...new Set(uids)].filter(u => u && u !== user?.uid && !ucache.has(u)); if (!need.length) return;
  await Promise.all(need.map(async u => { try { ucache.set(u, (await getDoc(doc(db, "users", u))).data() || {}); } catch { ucache.set(u, {}); } }));
  render();
}
function isExpired(p) { return !!p.expiresAt && p.status !== "closed" && Number(p.expiresAt) < Date.now(); }
function calcExpire(kind) {
  if (!kind || kind === "0") return null;
  if (kind === "today") { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); }
  return Date.now() + Number(kind) * 86400000;
}
function fillExpire(p) {
  const keep = !!(p?.id && p.expiresAt);
  $("#tExpire").innerHTML = (keep ? `<option value="keep">現在の期限を維持（${new Date(Number(p.expiresAt)).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}）</option>` : "") + EXPIRE_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  $("#tExpire").value = keep ? "keep" : (p?.expireKind || "0");
}
function expireFields() {
  const v = $("#tExpire").value;
  if (v === "keep") { const old = posts.find(x => x.id === editingId); return { expireKind: old?.expireKind || null, expiresAt: old?.expiresAt ?? null }; }
  return { expireKind: v === "0" ? null : v, expiresAt: calcExpire(v) };
}
async function openPending() {
  if (!pendingPost) return; const id = pendingPost; pendingPost = "";
  if (!posts.some(x => x.id === id)) { try { const s = await getDoc(doc(db, "posts", id)); if (s.exists()) { posts.push({ id, ...s.data() }); render(); } } catch {} }
  if (posts.some(x => x.id === id)) openDetail(id); else toast("指定された募集は見つかりませんでした（削除された可能性があります）");
}
