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
