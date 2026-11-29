import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyBTSTZ2Hd8HnpjuLXlptLBxkRI6pTK9c-s",
  authDomain: "everness-330e4.firebaseapp.com",
  projectId: "everness-330e4",
  storageBucket: "everness-330e4.firebasestorage.app",
  messagingSenderId: "718251185481",
  appId: "1:718251185481:web:6571b031529d545063f698",
  measurementId: "G-QY4HT004GZ"
};
// 管理者UID（Firebase Authentication の「ユーザー」画面でUIDを確認して書き換えてください）
export const ADMIN_UIDS = ["qgDsYmxtJfbM18L6yIrTgMyEs5E3"];

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});

export const TAGS = ["#まったり探索","#車カスタム","#物件巡り","#高難易度攻略","#ボイスチャット可","#初心者歓迎","#ガチ勢"];
export const TIMES = ["朝","昼","夕方","夜","深夜","休日中心"];
export const SERVERS = ["Asia","JP","NA","EU","Global"];
export const REPORT_REASONS = ["スパム・宣伝","誹謗中傷・暴言","個人情報の掲載","詐欺・不正行為の疑い","その他"];
export const PAGE_SIZE = 12;               // 1ページの表示件数
export const FETCH_LIMIT = 300;            // リアルタイム取得する最新件数
export const POST_COOLDOWN_MS = 60 * 1000; // 連続投稿の間隔制限
export const NG_WORDS = ["死ね","殺す","アカウント売","アカ売","RMT","リアルマネートレード","課金代行","出会い系","裏垢","http://bit.ly","line.me/ti"];
export const JOIN_TYPES = ["自由参加","承認制","要面接・Discord必須","ランク・戦力制限あり"];
export const POLICIES = ["VC必須","VCあり・聞き専可","VCなし・チャット中心","ノルマなし","週1ログイン必須"];
export const BUMP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 再浮上は24時間に1回
export const STALE_DAYS = 14;                        // 古い募集の注意表示までの日数

// 運営からのお知らせ（idを変えると、閉じたユーザーにも再表示されます）
export const SITE_NOTICE = { id: "notice-2026-11-29", text: "NTE 募集掲示板へようこそ！募集の投稿・コメントは、利用規約を守ってご利用ください。不具合や要望は「お問い合わせ」からお知らせください。" };
// 投稿・コメントで許可する外部リンクのドメイン（これ以外のURLはブロック）
export const ALLOWED_URL_HOSTS = ["discord.gg", "discord.com", "x.com", "twitter.com", "ofuse.me"];
// 短縮URL・外部勧誘リンクなどのパターン
export const BAD_URL_PATTERNS = [/bit\.ly/i, /tinyurl\.com/i, /\bt\.co\//i, /goo\.gl/i, /is\.gd/i, /ow\.ly/i, /cutt\.ly/i, /lin\.ee/i, /\bt\.me\//i, /line\.me\/ti/i, /line\.me\/r\/ti/i, /openchat/i];

// コメントのワンタップ定型文
export const QUICK_COMMENTS = ["フレンド申請送りました！", "まだ枠空いてますか？", "初心者ですがよろしくお願いします！", "時間帯合いそうなのでぜひ！"];
// 活動ステータス（未設定は空）
export const ACTIVITY_STATUSES = ["今すぐ遊べます", "今日はまったり中", "周回・攻略中", "VC歓迎"];
// 募集期限の選択肢（value: "0"=期限なし / "today"=今日中 / 数字=日数）
export const EXPIRE_OPTIONS = [["0", "期限なし"], ["today", "今日中"], ["3", "3日間"], ["7", "1週間"]];
