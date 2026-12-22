import { auth, db } from "./firebase.js";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp, collection, getDocs, addDoc, updateDoc, deleteDoc, query, where, arrayUnion, arrayRemove, onSnapshot } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const pages = {
  home: { title: "ホーム", eyebrow: "YOUR OVERVIEW" },
  schedule: { title: "スケジュール", eyebrow: "PLAN YOUR DAYS", description: "予定を整理して、自分や大切な人との時間を見通しよく管理します。", icon: "▦" },
  habits: { title: "習慣・目標", eyebrow: "BUILD YOUR ROUTINE", description: "毎日の小さな積み重ねと、少し先の目標を記録します。", icon: "◷" },
  money: { title: "お金管理", eyebrow: "UNDERSTAND YOUR MONEY", description: "収入・支出・貯金を記録して、お金の流れを把握します。", icon: "￥" },
  tasks: { title: "ToDo・タスク", eyebrow: "MAKE IT HAPPEN", description: "やることと期限を整理して、今日の行動につなげます。", icon: "✓" },
  settings: { title: "設定", eyebrow: "YOUR ACCOUNT", description: "プロフィールやアカウントに関する設定を管理します。", icon: "⚙" },
  search: { title: "検索", eyebrow: "FIND ANYTHING", description: "保存した情報をまとめて検索します。", icon: "⌕" },
  analytics: { title: "統計・分析", eyebrow: "YOUR LIFE INSIGHTS", description: "毎日の記録を振り返り、生活の変化を見える化します。", icon: "▥" },
  export: { title: "データ出力", eyebrow: "YOUR DATA, YOUR CONTROL", description: "大切な記録をCSVやJSONで保存できます。", icon: "⇩" },
  trash: { title: "ゴミ箱", eyebrow: "RECYCLE BIN", description: "削除したデータを復元できます。", icon: "▱" }
};
let isRegister = false;
let currentUser = null;
let authStateVersion = 0;
let profileData = { displayName: "", bio: "", avatar: "🙂", avatarImage: "" };
const THEME_KEY = "lify-theme";
let selectedAvatarImage = "";

let habitItems=[];
let habitDoneIds=new Set();
let goalItems=[];
let habitTab="habits";
let editingHabitId=null;
let editingGoalId=null;
let habitLoadToken=0;
let taskItems = [];
let taskFilter = "all";
let taskSearchQuery = "";
let taskCategoryFilter = "all";
let editingTaskId = null;
let taskLoadToken = 0;
let toastTimer;
let homePrefs={visible:["stats","events","tasks","habits","money","shortcuts"],order:["stats","events","tasks","habits","money","shortcuts"]};

function showToast(message) {
  const toast = $("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}
let networkBannerTimer=null;
function updateNetworkStatus(){
  let banner=$("networkStatusBanner");
  if(!banner){banner=document.createElement("div");banner.id="networkStatusBanner";banner.className="network-status-banner";banner.setAttribute("role","status");banner.setAttribute("aria-live","polite");document.body.prepend(banner);}
  if(!navigator.onLine){
    banner.innerHTML='<span>インターネットに接続されていません。保存や同期ができない場合があります。</span><button type="button" id="networkRetryButton">再接続を確認</button>';
    banner.classList.add("visible","offline");
    $("networkRetryButton")?.addEventListener("click",()=>{if(navigator.onLine){banner.classList.remove("visible","offline");showToast("通信が復旧しています。必要な画面を再読み込みしてください。");}else showToast("まだインターネットに接続されていません。");});
  }else{
    if(banner.classList.contains("offline")){banner.innerHTML='<span>インターネット接続が復旧しました。</span>';banner.classList.remove("offline");banner.classList.add("visible");clearTimeout(networkBannerTimer);networkBannerTimer=setTimeout(()=>banner.classList.remove("visible"),3500);}
    else banner.classList.remove("visible");
  }
}
window.addEventListener("online",updateNetworkStatus);
window.addEventListener("offline",updateNetworkStatus);
window.addEventListener("unhandledrejection",event=>{console.error("Unhandled async error:",event.reason);if(navigator.onLine)showToast("処理中に問題が発生しました。もう一度お試しください。");});
document.addEventListener("DOMContentLoaded",updateNetworkStatus);
updateNetworkStatus();
function showScreen(name) {
  $("loadingScreen").classList.toggle("hidden", name !== "loading");
  $("authScreen").classList.toggle("hidden", name !== "auth");
  $("appShell").classList.toggle("hidden", name !== "app");
}
function setAuthMode(register) {
  isRegister = register;
  $("authTitle").textContent = register ? "アカウントを作成" : "おかえりなさい";
  $("authDescription").textContent = register ? "メールアドレスでアカウントを作成します。" : "アカウントにログインしてください。";
  $("nameField").classList.toggle("hidden", !register);
  $("authPassword").autocomplete = register ? "new-password" : "current-password";
  $("authSubmit").textContent = register ? "アカウントを作成" : "ログイン";
  $("authSwitchText").textContent = register ? "すでにアカウントをお持ちですか？" : "アカウントをお持ちでないですか？";
  $("authSwitch").textContent = register ? "ログイン" : "新規登録";
  $("authError").textContent = "";
}
function friendlyAuthError(error) {
  const messages = {
    "auth/invalid-email": "メールアドレスの形式を確認してください。",
    "auth/user-not-found": "アカウントが見つかりません。新規登録してください。",
    "auth/wrong-password": "パスワードが正しくありません。",
    "auth/invalid-credential": "メールアドレスまたはパスワードが正しくありません。",
    "auth/email-already-in-use": "このメールアドレスはすでに登録されています。",
    "auth/weak-password": "パスワードは6文字以上にしてください。",
    "auth/too-many-requests": "試行回数が多すぎます。少し時間をおいてください。",
    "auth/network-request-failed": "通信に失敗しました。ネットワークを確認してもう一度お試しください。",
    "auth/user-disabled": "このアカウントは現在利用できません。",
    "auth/operation-not-allowed": "このログイン方法はFirebaseで有効になっていません。"
  };
  return messages[error.code] || "処理に失敗しました。入力内容とFirebaseの設定を確認してください。";
}
$("authSwitch").addEventListener("click", () => setAuthMode(!isRegister));
$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("authError").textContent = "";
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  const displayName = $("authName").value.trim() || "ユーザー";
  $("authSubmit").disabled = true;
  $("authSubmit").textContent = "処理中...";
  try {
    if (isRegister) {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName });
      await setDoc(doc(db, "users", credential.user.uid), {
        displayName, email, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (error) {
    $("authError").textContent = friendlyAuthError(error);
  } finally {
    $("authSubmit").disabled = false;
    $("authSubmit").textContent = isRegister ? "アカウントを作成" : "ログイン";
  }
});
async function logout() {
  try { await signOut(auth); }
  catch (error) { console.error("Logout failed:", error); showToast("ログアウトできませんでした。通信状態を確認してください。"); }
}
$("profileMenuTrigger")?.addEventListener("click", () => { const menu=$("profileMenu"); const opening=menu.classList.contains("hidden"); menu.classList.toggle("hidden",!opening); $("profileMenuTrigger").setAttribute("aria-expanded",String(opening)); });
$("profileMenu")?.querySelectorAll("[data-profile-action]").forEach(button=>button.addEventListener("click",async()=>{ $("profileMenu").classList.add("hidden"); $("profileMenuTrigger").setAttribute("aria-expanded","false"); if(button.dataset.profileAction==="settings") renderPage("settings"); if(button.dataset.profileAction==="logout") await logout(); }));
$("mobileProfileTrigger")?.addEventListener("click",()=>renderPage("settings"));
document.addEventListener("click",event=>{ if(!event.target.closest(".profile-mini")){ $("profileMenu")?.classList.add("hidden"); $("profileMenuTrigger")?.setAttribute("aria-expanded","false"); }});
function applyTheme(theme){ const value=theme==="light"?"light":"dark"; document.documentElement.dataset.theme=value; localStorage.setItem(THEME_KEY,value); }
applyTheme(localStorage.getItem(THEME_KEY)||"dark");
document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", (event) => {
    event.preventDefault();
    renderPage(button.dataset.page);
  });
});
function dateLabel() {
  return new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" }).format(new Date());
}
function greeting() {
  const hour = new Date().getHours();
  if (hour < 11) return "おはようございます";
  if (hour < 18) return "こんにちは";
  return "こんばんは";
}
function statCard(icon, label, value, note) {
  return `<article class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon}</span></div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></article>`;
}
function renderHome() {
 return `
 <section class="home-intro">
  <div class="home-intro-copy"><span class="home-overline">YOUR DAY, IN BALANCE</span><h2>${greeting()}、${escapeHtml(currentUser?.displayName || "ユーザー")}さん</h2><p>今日の予定とやることを確認して、自分のペースで進めましょう。</p><span class="home-date-line">${dateLabel()}</span></div>
  <div class="home-intro-actions"><button type="button" class="home-customize-button" id="homeCustomizeToggle">☷　ホームをカスタマイズ</button><button type="button" class="home-primary-action" data-page="tasks">タスクを確認 <span>↗</span></button></div>
 </section>
 <section id="homeCustomizePanel" class="content-card home-customize-panel hidden" aria-label="ホーム画面のカスタマイズ"></section>
 <div id="dashboardContent"><div class="dashboard-loading">今日のデータを読み込んでいます...</div></div>
 <section class="home-shortcuts-section" data-home-widget="shortcuts"><div class="home-section-heading"><div><span class="home-overline">YOUR WORKSPACE</span><h3>よく使う機能</h3></div><span>QUICK ACCESS</span></div>
 <div class="feature-grid">
 <button class="feature-card" data-page="schedule"><span class="feature-icon">▦</span><span><h3>スケジュール</h3><p>予定とカレンダーを管理</p></span><span class="feature-arrow">↗</span></button>
 <button class="feature-card" data-page="habits"><span class="feature-icon">◷</span><span><h3>習慣・目標</h3><p>毎日の積み重ねを記録</p></span><span class="feature-arrow">↗</span></button>
 <button class="feature-card" data-page="money"><span class="feature-icon">￥</span><span><h3>お金管理</h3><p>収入・支出・貯金を管理</p></span><span class="feature-arrow">↗</span></button>
 <button class="feature-card" data-page="tasks"><span class="feature-icon">✓</span><span><h3>ToDo・タスク</h3><p>やることを整理</p></span><span class="feature-arrow">↗</span></button>
 </div></section>`;
}
function dashboardMoneyFormat(value){return new Intl.NumberFormat("ja-JP",{style:"currency",currency:"JPY",maximumFractionDigits:0}).format(value||0);}
function renderDashboardData(data){
 const today=dateKey(new Date()), month=today.slice(0,7);
 const todaysEvents=data.events.filter(x=>x.date===today).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
 const activeTasks=data.tasks.filter(x=>!x.completed).sort((a,b)=>((a.priority==="high"?0:a.priority==="medium"?1:2)-(b.priority==="high"?0:b.priority==="medium"?1:2))||(a.dueDate||"9999").localeCompare(b.dueDate||"9999"));
 const completedTasks=data.tasks.filter(x=>x.completed).length;
 const taskRate=data.tasks.length?Math.round(completedTasks/data.tasks.length*100):0;
 const overdue=activeTasks.filter(x=>x.dueDate&&x.dueDate<today).length;
 const doneHabits=data.habits.filter(x=>data.doneIds.has(x.id)).length;
 const habitRate=data.habits.length?Math.round(doneHabits/data.habits.length*100):0;
 const monthTx=data.transactions.filter(x=>(x.date||"").slice(0,7)===month);
 const income=monthTx.filter(x=>x.type==="income").reduce((s,x)=>s+(Number(x.amount)||0),0);
 const expense=monthTx.filter(x=>x.type==="expense").reduce((s,x)=>s+(Number(x.amount)||0),0);
 const eventRows=todaysEvents.slice(0,5).map(x=>'<article class="dashboard-list-row"><span class="dashboard-time">'+(x.time?escapeHtml(x.time):"終日")+'</span><strong>'+escapeHtml(x.title)+'</strong></article>').join("");
 const taskRows=activeTasks.slice(0,5).map(x=>'<article class="dashboard-list-row"><span class="dashboard-task-dot '+(x.priority==="high"?"high":"")+'"></span><div><strong>'+escapeHtml(x.title)+'</strong><small>'+(x.dueDate?"期限："+escapeHtml(x.dueDate):"期限なし")+'</small></div></article>').join("");
 const habitRows=data.habits.slice(0,5).map(x=>'<article class="dashboard-habit-row"><span class="dashboard-habit-check '+(data.doneIds.has(x.id)?"done":"")+'">'+(data.doneIds.has(x.id)?"✓":"")+'</span><span>'+escapeHtml(x.title)+'</span></article>').join("");
 const focusTasks=activeTasks.slice(0,3).map(x=>'<div class="home-focus-task"><span class="home-focus-dot '+(x.priority==="high"?"is-high":"")+'"></span><span>'+escapeHtml(x.title)+'</span><small>'+(x.dueDate?(x.dueDate<today?"期限超過":x.dueDate===today?"今日が期限":x.dueDate):"期限なし")+'</small></div>').join("");
 const nextEvent=todaysEvents[0];
 return '<section class="home-pulse-card"><div class="home-pulse-main"><span class="home-overline">DAILY OVERVIEW</span><h3>今日のペース</h3><p>小さな進捗を積み重ねていきましょう。</p><div class="home-pulse-metrics"><div><strong>'+completedTasks+'</strong><span>完了タスク</span></div><div><strong>'+doneHabits+'<small> / '+data.habits.length+'</small></strong><span>達成した習慣</span></div><div><strong>'+todaysEvents.length+'</strong><span>今日の予定</span></div></div></div><div class="home-pulse-progress"><div class="home-progress-heading"><span>タスク達成率</span><strong>'+taskRate+'%</strong></div><div class="home-progress-track"><i style="width:'+taskRate+'%"></i></div><div class="home-progress-heading habit-progress-heading"><span>習慣達成率</span><strong>'+habitRate+'%</strong></div><div class="home-progress-track"><i style="width:'+habitRate+'%"></i></div></div></section>'+
 '<div class="stats-grid" data-home-widget="stats">'+
 '<button class="dashboard-stat" data-page="schedule"><span>今日の予定</span><strong>'+todaysEvents.length+'</strong><small>'+(nextEvent?(nextEvent.time?escapeHtml(nextEvent.time)+"から":"終日"):"予定を追加できます")+'</small></button>'+
 '<button class="dashboard-stat" data-page="tasks"><span>未完了のタスク</span><strong>'+activeTasks.length+'</strong><small>'+(overdue?'期限超過 '+overdue+' 件':'期限超過なし')+'</small></button>'+
 '<button class="dashboard-stat" data-page="habits"><span>今日の習慣</span><strong>'+doneHabits+' <small>/ '+data.habits.length+'</small></strong><small>'+habitRate+'% 達成</small></button>'+
 '<button class="dashboard-stat" data-page="money"><span>今月の収支</span><strong class="dashboard-balance">'+dashboardMoneyFormat(income-expense)+'</strong><small>収入 '+dashboardMoneyFormat(income)+' ・ 支出 '+dashboardMoneyFormat(expense)+'</small></button></div>'+
 '<div class="home-focus-layout"><section class="content-card home-focus-card"><div class="card-heading"><div><span class="home-overline">NEXT ACTIONS</span><h3>次に取り組むこと</h3></div><button type="button" class="dashboard-link" data-page="tasks">すべて見る →</button></div>'+(focusTasks||'<div class="dashboard-empty">未完了のタスクはありません。新しいタスクを追加してみましょう。</div>')+'</section><section class="content-card home-focus-card home-next-card"><div class="card-heading"><div><span class="home-overline">UP NEXT</span><h3>今日の最初の予定</h3></div><button type="button" class="dashboard-link" data-page="schedule">カレンダー →</button></div>'+(nextEvent?'<div class="home-next-event"><strong>'+(nextEvent.time?escapeHtml(nextEvent.time):"終日")+'</strong><span>'+escapeHtml(nextEvent.title)+'</span></div><p class="home-next-hint">'+(todaysEvents.length>1?'ほか '+(todaysEvents.length-1)+' 件の予定があります。':'今日の予定を確認しましょう。')+'</p>':'<div class="dashboard-empty">今日の予定はまだありません。</div>')+'</section></div>'+
 '<div class="dashboard-grid">'+
 '<section class="content-card dashboard-panel" data-home-widget="events"><div class="card-heading"><h3>今日の予定</h3><button type="button" class="dashboard-link" data-page="schedule">すべて見る →</button></div>'+(eventRows||'<div class="dashboard-empty">今日の予定はありません。</div>')+'</section>'+
 '<section class="content-card dashboard-panel" data-home-widget="tasks"><div class="card-heading"><h3>やること</h3><button type="button" class="dashboard-link" data-page="tasks">タスク一覧 →</button></div>'+(taskRows||'<div class="dashboard-empty">未完了のタスクはありません。</div>')+'</section>'+
 '<section class="content-card dashboard-panel" data-home-widget="habits"><div class="card-heading"><h3>今日の習慣</h3><button type="button" class="dashboard-link" data-page="habits">習慣を見る →</button></div>'+(habitRows||'<div class="dashboard-empty">習慣を登録するとここに表示されます。</div>')+'</section>'+
 '<section class="content-card dashboard-panel dashboard-money-panel" data-home-widget="money"><div class="card-heading"><h3>今月のお金</h3><button type="button" class="dashboard-link" data-page="money">詳細 →</button></div><div class="dashboard-money-line"><span>収入</span><strong class="income">'+dashboardMoneyFormat(income)+'</strong></div><div class="dashboard-money-line"><span>支出</span><strong class="expense">'+dashboardMoneyFormat(expense)+'</strong></div><div class="dashboard-money-line total"><span>収支</span><strong>'+dashboardMoneyFormat(income-expense)+'</strong></div></section></div>';
}
async function loadDashboard(){
 const target=$("dashboardContent");if(!target||!currentUser)return;
 try{
 const uid=currentUser.uid,today=dateKey(new Date());
 const [events,tasks,habits,logs,transactions]=await Promise.all([
 getDocs(collection(db,"users",uid,"events")),getDocs(collection(db,"users",uid,"tasks")),
 getDocs(collection(db,"users",uid,"habits")),getDocs(query(collection(db,"users",uid,"habitLogs"),where("date","==",today))),
 getDocs(collection(db,"users",uid,"transactions"))
 ]);
 if(!$("dashboardContent")||$("pageTitle").textContent!=="ホーム")return;
 const data={events:events.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt),tasks:tasks.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt),habits:habits.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt),doneIds:new Set(logs.docs.map(d=>d.data().habitId)),transactions:transactions.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt)};
 target.innerHTML=renderDashboardData(data);
 $("pageContent").querySelectorAll("[data-page]").forEach(button=>button.addEventListener("click",()=>renderPage(button.dataset.page)));
 }catch(error){console.error("Dashboard load failed:",error);if($("dashboardContent"))$("dashboardContent").innerHTML='<div class="dashboard-load-error"><strong>データを読み込めませんでした。</strong><p>通信状態を確認して、もう一度お試しください。</p><button type="button" id="retryDashboard" class="secondary-button">再読み込み</button></div>';$("retryDashboard")?.addEventListener("click",()=>loadDashboard());}
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function renderSettings() {
 const icons=["🙂","😎","🐱","🐶","🐼","🦊","🐸","🐧","🌸","⭐","🚀","🎮"], theme=document.documentElement.dataset.theme||"dark";
 const avatarPreview=profileData.avatarImage?'<img src="'+profileData.avatarImage+'" alt="プロフィール画像">':escapeHtml(profileData.avatar||"🙂");
 return `
 <div class="section-intro"><h2>設定</h2><p>プロフィールやアプリの表示を自分好みに変更できます。</p></div>
 <section class="content-card settings-card"><div class="card-heading"><h3>プロフィール</h3><span class="card-hint">PROFILE</span></div>
 <div class="settings-profile-preview"><div class="profile-avatar-large" id="profileAvatarPreview">${avatarPreview}</div><div><strong id="profileNamePreview">${escapeHtml(profileData.displayName||currentUser?.displayName||"ユーザー")}</strong><p>あなたのプロフィール</p></div></div>
 <form id="profileForm" class="settings-form"><label for="profileDisplayName">表示名</label><input id="profileDisplayName" type="text" maxlength="24" required value="${escapeHtml(profileData.displayName||currentUser?.displayName||"")}" placeholder="表示名を入力">
 <label>プロフィール画像</label><div class="avatar-upload-row"><label class="secondary-button upload-button" for="profileImageFile">画像をアップロード</label><input id="profileImageFile" class="file-input" type="file" accept="image/png,image/jpeg,image/webp"><button type="button" class="text-button" id="removeProfileImage">画像を削除</button></div><p class="field-hint">JPG・PNG・WebPに対応。画像は自動で圧縮して保存します。</p>
 <label>またはアイコンを選択</label><div class="avatar-picker">${icons.map(icon=>`<button type="button" class="avatar-choice ${!profileData.avatarImage&&(profileData.avatar||"🙂")===icon?"selected":""}" data-avatar="${icon}" aria-label="アイコン ${icon}">${icon}</button>`).join("")}</div><input id="profileAvatar" type="hidden" value="${escapeHtml(profileData.avatar||"🙂")}">
 <label for="profileBio">自己紹介</label><textarea id="profileBio" maxlength="160" rows="3" placeholder="好きなことや、自分について書いてみましょう">${escapeHtml(profileData.bio||"")}</textarea><p class="field-hint">自己紹介は160文字まで入力できます。</p><button class="primary-button settings-save" type="submit" id="profileSaveButton">プロフィールを保存</button></form></section>
 <section class="content-card settings-card theme-card"><div class="card-heading"><h3>テーマ</h3><span class="card-hint">APPEARANCE</span></div><p class="theme-description">Lify全体の表示テーマを切り替えます。</p><div class="theme-options">
 <button type="button" class="theme-option ${theme==="light"?"selected":""}" data-theme-choice="light"><span class="theme-swatch light-swatch">☀</span><strong>ライト</strong><small>明るい背景</small></button>
 <button type="button" class="theme-option ${theme==="dark"?"selected":""}" data-theme-choice="dark"><span class="theme-swatch dark-swatch">☾</span><strong>ダーク</strong><small>落ち着いた背景</small></button></div></section>
 <section class="content-card account-card"><div class="card-heading"><h3>アカウント情報</h3><span class="card-hint">ACCOUNT</span></div><div class="account-row"><span>メールアドレス</span><strong>${escapeHtml(currentUser?.email||"未設定")}</strong></div><div class="account-row"><span>アカウント作成日</span><strong>${currentUser?.metadata?.creationTime?escapeHtml(new Date(currentUser.metadata.creationTime).toLocaleDateString("ja-JP")):"—"}</strong></div></section>
 <section class="content-card logout-card"><div><h3>ログアウト</h3><p>この端末でのログインを終了します。</p></div><button type="button" class="secondary-button" id="settingsLogoutButton">ログアウト</button></section>`;
}
function bindSettingsEvents() {
 const form=$("profileForm"); if(!form)return; selectedAvatarImage=profileData.avatarImage||"";
 const preview=$("profileAvatarPreview");
 const setPreview=data=>{preview.replaceChildren(); if(data){const img=document.createElement("img");img.src=data;img.alt="プロフィール画像";preview.append(img);}else preview.textContent=$("profileAvatar").value||"🙂";};
 form.querySelectorAll("[data-avatar]").forEach(button=>button.addEventListener("click",()=>{$("profileAvatar").value=button.dataset.avatar;selectedAvatarImage="";$("profileImageFile").value="";setPreview("");form.querySelectorAll("[data-avatar]").forEach(x=>x.classList.toggle("selected",x===button));}));
 $("profileImageFile").addEventListener("change",async event=>{const file=event.target.files?.[0];if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)){showToast("JPG・PNG・WebP画像を選択してください。");event.target.value="";return;}try{const image=await createImageBitmap(file),scale=Math.min(1,320/Math.max(image.width,image.height)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);image.close?.();let data=canvas.toDataURL("image/jpeg",0.72);if(data.length>360000)data=canvas.toDataURL("image/jpeg",0.5);if(data.length>360000)throw new Error("image-too-large");selectedAvatarImage=data;setPreview(data);form.querySelectorAll("[data-avatar]").forEach(x=>x.classList.remove("selected"));showToast("画像を読み込みました。保存してください。");}catch(error){console.error(error);showToast("画像を読み込めませんでした。別の画像を試してください。");event.target.value="";}});
 $("removeProfileImage").addEventListener("click",()=>{selectedAvatarImage="";$("profileImageFile").value="";setPreview("");});
 $("profileDisplayName").addEventListener("input",event=>$("profileNamePreview").textContent=event.target.value.trim()||"ユーザー");
 document.querySelectorAll("[data-theme-choice]").forEach(button=>button.addEventListener("click",()=>{applyTheme(button.dataset.themeChoice);document.querySelectorAll("[data-theme-choice]").forEach(x=>x.classList.toggle("selected",x===button));showToast(button.dataset.themeChoice==="light"?"ライトテーマに変更しました":"ダークテーマに変更しました");}));
 form.addEventListener("submit",async event=>{event.preventDefault();if(!currentUser)return;const displayName=$("profileDisplayName").value.trim(),bio=$("profileBio").value.trim(),avatar=$("profileAvatar").value||"🙂";if(!displayName)return showToast("表示名を入力してください。");const save=$("profileSaveButton");save.disabled=true;save.textContent="保存中...";try{await updateProfile(currentUser,{displayName});await setDoc(doc(db,"users",currentUser.uid),{displayName,bio,avatar,avatarImage:selectedAvatarImage,email:currentUser.email||"",updatedAt:serverTimestamp()},{merge:true});profileData={displayName,bio,avatar,avatarImage:selectedAvatarImage};updateProfileDisplay();await syncSharedMemberProfiles();showToast("プロフィールを保存しました");renderPage("settings");}catch(error){console.error("Profile save failed:",error);showToast("保存できませんでした。Firestoreルールと画像サイズを確認してください。");save.disabled=false;save.textContent="プロフィールを保存";}});
 $("settingsLogoutButton")?.addEventListener("click",logout);
}
function updateAvatarElement(element,imageData,emoji){element.replaceChildren();if(imageData){const img=document.createElement("img");img.src=imageData;img.alt="プロフィール画像";element.append(img);element.classList.add("has-profile-image");}else{element.classList.remove("has-profile-image");element.textContent=emoji||"🙂";}}
function updateProfileDisplay(){const name=profileData.displayName||currentUser?.displayName||"ユーザー",avatar=profileData.avatar||"🙂";$("sidebarName").textContent=name;$("sidebarEmail").textContent=currentUser?.email||"";updateAvatarElement($("avatarInitial"),profileData.avatarImage,avatar);updateAvatarElement($("topAvatar"),profileData.avatarImage,avatar);}

function taskCollection() { return collection(db, "users", currentUser.uid, "tasks"); }
function formatTaskDate(value) { if (!value) return "期限なし"; return new Intl.DateTimeFormat("ja-JP", { month: "short", day: "numeric" }).format(new Date(value + "T00:00:00")); }
function taskIsOverdue(task) { return !task.completed && task.dueDate && task.dueDate < new Date().toLocaleDateString("sv-SE"); }
function renderTaskList() {
  const list = $("taskList"); if (!list) return;
  const query = taskSearchQuery.trim().toLocaleLowerCase("ja");
  const filtered = taskItems.filter(task => {
    const statusMatch = taskFilter === "all" || (taskFilter === "active" && !task.completed) || (taskFilter === "completed" && task.completed);
    const categoryMatch = taskCategoryFilter === "all" || (task.category || "other") === taskCategoryFilter;
    const textMatch = !query || [task.title, task.description, task.category].some(value => String(value || "").toLocaleLowerCase("ja").includes(query));
    return statusMatch && categoryMatch && textMatch;
  }).sort((a,b) => {
    if (a.completed !== b.completed) return Number(a.completed)-Number(b.completed);
    if (!a.dueDate && b.dueDate) return 1; if (a.dueDate && !b.dueDate) return -1;
    if (a.dueDate !== b.dueDate) return (a.dueDate||"").localeCompare(b.dueDate||"");
    const rank={high:0,medium:1,low:2}; return (rank[a.priority]??1)-(rank[b.priority]??1);
  });
  $("taskCountActive").textContent=taskItems.filter(t=>!t.completed).length;
  $("taskCountDone").textContent=taskItems.filter(t=>t.completed).length;
  $("taskCountOverdue").textContent=taskItems.filter(taskIsOverdue).length;
  document.querySelectorAll("[data-task-filter]").forEach(button=>button.classList.toggle("selected",button.dataset.taskFilter===taskFilter));
  if(!filtered.length){list.innerHTML=`<div class="task-empty"><span>⌕</span><strong>${taskItems.length?"条件に一致するタスクはありません": "タスクはまだありません"}</strong><p>${taskItems.length?"検索語やカテゴリー、表示条件を変更してみてください。":"上のフォームから、最初のタスクを追加してみましょう。"}</p></div>`;return;}
  const categories={personal:"個人",study:"勉強",work:"作業",life:"生活",other:"その他"};
  list.innerHTML=filtered.map(task=>`
    <article class="task-row ${task.completed?"is-completed":""} ${taskIsOverdue(task)?"is-overdue":""}">
      <label class="task-check-wrap" aria-label="タスクを完了にする"><input type="checkbox" data-task-toggle="${escapeHtml(task.id)}" ${task.completed?"checked":""}><span class="task-check"></span></label>
      <div class="task-main"><div class="task-title-line"><strong>${escapeHtml(task.title)}</strong><span class="task-priority priority-${escapeHtml(task.priority||"medium")}">${task.priority==="high"?"高":task.priority==="low"?"低":"中"}</span></div>
      ${task.description?`<p class="task-description">${escapeHtml(task.description)}</p>`:""}
      <div class="task-meta"><span>${categories[task.category]||"その他"}</span><span class="${taskIsOverdue(task)?"overdue-text":""}">${task.dueDate?(taskIsOverdue(task)?"期限超過 · ":"期限 · ")+formatTaskDate(task.dueDate):"期限なし"}</span></div></div>
      <div class="task-actions"><button type="button" data-task-edit="${escapeHtml(task.id)}">編集</button><button type="button" data-task-delete="${escapeHtml(task.id)}">削除</button></div>
    </article>`).join("");
  list.querySelectorAll("[data-task-toggle]").forEach(input=>input.addEventListener("change",()=>updateTask(input.dataset.taskToggle,{completed:input.checked})));
  list.querySelectorAll("[data-task-edit]").forEach(button=>button.addEventListener("click",()=>beginTaskEdit(button.dataset.taskEdit)));
  list.querySelectorAll("[data-task-delete]").forEach(button=>button.addEventListener("click",()=>removeTask(button.dataset.taskDelete)));
}
async function loadTasks() {
  const token=++taskLoadToken; const list=$("taskList"); if(list)list.innerHTML='<div class="task-loading">タスクを読み込んでいます...</div>';
  try{const snapshot=await getDocs(taskCollection());if(token!==taskLoadToken||!$("taskList"))return;taskItems=snapshot.docs.map(item=>({id:item.id,...item.data()})).filter(x=>!x.deletedAt);renderTaskList();}
  catch(error){console.error("Task load failed:",error);if(token===taskLoadToken&&$("taskList"))$("taskList").innerHTML='<div class="task-empty"><strong>タスクを読み込めませんでした</strong><p>通信状態やFirestoreの設定を確認してください。</p><button type="button" id="retryTasks" class="secondary-button">再読み込み</button></div>';$("retryTasks")?.addEventListener("click",loadTasks);}
}
function resetTaskForm(){editingTaskId=null;$("taskForm")?.reset();$("taskFormTitle").textContent="新しいタスク";$("taskSubmitButton").textContent="タスクを追加";$("taskCancelEdit").classList.add("hidden");$("taskPriority").value="medium";$("taskCategory").value="personal";}
function beginTaskEdit(id){const task=taskItems.find(item=>item.id===id);if(!task)return;editingTaskId=id;$("taskTitle").value=task.title||"";$("taskDescription").value=task.description||"";$("taskDueDate").value=task.dueDate||"";$("taskPriority").value=task.priority||"medium";$("taskCategory").value=task.category||"personal";$("taskFormTitle").textContent="タスクを編集";$("taskSubmitButton").textContent="変更を保存";$("taskCancelEdit").classList.remove("hidden");$("taskTitle").focus();$("taskForm").scrollIntoView({behavior:"smooth",block:"center"});}
async function updateTask(id,changes){try{await updateDoc(doc(db,"users",currentUser.uid,"tasks",id),{...changes,updatedAt:serverTimestamp()});taskItems=taskItems.map(task=>task.id===id?{...task,...changes}:task);renderTaskList();showToast(changes.completed===true?"タスクを完了しました":changes.completed===false?"未完了に戻しました":"タスクを更新しました");}catch(error){console.error("Task update failed:",error);showToast("更新できませんでした。通信状態を確認してください。");await loadTasks();}}
async function removeTask(id){const task=taskItems.find(item=>item.id===id);if(!task||!confirm("「"+task.title+"」を削除しますか？"))return;try{await updateDoc(doc(db,"users",currentUser.uid,"tasks",id),{deletedAt:serverTimestamp(),updatedAt:serverTimestamp()});taskItems=taskItems.filter(item=>item.id!==id);renderTaskList();showToast("タスクを削除しました");}catch(error){console.error("Task delete failed:",error);showToast("削除できませんでした。通信状態を確認してください。");}}
function renderTasks(){taskFilter="all";taskSearchQuery="";taskCategoryFilter="all";editingTaskId=null;return `
  <div class="section-intro"><h2>やることを整理しよう</h2><p>タスクを登録して、期限や優先度を確認しながら進められます。</p></div>
  <div class="task-summary"><article class="task-summary-card"><span>未完了</span><strong id="taskCountActive">—</strong></article><article class="task-summary-card"><span>完了済み</span><strong id="taskCountDone">—</strong></article><article class="task-summary-card"><span>期限超過</span><strong id="taskCountOverdue">—</strong></article></div>
  <section class="content-card task-form-card"><div class="card-heading"><h3 id="taskFormTitle">新しいタスク</h3><span class="card-hint">ADD A TASK</span></div><form id="taskForm" class="task-form">
    <label for="taskTitle">タスク名 <span class="required-mark">必須</span></label><input id="taskTitle" type="text" maxlength="80" placeholder="例：数学の問題集を進める" required>
    <label for="taskDescription">メモ（任意）</label><textarea id="taskDescription" rows="2" maxlength="300" placeholder="内容や補足を書いておく"></textarea>
    <div class="task-form-grid"><div><label for="taskDueDate">期限</label><input id="taskDueDate" type="date"></div><div><label for="taskPriority">優先度</label><select id="taskPriority"><option value="high">高</option><option value="medium" selected>中</option><option value="low">低</option></select></div><div><label for="taskCategory">カテゴリー</label><select id="taskCategory"><option value="personal">個人</option><option value="study">勉強</option><option value="work">作業</option><option value="life">生活</option><option value="other">その他</option></select></div></div>
    <div class="task-form-actions"><button class="primary-button" id="taskSubmitButton" type="submit">タスクを追加</button><button class="secondary-button hidden" id="taskCancelEdit" type="button">編集をキャンセル</button></div>
  </form></section>
  <section class="task-list-section"><div class="task-list-heading"><div><h3>タスク一覧</h3><p>検索・カテゴリー・状態で絞り込めます。</p></div><div class="task-filters"><button type="button" class="selected" data-task-filter="all">すべて</button><button type="button" data-task-filter="active">未完了</button><button type="button" data-task-filter="completed">完了済み</button></div></div><div class="task-toolbar"><label class="task-search"><span>⌕</span><input id="taskSearchInput" type="search" placeholder="タスク名・メモを検索" autocomplete="off"></label><select id="taskCategoryFilter" aria-label="カテゴリーで絞り込み"><option value="all">すべてのカテゴリー</option><option value="personal">個人</option><option value="study">勉強</option><option value="work">作業</option><option value="life">生活</option><option value="other">その他</option></select></div><div id="taskList" class="task-list"><div class="task-loading">タスクを読み込んでいます...</div></div></section>`;}
function bindTaskEvents(){
  $("taskForm")?.addEventListener("submit",async event=>{event.preventDefault();if(!currentUser)return;const title=$("taskTitle").value.trim();if(!title)return showToast("タスク名を入力してください。");
    const payload={title,description:$("taskDescription").value.trim(),dueDate:$("taskDueDate").value||"",priority:$("taskPriority").value,category:$("taskCategory").value,updatedAt:serverTimestamp()};
    const submit=$("taskSubmitButton");const wasEditing=Boolean(editingTaskId);submit.disabled=true;submit.textContent="保存中...";
    try{if(editingTaskId){const id=editingTaskId;await updateDoc(doc(db,"users",currentUser.uid,"tasks",id),payload);taskItems=taskItems.map(task=>task.id===id?{...task,...payload}:task);showToast("タスクを更新しました");}
      else{const created=await addDoc(taskCollection(),{...payload,completed:false,createdAt:serverTimestamp()});taskItems.unshift({id:created.id,...payload,completed:false});showToast("タスクを追加しました");}
      resetTaskForm();renderTaskList();
    }catch(error){console.error("Task save failed:",error);showToast("保存できませんでした。Firestoreルールを確認してください。");}
    finally{submit.disabled=false;submit.textContent=wasEditing?"変更を保存":"タスクを追加";}
  });
  $("taskCancelEdit")?.addEventListener("click",resetTaskForm);
  $("taskSearchInput")?.addEventListener("input",event=>{taskSearchQuery=event.target.value;renderTaskList();$("taskSearchInput").value=taskSearchQuery;});
  $("taskCategoryFilter")?.addEventListener("change",event=>{taskCategoryFilter=event.target.value;renderTaskList();$("taskCategoryFilter").value=taskCategoryFilter;});
  document.querySelectorAll("[data-task-filter]").forEach(button=>button.addEventListener("click",()=>{taskFilter=button.dataset.taskFilter;renderTaskList();}));
  loadTasks();
}


let scheduleMode="personal";
let sharedGroups=[];
let sharedMemberProfiles=[];
let selectedSharedGroup=null;
let sharedEvents=[];
let sharedEventsUnsubscribe=null;
let sharedDataUnsubs=[];
let sharedTasks=[];
let sharedHabits=[];
let sharedHabitDoneIds=new Set();
let sharedEditingEventId=null;
let sharedCalendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);
let sharedSelectedDate=dateKey(new Date());
let scheduleItems=[];let scheduleMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);let selectedScheduleDate=new Date().toLocaleDateString("sv-SE");let editingEventId=null;let scheduleLoadToken=0;
function eventCollection(){return collection(db,"users",currentUser.uid,"events");}
function dateKey(date){return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");}
function dateFromKey(key){const [y,m,d]=key.split("-").map(Number);return new Date(y,m-1,d);}
function scheduleMonthLabel(date){return new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"long"}).format(date);}
function scheduleEventsFor(date){return scheduleItems.filter(item=>item.date===date).sort((a,b)=>(a.time||"").localeCompare(b.time||""));}
function renderPersonalSchedule(){
 const year=scheduleMonth.getFullYear(),month=scheduleMonth.getMonth(),first=new Date(year,month,1),offset=first.getDay(),days=new Date(year,month+1,0).getDate();
 const cells=Array.from({length:Math.ceil((offset+days)/7)*7},(_,i)=>{const day=i-offset+1;if(day<1||day>days)return '<div class="calendar-day outside"></div>';const key=dateKey(new Date(year,month,day)),count=scheduleEventsFor(key).length;return '<button type="button" class="calendar-day '+(key===selectedScheduleDate?'selected ':'')+(key===dateKey(new Date())?'today':'')+'" data-calendar-date="'+key+'"><span>'+day+'</span>'+(count?'<i class="calendar-dot" aria-label="'+count+'件の予定"></i>':'')+'</button>';}).join("");
 const selected=dateFromKey(selectedScheduleDate),events=scheduleEventsFor(selectedScheduleDate),cats={personal:"個人",study:"勉強",work:"作業",family:"家族",other:"その他"};
 return `<div class="section-intro"><h2>予定を見える化しよう</h2><p>カレンダーから日付を選び、予定を追加・編集できます。予定は自分のアカウントに保存されます。</p></div>
 <div class="schedule-layout"><section class="content-card calendar-card"><div class="calendar-heading"><button type="button" class="calendar-nav" id="schedulePrevMonth">‹</button><h3>${scheduleMonthLabel(scheduleMonth)}</h3><button type="button" class="calendar-nav" id="scheduleNextMonth">›</button><button type="button" class="calendar-today" id="scheduleToday">今日</button></div><div class="calendar-weekdays"><span>日</span><span>月</span><span>火</span><span>水</span><span>木</span><span>金</span><span>土</span></div><div class="calendar-grid">${cells}</div><div class="calendar-legend"><span><i></i>予定あり</span><span>選択中の日付</span></div></section>
 <section class="content-card schedule-day-card"><div class="schedule-day-heading"><div><span class="card-hint">SELECTED DATE</span><h3>${new Intl.DateTimeFormat("ja-JP",{month:"long",day:"numeric",weekday:"short"}).format(selected)}</h3></div><button type="button" class="primary-button schedule-add-button" id="scheduleAddButton">＋ 予定を追加</button></div><div class="schedule-event-list" id="scheduleEventList">${events.length?events.map(e=>`<article class="schedule-event"><div class="schedule-event-time">${e.time?escapeHtml(e.time):"終日"}</div><div class="schedule-event-main"><strong>${escapeHtml(e.title)}</strong>${e.description?'<p>'+escapeHtml(e.description)+'</p>':''}<small>${cats[e.category]||"その他"}</small></div><div class="schedule-event-actions"><button type="button" data-event-edit="${escapeHtml(e.id)}">編集</button><button type="button" data-event-delete="${escapeHtml(e.id)}">削除</button></div></article>`).join(""):'<div class="schedule-empty">この日の予定はありません。<br>「予定を追加」から登録できます。</div>'}</div></section></div>
 <section class="content-card schedule-form-card hidden" id="scheduleFormCard"><div class="card-heading"><h3 id="scheduleFormHeading">新しい予定</h3><span class="card-hint">ADD AN EVENT</span></div><form id="scheduleForm" class="schedule-form"><div class="schedule-form-grid"><div class="schedule-field wide"><label for="eventTitle">予定名 <span class="required-mark">必須</span></label><input id="eventTitle" maxlength="80" required placeholder="例：友達と出かける"></div><div class="schedule-field"><label for="eventDate">日付</label><input id="eventDate" type="date" required value="${selectedScheduleDate}"></div><div class="schedule-field"><label for="eventTime">開始時刻（任意）</label><input id="eventTime" type="time"></div><div class="schedule-field"><label for="eventCategory">カテゴリー</label><select id="eventCategory"><option value="personal">個人</option><option value="study">勉強</option><option value="work">作業</option><option value="family">家族</option><option value="other">その他</option></select></div></div><label for="eventDescription">メモ（任意）</label><textarea id="eventDescription" rows="2" maxlength="300" placeholder="場所や持ち物など"></textarea><div class="task-form-actions"><button type="submit" class="primary-button" id="eventSubmitButton">予定を保存</button><button type="button" class="secondary-button" id="eventCancelButton">キャンセル</button></div></form></section>`;
}
function renderSchedule(){return `
 <div class="section-intro"><h2>スケジュール</h2><p>自分だけの予定も、友達と一緒の予定も、ここで管理できます。</p></div>
 <div class="schedule-mode-tabs"><button type="button" data-schedule-mode="personal" class="${scheduleMode==="personal"?"active":""}">個人の予定</button><button type="button" data-schedule-mode="shared" class="${scheduleMode==="shared"?"active":""}">友達と共有</button></div>
 ${scheduleMode==="personal"?renderPersonalSchedule():renderSharedSchedule()}`;}
function renderSharedSchedule(){
 const groups=sharedGroups.map(g=>`<button type="button" class="shared-group-item ${selectedSharedGroup?.id===g.id?"active":""}" data-shared-group="${escapeHtml(g.id)}"><span class="shared-group-icon">◎</span><span><strong>${escapeHtml(g.name||"共有スケジュール")}</strong><small>${(g.memberUids||[]).length}人が参加</small></span><span class="shared-group-arrow">›</span></button>`).join("");
 if(!selectedSharedGroup)return `
 <div class="shared-intro-grid"><section class="content-card shared-create-card"><span class="card-hint">NEW SHARED SPACE</span><h3>共有スケジュールを作成</h3><p>友達と予定をまとめる場所を作ります。</p><form id="sharedCreateForm" class="shared-inline-form"><label for="sharedGroupName">グループ名</label><input id="sharedGroupName" maxlength="30" required placeholder="例：いつものメンバー"><button class="primary-button" type="submit" id="sharedCreateButton">グループを作成</button></form></section>
 <section class="content-card shared-join-card"><span class="card-hint">JOIN WITH CODE</span><h3>招待コードで参加</h3><p>友達から受け取った6文字のコードを入力してください。</p><form id="sharedJoinForm" class="shared-inline-form"><label for="sharedInviteInput">招待コード</label><input id="sharedInviteInput" maxlength="6" required autocomplete="off" placeholder="例：A7K2Q9"><button class="secondary-button shared-join-button" type="submit" id="sharedJoinButton">参加する</button></form></section></div>
 <section class="content-card shared-groups-card"><div class="card-heading"><h3>参加しているグループ</h3><span class="card-hint">YOUR GROUPS</span></div>${groups||'<div class="schedule-empty">まだ参加しているグループはありません。<br>上から作成するか、招待コードで参加してください。</div>'}</section>`;
 const events=sharedEvents.filter(x=>!x.deletedAt).slice().sort((a,b)=>(a.date||"").localeCompare(b.date||"")||(a.time||"").localeCompare(b.time||""));
 const sy=sharedCalendarMonth.getFullYear(),sm=sharedCalendarMonth.getMonth(),sf=new Date(sy,sm,1),so=sf.getDay(),sd=new Date(sy,sm+1,0).getDate();
 const sharedCells=Array.from({length:Math.ceil((so+sd)/7)*7},(_,i)=>{const day=i-so+1;if(day<1||day>sd)return '<div class="calendar-day outside"></div>';const key=dateKey(new Date(sy,sm,day)),count=events.filter(e=>e.date===key).length;return '<button type="button" class="calendar-day '+(key===sharedSelectedDate?'selected ':'')+(key===dateKey(new Date())?'today':'')+'" data-shared-date="'+key+'"><span>'+day+'</span>'+(count?'<i class="calendar-dot"></i>':'')+'</button>';}).join("");
 const selectedSharedEvents=events.filter(e=>e.date===sharedSelectedDate).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
 const eventRows=events.map(e=>`<article class="shared-event-row"><div class="shared-event-date"><strong>${escapeHtml(e.date||"")}</strong><small>${e.time?escapeHtml(e.time):"終日"}</small></div><div class="shared-event-info"><strong>${escapeHtml(e.title||"")}</strong>${e.description?`<p>${escapeHtml(e.description)}</p>`:""}<small>登録：${escapeHtml(sharedMemberName(e.createdBy,e.createdByName))}</small></div><div class="shared-event-actions"><button type="button" data-shared-edit="${escapeHtml(e.id)}">編集</button><button type="button" data-shared-delete="${escapeHtml(e.id)}">削除</button></div></article>`).join("");
 return `<div class="shared-workspace"><div class="shared-group-sidebar content-card"><div class="card-heading"><h3>共有グループ</h3><button type="button" class="text-button" id="sharedBackButton">戻る</button></div>${groups}</div><div class="shared-main-column"><section class="content-card shared-group-header"><div><span class="card-hint">SHARED CALENDAR</span><h2>${escapeHtml(selectedSharedGroup.name||"共有スケジュール")}</h2><p>${(selectedSharedGroup.memberUids||[]).length}人で共有中</p></div><div class="shared-invite-box"><small>招待コード</small><strong>${escapeHtml(selectedSharedGroup.inviteCode||"------")}</strong><button type="button" class="secondary-button" id="copySharedCode">コードをコピー</button></div></section>
 <section class="content-card calendar-card shared-calendar-card"><div class="calendar-heading"><button type="button" class="calendar-nav" id="sharedPrevMonth">‹</button><h3>${scheduleMonthLabel(sharedCalendarMonth)}</h3><button type="button" class="calendar-nav" id="sharedNextMonth">›</button><button type="button" class="calendar-today" id="sharedToday">今日</button></div><div class="calendar-weekdays"><span>日</span><span>月</span><span>火</span><span>水</span><span>木</span><span>金</span><span>土</span></div><div class="calendar-grid">${sharedCells}</div><div class="shared-selected-events"><h3>${escapeHtml(sharedSelectedDate)} の共有予定</h3>${selectedSharedEvents.length?selectedSharedEvents.map(e=>'<div class="shared-calendar-event"><strong>'+escapeHtml(e.time||"終日")+'　'+escapeHtml(e.title)+'</strong><small>登録：'+escapeHtml(sharedMemberName(e.createdBy,e.createdByName))+'</small></div>').join(""):'<p class="schedule-empty">この日の共有予定はありません。</p>'}</div></section><section class="content-card shared-add-card"><div class="card-heading"><h3>予定を追加</h3><span class="card-hint">ADD TO GROUP</span></div><form id="sharedEventForm" class="shared-event-form"><div class="shared-event-fields"><div><label for="sharedEventTitle">予定名</label><input id="sharedEventTitle" maxlength="80" required placeholder="例：土曜日に集合！"></div><div><label for="sharedEventDate">日付</label><input id="sharedEventDate" type="date" required value="${dateKey(new Date())}"></div><div><label for="sharedEventTime">時刻（任意）</label><input id="sharedEventTime" type="time"></div></div><label for="sharedEventDescription">メモ（任意）</label><textarea id="sharedEventDescription" rows="2" maxlength="300" placeholder="集合場所や持ち物など"></textarea><div class="shared-form-actions"><button type="submit" class="primary-button" id="sharedEventSubmit">${sharedEditingEventId?"変更を保存":"共有予定を追加"}</button><button type="button" class="secondary-button ${sharedEditingEventId?"":"hidden"}" id="sharedEventCancel">キャンセル</button></div></form></section>
 <section class="content-card shared-events-card"><div class="card-heading"><h3>みんなの予定</h3><span class="card-hint">GROUP EVENTS</span></div><div class="shared-events-list">${eventRows||'<div class="schedule-empty">共有予定はまだありません。<br>最初の予定を追加してみましょう。</div>'}</div></section>${renderSharedExtras()}</div></div>`;
}

function sharedMemberName(uid,fallback="メンバー"){return sharedMemberProfiles.find(member=>member.id===uid)?.displayName||fallback||"メンバー";}
async function syncSharedMemberProfiles(){
 if(!currentUser)return;
 try{
  const snap=await getDocs(query(collection(db,"sharedGroups"),where("memberUids","array-contains",currentUser.uid)));
  await Promise.all(snap.docs.map(group=>setDoc(doc(db,"sharedGroups",group.id,"members",currentUser.uid),{displayName:profileData.displayName||currentUser.displayName||"メンバー",updatedAt:serverTimestamp()},{merge:true})));
 }catch(error){console.warn("Shared member name sync failed:",error);}
}
function renderSharedExtras(){
 const tasks=sharedTasks.filter(x=>!x.deletedAt).map(t=>'<div class="group-shared-row"><label><input type="checkbox" data-group-task-toggle="'+escapeHtml(t.id)+'" '+(t.completed?'checked':'')+'><span class="'+(t.completed?'is-done':'')+'">'+escapeHtml(t.title)+'</span></label><small>'+(t.dueDate?escapeHtml(t.dueDate):'期限なし')+' · '+escapeHtml(sharedMemberName(t.createdBy,t.createdByName))+'</small>'+(t.createdBy===currentUser.uid||selectedSharedGroup.ownerUid===currentUser.uid?'<button type="button" data-group-task-delete="'+escapeHtml(t.id)+'">削除</button>':'')+'</div>').join('');
 const habits=sharedHabits.filter(x=>!x.deletedAt).map(h=>'<div class="group-shared-row"><label><input type="checkbox" data-group-habit-toggle="'+escapeHtml(h.id)+'" '+(sharedHabitDoneIds.has(h.id)?'checked':'')+'><span>'+escapeHtml(h.title)+'</span></label><small>'+escapeHtml(h.category||'共有習慣')+' · '+escapeHtml(sharedMemberName(h.createdBy,h.createdByName))+'</small>'+(h.createdBy===currentUser.uid||selectedSharedGroup.ownerUid===currentUser.uid?'<button type="button" data-group-habit-delete="'+escapeHtml(h.id)+'">削除</button>':'')+'</div>').join('');
 const members=(selectedSharedGroup.memberUids||[]).map(uid=>{const member=sharedMemberProfiles.find(x=>x.id===uid);const name=member?.displayName|| (uid===currentUser.uid?(profileData.displayName||currentUser.displayName):"メンバー");return '<div class="group-member-card"><span class="group-member-avatar">'+escapeHtml((name||"？").trim().slice(0,1).toUpperCase())+'</span><span class="group-member-name">'+escapeHtml(name||"メンバー")+(uid===currentUser.uid?'（あなた）':'')+'</span><small>'+(uid===selectedSharedGroup.ownerUid?"管理者":"参加者")+'</small></div>';}).join('');
 return '<section class="content-card group-data-panel"><div class="card-heading"><h3>共有タスク</h3><span class="card-hint">GROUP TASKS</span></div><form id="sharedTaskForm" class="group-inline-form"><input id="sharedTaskTitle" maxlength="80" required placeholder="みんなでやること"><input id="sharedTaskDue" type="date"><button class="primary-button" type="submit">追加</button></form><div class="group-shared-list">'+(tasks||'<p class="schedule-empty">共有タスクはまだありません。</p>')+'</div></section>' +
 '<section class="content-card group-data-panel"><div class="card-heading"><h3>共有習慣</h3><span class="card-hint">GROUP HABITS</span></div><form id="sharedHabitForm" class="group-inline-form"><input id="sharedHabitTitle" maxlength="60" required placeholder="みんなで続ける習慣"><input id="sharedHabitCategory" maxlength="20" placeholder="カテゴリー"><button class="primary-button" type="submit">追加</button></form><div class="group-shared-list">'+(habits||'<p class="schedule-empty">共有習慣はまだありません。</p>')+'</div></section>' +
 '<section class="content-card group-data-panel"><div class="card-heading"><h3>グループメンバー</h3><span class="card-hint">MEMBERS</span></div><div class="group-member-list">'+(members||'<p class="schedule-empty">メンバー情報がありません。</p>')+'</div>'+(selectedSharedGroup.ownerUid!==currentUser.uid?'<button type="button" class="secondary-button" id="leaveSharedGroup">このグループから退出</button>':'<p class="muted group-owner-note">管理者はメンバーがいる間は退出できません。</p>')+'</section>';
}
function sharedGroupRef(id){return doc(db,"sharedGroups",id);}
function sharedEventRef(id){return collection(db,"sharedGroups",id,"events");}
function stopSharedData(){sharedDataUnsubs.forEach(fn=>fn());sharedDataUnsubs=[];sharedTasks=[];sharedHabits=[];sharedMemberProfiles=[];sharedHabitDoneIds=new Set();}
function stopSharedEvents(){if(sharedEventsUnsubscribe){sharedEventsUnsubscribe();sharedEventsUnsubscribe=null;}stopSharedData();sharedEvents=[];}
function bindSharedEvents(){
 document.querySelectorAll("[data-schedule-mode]").forEach(button=>button.addEventListener("click",()=>{scheduleMode=button.dataset.scheduleMode;stopSharedEvents();selectedSharedGroup=null;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();if(scheduleMode==="shared")loadSharedGroups();}));
 $("sharedCreateForm")?.addEventListener("submit",async event=>{event.preventDefault();const name=$("sharedGroupName").value.trim();if(!name)return;const btn=$("sharedCreateButton");btn.disabled=true;btn.textContent="作成中...";let groupRef=null;try{let code="";for(let i=0;i<10;i++){code=Array.from(crypto.getRandomValues(new Uint8Array(6)),v=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[v%32]).join("");if(!(await getDoc(doc(db,"inviteCodes",code))).exists())break;code="";}if(!code)throw new Error("code-generation-failed");groupRef=doc(collection(db,"sharedGroups"));const groupData={name,ownerUid:currentUser.uid,memberUids:[currentUser.uid],inviteCode:code,createdAt:serverTimestamp()};await setDoc(groupRef,groupData);await setDoc(doc(db,"sharedGroups",groupRef.id,"members",currentUser.uid),{displayName:profileData.displayName||currentUser.displayName||"メンバー",updatedAt:serverTimestamp()});await setDoc(doc(db,"inviteCodes",code),{groupId:groupRef.id,createdAt:serverTimestamp()});selectedSharedGroup={id:groupRef.id,...groupData};showToast("共有グループを作成しました");await loadSharedGroups();}catch(error){console.error("Shared group create failed:",error);if(groupRef)try{await deleteDoc(groupRef);}catch(cleanupError){console.error(cleanupError);}showToast("作成できませんでした。Firestoreルールを更新したか確認してください。");btn.disabled=false;btn.textContent="グループを作成";}});
 $("sharedJoinForm")?.addEventListener("submit",async event=>{event.preventDefault();const code=$("sharedInviteInput").value.trim().toUpperCase();if(!/^[A-HJ-NP-Z2-9]{6}$/.test(code))return showToast("6文字の招待コードを確認してください。");const btn=$("sharedJoinButton");btn.disabled=true;btn.textContent="参加中...";try{const codeSnap=await getDoc(doc(db,"inviteCodes",code));if(!codeSnap.exists())throw new Error("invalid-code");const groupId=codeSnap.data().groupId;await updateDoc(sharedGroupRef(groupId),{memberUids:arrayUnion(currentUser.uid),joinCode:code});await setDoc(doc(db,"sharedGroups",groupId,"members",currentUser.uid),{displayName:profileData.displayName||currentUser.displayName||"メンバー",updatedAt:serverTimestamp()});showToast("共有グループに参加しました");selectedSharedGroup=null;await loadSharedGroups();}catch(error){console.error("Shared group join failed:",error);showToast(error.message==="invalid-code"?"招待コードが見つかりません。":"参加できませんでした。コードとFirestoreルールを確認してください。");btn.disabled=false;btn.textContent="参加する";}});
 $("sharedBackButton")?.addEventListener("click",()=>{selectedSharedGroup=null;stopSharedEvents();$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();loadSharedGroups();});
 document.querySelectorAll("[data-shared-group]").forEach(button=>button.addEventListener("click",()=>{const group=sharedGroups.find(g=>g.id===button.dataset.sharedGroup);if(!group)return;selectedSharedGroup=group;sharedEditingEventId=null;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();subscribeSharedEvents();}));
   $("sharedTaskForm")?.addEventListener("submit",async event=>{event.preventDefault();const title=$("sharedTaskTitle").value.trim();if(!title||!selectedSharedGroup)return;const btn=event.submitter;btn.disabled=true;try{await addDoc(collection(db,"sharedGroups",selectedSharedGroup.id,"tasks"),{title,dueDate:$("sharedTaskDue").value||"",completed:false,createdBy:currentUser.uid,createdByName:profileData.displayName||"メンバー",createdAt:serverTimestamp(),updatedAt:serverTimestamp()});$("sharedTaskTitle").value="";$("sharedTaskDue").value="";showToast("共有タスクを追加しました");}catch(e){console.error(e);showToast("共有タスクを追加できませんでした。ルールを確認してください。");}finally{btn.disabled=false;}});
  document.querySelectorAll("[data-group-task-toggle]").forEach(b=>b.addEventListener("change",async()=>{try{await updateDoc(doc(db,"sharedGroups",selectedSharedGroup.id,"tasks",b.dataset.groupTaskToggle),{completed:b.checked,updatedAt:serverTimestamp()});}catch(e){console.error(e);showToast("更新できませんでした。");b.checked=!b.checked;}}));
  document.querySelectorAll("[data-group-task-delete]").forEach(b=>b.addEventListener("click",async()=>{const item=sharedTasks.find(x=>x.id===b.dataset.groupTaskDelete);if(!item||!confirm("この共有タスクを削除しますか？"))return;try{await updateDoc(doc(db,"sharedGroups",selectedSharedGroup.id,"tasks",item.id),{deletedAt:serverTimestamp(),updatedAt:serverTimestamp()});showToast("共有タスクを削除しました");}catch(e){console.error(e);showToast("削除できませんでした。");}}));
  $("sharedHabitForm")?.addEventListener("submit",async event=>{event.preventDefault();const title=$("sharedHabitTitle").value.trim();if(!title||!selectedSharedGroup)return;const btn=event.submitter;btn.disabled=true;try{await addDoc(collection(db,"sharedGroups",selectedSharedGroup.id,"habits"),{title,category:$("sharedHabitCategory").value.trim()||"共有習慣",createdBy:currentUser.uid,createdByName:profileData.displayName||"メンバー",createdAt:serverTimestamp(),updatedAt:serverTimestamp()});$("sharedHabitTitle").value="";$("sharedHabitCategory").value="";showToast("共有習慣を追加しました");}catch(e){console.error(e);showToast("共有習慣を追加できませんでした。ルールを確認してください。");}finally{btn.disabled=false;}});
  document.querySelectorAll("[data-group-habit-toggle]").forEach(b=>b.addEventListener("change",async()=>{const id=b.dataset.groupHabitToggle,ref=doc(db,"sharedGroups",selectedSharedGroup.id,"habitLogs",id+"_"+dateKey(new Date()));try{if(b.checked)await setDoc(ref,{habitId:id,date:dateKey(new Date()),completedBy:currentUser.uid,completedAt:serverTimestamp()});else await deleteDoc(ref);}catch(e){console.error(e);showToast("習慣を記録できませんでした。");b.checked=!b.checked;}}));
  document.querySelectorAll("[data-group-habit-delete]").forEach(b=>b.addEventListener("click",async()=>{const item=sharedHabits.find(x=>x.id===b.dataset.groupHabitDelete);if(!item||!confirm("この共有習慣を削除しますか？"))return;try{await updateDoc(doc(db,"sharedGroups",selectedSharedGroup.id,"habits",item.id),{deletedAt:serverTimestamp(),updatedAt:serverTimestamp()});showToast("共有習慣を削除しました");}catch(e){console.error(e);showToast("削除できませんでした。");}}));
  $("leaveSharedGroup")?.addEventListener("click",async()=>{if(!selectedSharedGroup||!confirm("このグループから退出しますか？共有データはグループに残ります。"))return;try{await updateDoc(sharedGroupRef(selectedSharedGroup.id),{memberUids:arrayRemove(currentUser.uid)});stopSharedEvents();selectedSharedGroup=null;await loadSharedGroups();showToast("グループから退出しました");}catch(e){console.error(e);showToast("退出できませんでした。Firestoreルールを更新してください。");}});
  $("copySharedCode")?.addEventListener("click",()=>{const code=selectedSharedGroup?.inviteCode;if(code){if(navigator.clipboard?.writeText)navigator.clipboard.writeText(code).then(()=>showToast("招待コードをコピーしました")).catch(()=>showToast("招待コード："+code));else showToast("招待コード："+code);}});
 $("sharedEventCancel")?.addEventListener("click",()=>{sharedEditingEventId=null;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();});
 $("sharedEventForm")?.addEventListener("submit",async event=>{event.preventDefault();if(!selectedSharedGroup)return;const title=$("sharedEventTitle").value.trim(),date=$("sharedEventDate").value;if(!title||!date)return;const payload={title,date,time:$("sharedEventTime").value||"",description:$("sharedEventDescription").value.trim(),updatedAt:serverTimestamp()};const btn=$("sharedEventSubmit");btn.disabled=true;btn.textContent="保存中...";try{if(sharedEditingEventId){await updateDoc(doc(db,"sharedGroups",selectedSharedGroup.id,"events",sharedEditingEventId),payload);sharedEditingEventId=null;showToast("共有予定を更新しました");}else{await addDoc(sharedEventRef(selectedSharedGroup.id),{...payload,createdBy:currentUser.uid,createdByName:profileData.displayName||currentUser.displayName||"メンバー",createdAt:serverTimestamp()});showToast("共有予定を追加しました");}$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();subscribeSharedEvents();}catch(error){console.error("Shared event save failed:",error);showToast("保存できませんでした。Firestoreルールを確認してください。");btn.disabled=false;btn.textContent="保存する";}});
 document.querySelectorAll("[data-shared-edit]").forEach(button=>button.addEventListener("click",()=>{const e=sharedEvents.find(x=>x.id===button.dataset.sharedEdit);if(!e)return;sharedEditingEventId=e.id;$("sharedEventTitle").value=e.title||"";$("sharedEventDate").value=e.date||dateKey(new Date());$("sharedEventTime").value=e.time||"";$("sharedEventDescription").value=e.description||"";$("sharedEventSubmit").textContent="変更を保存";$("sharedEventCancel").classList.remove("hidden");$("sharedEventForm").scrollIntoView({behavior:"smooth",block:"center"});}));
 document.querySelectorAll("[data-shared-delete]").forEach(button=>button.addEventListener("click",async()=>{const e=sharedEvents.find(x=>x.id===button.dataset.sharedDelete);if(!e||!confirm("「"+e.title+"」を削除しますか？"))return;try{await updateDoc(doc(db,"sharedGroups",selectedSharedGroup.id,"events",e.id),{deletedAt:serverTimestamp(),updatedAt:serverTimestamp()});showToast("共有予定を削除しました");}catch(error){console.error(error);showToast("削除できませんでした。");}}));
}
async function loadSharedGroups(){if(!currentUser)return;try{const q=query(collection(db,"sharedGroups"),where("memberUids","array-contains",currentUser.uid));const snap=await getDocs(q);sharedGroups=snap.docs.map(d=>({id:d.id,...d.data()}));if(selectedSharedGroup)selectedSharedGroup=sharedGroups.find(g=>g.id===selectedSharedGroup.id)||null;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();if(selectedSharedGroup)subscribeSharedEvents();}catch(error){console.error("Shared groups load failed:",error);showToast("共有グループを読み込めません。Firestoreルールを確認してください。");}}
function subscribeSharedEvents(){stopSharedEvents();if(!selectedSharedGroup)return;const gid=selectedSharedGroup.id;sharedEvents=[];sharedMemberProfiles=[];const myMemberRef=doc(db,"sharedGroups",gid,"members",currentUser.uid);getDoc(myMemberRef).then(snap=>{if(!snap.exists())return setDoc(myMemberRef,{displayName:profileData.displayName||currentUser.displayName||"メンバー",updatedAt:serverTimestamp()});}).catch(error=>console.warn("Shared member profile sync failed:",error));sharedDataUnsubs.push(onSnapshot(collection(db,"sharedGroups",gid,"members"),snap=>{sharedMemberProfiles=snap.docs.map(d=>({id:d.id,...d.data()}));if($("pageTitle").textContent==="スケジュール"&&scheduleMode==="shared"&&selectedSharedGroup?.id===gid){$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}},error=>{console.error(error);showToast("メンバー情報を読み込めませんでした。");}));sharedEventsUnsubscribe=onSnapshot(sharedEventRef(gid),snap=>{sharedEvents=snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt);if($("pageTitle").textContent==="スケジュール"&&scheduleMode==="shared"&&selectedSharedGroup?.id===gid){$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}},error=>{console.error("Shared events listener failed:",error);showToast("共有予定を受信できませんでした。");});sharedDataUnsubs.push(onSnapshot(collection(db,"sharedGroups",gid,"tasks"),snap=>{sharedTasks=snap.docs.map(d=>({id:d.id,...d.data()}));if($("pageTitle").textContent==="スケジュール"&&scheduleMode==="shared"&&selectedSharedGroup?.id===gid){$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}},error=>{console.error(error);showToast("共有タスクを読み込めませんでした。");}));sharedDataUnsubs.push(onSnapshot(collection(db,"sharedGroups",gid,"habits"),snap=>{sharedHabits=snap.docs.map(d=>({id:d.id,...d.data()}));if($("pageTitle").textContent==="スケジュール"&&scheduleMode==="shared"&&selectedSharedGroup?.id===gid){$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}},error=>{console.error(error);showToast("共有習慣を読み込めませんでした。");}));sharedDataUnsubs.push(onSnapshot(query(collection(db,"sharedGroups",gid,"habitLogs"),where("date","==",dateKey(new Date()))),snap=>{sharedHabitDoneIds=new Set(snap.docs.map(d=>d.data().habitId));if($("pageTitle").textContent==="スケジュール"&&scheduleMode==="shared"&&selectedSharedGroup?.id===gid){$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}},error=>{console.error(error);showToast("共有習慣の記録を読み込めませんでした。");}));}
async function loadSchedule(){const token=++scheduleLoadToken;try{const snap=await getDocs(eventCollection());if(token!==scheduleLoadToken||$("pageTitle").textContent!=="スケジュール")return;scheduleItems=snap.docs.map(x=>({id:x.id,...x.data()})).filter(x=>!x.deletedAt);$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}catch(error){console.error("Schedule load failed:",error);const area=$("scheduleEventList");if(area)area.innerHTML='<div class="task-empty"><strong>予定を読み込めませんでした</strong><p>通信状態を確認して、もう一度お試しください。</p><button type="button" id="retrySchedule" class="secondary-button">再読み込み</button></div>';$("retrySchedule")?.addEventListener("click",loadSchedule);}}
function resetScheduleForm(){editingEventId=null;$("scheduleForm")?.reset();if($("eventDate"))$("eventDate").value=selectedScheduleDate;$("scheduleFormHeading").textContent="新しい予定";$("eventSubmitButton").textContent="予定を保存";$("scheduleFormCard").classList.add("hidden");}
function openScheduleForm(id=null){editingEventId=id;$("scheduleFormCard").classList.remove("hidden");if(id){const e=scheduleItems.find(x=>x.id===id);if(!e)return;$("eventTitle").value=e.title||"";$("eventDate").value=e.date||selectedScheduleDate;$("eventTime").value=e.time||"";$("eventCategory").value=e.category||"personal";$("eventDescription").value=e.description||"";$("scheduleFormHeading").textContent="予定を編集";$("eventSubmitButton").textContent="変更を保存";}else{$("scheduleForm").reset();$("eventDate").value=selectedScheduleDate;$("eventCategory").value="personal";$("scheduleFormHeading").textContent="新しい予定";$("eventSubmitButton").textContent="予定を保存";}$("scheduleFormCard").scrollIntoView({behavior:"smooth",block:"center"});$("eventTitle").focus();}
function bindScheduleEvents(){
 bindSharedEvents();
 if(scheduleMode==="shared")return;
 $("schedulePrevMonth").addEventListener("click",()=>{scheduleMonth=new Date(scheduleMonth.getFullYear(),scheduleMonth.getMonth()-1,1);$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();});
 $("scheduleNextMonth").addEventListener("click",()=>{scheduleMonth=new Date(scheduleMonth.getFullYear(),scheduleMonth.getMonth()+1,1);$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();});
 $("scheduleToday").addEventListener("click",()=>{const d=new Date();scheduleMonth=new Date(d.getFullYear(),d.getMonth(),1);selectedScheduleDate=dateKey(d);$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();});
 document.querySelectorAll("[data-calendar-date]").forEach(b=>b.addEventListener("click",()=>{selectedScheduleDate=b.dataset.calendarDate;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}));
 $("scheduleAddButton").addEventListener("click",()=>openScheduleForm());$("eventCancelButton").addEventListener("click",resetScheduleForm);
 document.querySelectorAll("[data-event-edit]").forEach(b=>b.addEventListener("click",()=>openScheduleForm(b.dataset.eventEdit)));
 document.querySelectorAll("[data-event-delete]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.eventDelete,e=scheduleItems.find(x=>x.id===id);if(!e||!confirm("「"+e.title+"」を削除しますか？"))return;try{await updateDoc(doc(db,"users",currentUser.uid,"events",id),{deletedAt:serverTimestamp(),updatedAt:serverTimestamp()});scheduleItems=scheduleItems.filter(x=>x.id!==id);$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();showToast("予定を削除しました");}catch(error){console.error(error);showToast("削除できませんでした。通信状態を確認してください。");}}));
 $("scheduleForm").addEventListener("submit",async event=>{event.preventDefault();const title=$("eventTitle").value.trim(),date=$("eventDate").value;if(!title||!date)return showToast("予定名と日付を入力してください。");const payload={title,date,time:$("eventTime").value||"",category:$("eventCategory").value,description:$("eventDescription").value.trim(),updatedAt:serverTimestamp()},btn=$("eventSubmitButton");btn.disabled=true;btn.textContent="保存中...";try{if(editingEventId){await updateDoc(doc(db,"users",currentUser.uid,"events",editingEventId),payload);scheduleItems=scheduleItems.map(x=>x.id===editingEventId?{...x,...payload}:x);showToast("予定を更新しました");}else{const ref=await addDoc(eventCollection(),{...payload,createdAt:serverTimestamp()});scheduleItems.push({id:ref.id,...payload});showToast("予定を追加しました");}selectedScheduleDate=date;scheduleMonth=dateFromKey(date);$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}catch(error){console.error("Event save failed:",error);showToast("保存できませんでした。Firestoreルールを確認してください。");btn.disabled=false;btn.textContent=editingEventId?"変更を保存":"予定を保存";}});
}


function habitCollection(){return collection(db,"users",currentUser.uid,"habits");}
function habitLogCollection(){return collection(db,"users",currentUser.uid,"habitLogs");}
function goalCollection(){return collection(db,"users",currentUser.uid,"goals");}
function renderHabits(){
 const today=dateKey(new Date());
 const done=habitItems.filter(h=>habitDoneIds.has(h.id)).length;
 const progress=habitItems.length?Math.round(done/habitItems.length*100):0;
 const habitRows=habitItems.map(h=>`<article class="habit-row ${habitDoneIds.has(h.id)?"is-done":""}"><button type="button" class="habit-check ${habitDoneIds.has(h.id)?"checked":""}" data-habit-toggle="${escapeHtml(h.id)}" aria-label="${habitDoneIds.has(h.id)?"完了を取り消す":"習慣を完了にする"}">${habitDoneIds.has(h.id)?"✓":""}</button><div class="habit-row-main"><strong>${escapeHtml(h.title)}</strong>${h.description?`<p>${escapeHtml(h.description)}</p>`:""}<small>${escapeHtml(h.category||"毎日の習慣")}</small></div><div class="habit-row-actions"><button type="button" data-habit-edit="${escapeHtml(h.id)}">編集</button><button type="button" data-habit-delete="${escapeHtml(h.id)}">削除</button></div></article>`).join("");
 const goals=goalItems.map(g=>`<article class="goal-row"><div class="goal-row-top"><div><strong>${escapeHtml(g.title)}</strong>${g.targetDate?`<small>目標日：${escapeHtml(g.targetDate)}</small>`:""}</div><span class="goal-percent">${Number(g.progress)||0}%</span></div>${g.description?`<p>${escapeHtml(g.description)}</p>`:""}<div class="goal-progress-track"><span style="width:${Math.max(0,Math.min(100,Number(g.progress)||0))}%"></span></div><div class="goal-row-bottom"><input type="range" min="0" max="100" step="5" value="${Math.max(0,Math.min(100,Number(g.progress)||0))}" data-goal-progress="${escapeHtml(g.id)}" aria-label="目標の進捗"><div class="goal-row-actions"><button type="button" data-goal-edit="${escapeHtml(g.id)}">編集</button><button type="button" data-goal-delete="${escapeHtml(g.id)}">削除</button></div></div></article>`).join("");
 return `<div class="section-intro"><h2>習慣と目標を育てよう</h2><p>毎日の小さな行動を記録し、達成したいことの進み具合を見える化します。</p></div>
 <div class="habit-tabs"><button type="button" data-habit-tab="habits" class="${habitTab==="habits"?"active":""}">毎日の習慣</button><button type="button" data-habit-tab="goals" class="${habitTab==="goals"?"active":""}">目標管理</button></div>
 ${habitTab==="habits"?`<div class="habit-overview"><div><span class="card-hint">TODAY'S PROGRESS</span><strong>${done}<small> / ${habitItems.length} 完了</small></strong></div><div class="habit-progress-track"><span style="width:${progress}%"></span></div><span class="habit-progress-label">${progress}%</span></div>
 <section class="content-card habit-form-card"><div class="card-heading"><h3>${editingHabitId?"習慣を編集":"新しい習慣を追加"}</h3><span class="card-hint">DAILY HABIT</span></div><form id="habitForm" class="habit-form"><div class="habit-form-fields"><div><label for="habitTitle">習慣名</label><input id="habitTitle" maxlength="60" required placeholder="例：毎日10分読書する"></div><div><label for="habitCategory">カテゴリー</label><select id="habitCategory"><option>勉強</option><option>健康</option><option>生活</option><option>趣味</option><option>その他</option></select></div></div><label for="habitDescription">メモ（任意）</label><input id="habitDescription" maxlength="160" placeholder="続けるための小さなコツなど"><div class="habit-form-actions"><button type="submit" class="primary-button" id="habitSubmit">${editingHabitId?"変更を保存":"習慣を追加"}</button><button type="button" class="secondary-button ${editingHabitId?"":"hidden"}" id="habitCancel">キャンセル</button></div></form></section>
 <section class="content-card habit-list-card"><div class="card-heading"><h3>今日の習慣</h3><span class="card-hint">${new Intl.DateTimeFormat("ja-JP",{month:"long",day:"numeric",weekday:"short"}).format(new Date())}</span></div><div class="habit-list">${habitRows||'<div class="schedule-empty">まだ習慣がありません。<br>上から最初の習慣を追加しましょう。</div>'}</div></section>`:
 `<section class="content-card goal-form-card"><div class="card-heading"><h3>${editingGoalId?"目標を編集":"新しい目標を設定"}</h3><span class="card-hint">SET A GOAL</span></div><form id="goalForm" class="goal-form"><div class="goal-form-fields"><div><label for="goalTitle">目標</label><input id="goalTitle" maxlength="80" required placeholder="例：英単語を300個覚える"></div><div><label for="goalDate">目標日（任意）</label><input id="goalDate" type="date"></div></div><label for="goalDescription">達成したい理由・メモ</label><textarea id="goalDescription" rows="2" maxlength="240" placeholder="目標についてメモしておこう"></textarea><div class="goal-form-actions"><button type="submit" class="primary-button" id="goalSubmit">${editingGoalId?"変更を保存":"目標を追加"}</button><button type="button" class="secondary-button ${editingGoalId?"":"hidden"}" id="goalCancel">キャンセル</button></div></form></section>
 <section class="content-card goal-list-card"><div class="card-heading"><h3>自分の目標</h3><span class="card-hint">${goalItems.length} GOALS</span></div><div class="goal-list">${goals||'<div class="schedule-empty">目標はまだありません。<br>達成したいことを一つ登録してみましょう。</div>'}</div></section>`}`;
}
async function loadHabits(){
 const token=++habitLoadToken;if(!currentUser)return;
 try{const today=dateKey(new Date());const [habitsSnap,logsSnap,goalsSnap]=await Promise.all([getDocs(habitCollection()),getDocs(query(habitLogCollection(),where("date","==",today))),getDocs(goalCollection())]);if(token!==habitLoadToken)return;habitItems=habitsSnap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt).sort((a,b)=>(a.createdAt?.seconds||0)-(b.createdAt?.seconds||0));habitDoneIds=new Set(logsSnap.docs.map(d=>d.data().habitId));goalItems=goalsSnap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt).sort((a,b)=>(a.createdAt?.seconds||0)-(b.createdAt?.seconds||0));$("pageContent").innerHTML=renderHabits();bindHabitEvents();}catch(error){console.error("Habits load failed:",error);$("pageContent").innerHTML='<div class="content-card task-empty"><strong>習慣・目標を読み込めませんでした</strong><p>通信状態を確認して、もう一度お試しください。</p><button type="button" id="retryHabits" class="secondary-button">再読み込み</button></div>';$("retryHabits")?.addEventListener("click",loadHabits);}
}
function resetHabitForm(){editingHabitId=null;const form=$("habitForm");if(form){form.reset();$("habitSubmit").textContent="習慣を追加";$("habitCancel").classList.add("hidden");}}
function resetGoalForm(){editingGoalId=null;const form=$("goalForm");if(form){form.reset();$("goalSubmit").textContent="目標を追加";$("goalCancel").classList.add("hidden");}}
function bindHabitEvents(){
 document.querySelectorAll("[data-habit-tab]").forEach(b=>b.addEventListener("click",()=>{habitTab=b.dataset.habitTab;editingHabitId=null;editingGoalId=null;$("pageContent").innerHTML=renderHabits();bindHabitEvents();}));
 $("habitForm")?.addEventListener("submit",async event=>{event.preventDefault();const title=$("habitTitle").value.trim();if(!title)return;const payload={title,category:$("habitCategory").value,description:$("habitDescription").value.trim(),updatedAt:serverTimestamp()};const btn=$("habitSubmit");btn.disabled=true;try{if(editingHabitId){await updateDoc(doc(db,"users",currentUser.uid,"habits",editingHabitId),payload);habitItems=habitItems.map(h=>h.id===editingHabitId?{...h,...payload}:h);showToast("習慣を更新しました");}else{const ref=await addDoc(habitCollection(),{...payload,createdAt:serverTimestamp()});habitItems.push({id:ref.id,...payload});showToast("習慣を追加しました");}editingHabitId=null;$("pageContent").innerHTML=renderHabits();bindHabitEvents();}catch(error){console.error(error);showToast("保存できませんでした。");btn.disabled=false;}});
 $("habitCancel")?.addEventListener("click",()=>{resetHabitForm();});
 document.querySelectorAll("[data-habit-edit]").forEach(b=>b.addEventListener("click",()=>{const h=habitItems.find(x=>x.id===b.dataset.habitEdit);if(!h)return;editingHabitId=h.id;$("habitTitle").value=h.title||"";$("habitCategory").value=h.category||"その他";$("habitDescription").value=h.description||"";$("habitSubmit").textContent="変更を保存";$("habitCancel").classList.remove("hidden");$("habitForm").scrollIntoView({behavior:"smooth",block:"center"});}));
 document.querySelectorAll("[data-habit-delete]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.habitDelete,h=habitItems.find(x=>x.id===id);if(!h||!confirm("「"+h.title+"」を削除しますか？"))return;try{await updateDoc(doc(db,"users",currentUser.uid,"habits",id),{deletedAt:serverTimestamp(),updatedAt:serverTimestamp()});const logs=await getDocs(query(habitLogCollection(),where("habitId","==",id)));await Promise.all(logs.docs.map(d=>deleteDoc(d.ref)));habitItems=habitItems.filter(x=>x.id!==id);habitDoneIds.delete(id);$("pageContent").innerHTML=renderHabits();bindHabitEvents();showToast("習慣を削除しました");}catch(error){console.error(error);showToast("削除できませんでした。");}}));
 document.querySelectorAll("[data-habit-toggle]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.habitToggle,logId=id+"_"+dateKey(new Date()),ref=doc(db,"users",currentUser.uid,"habitLogs",logId),done=habitDoneIds.has(id);b.disabled=true;try{if(done){await deleteDoc(ref);habitDoneIds.delete(id);}else{await setDoc(ref,{habitId:id,date:dateKey(new Date()),completedAt:serverTimestamp()});habitDoneIds.add(id);}const y=window.scrollY;$("pageContent").innerHTML=renderHabits();bindHabitEvents();window.scrollTo(0,y);}catch(error){console.error(error);showToast("記録できませんでした。");b.disabled=false;}}));
 $("goalForm")?.addEventListener("submit",async event=>{event.preventDefault();const title=$("goalTitle").value.trim();if(!title)return;const payload={title,targetDate:$("goalDate").value||"",description:$("goalDescription").value.trim(),updatedAt:serverTimestamp()};const btn=$("goalSubmit");btn.disabled=true;try{if(editingGoalId){await updateDoc(doc(db,"users",currentUser.uid,"goals",editingGoalId),payload);goalItems=goalItems.map(g=>g.id===editingGoalId?{...g,...payload}:g);showToast("目標を更新しました");}else{const ref=await addDoc(goalCollection(),{...payload,progress:0,createdAt:serverTimestamp()});goalItems.push({id:ref.id,...payload,progress:0});showToast("目標を追加しました");}editingGoalId=null;$("pageContent").innerHTML=renderHabits();bindHabitEvents();}catch(error){console.error(error);showToast("保存できませんでした。");btn.disabled=false;}});
 $("goalCancel")?.addEventListener("click",()=>resetGoalForm());
 document.querySelectorAll("[data-goal-edit]").forEach(b=>b.addEventListener("click",()=>{const g=goalItems.find(x=>x.id===b.dataset.goalEdit);if(!g)return;editingGoalId=g.id;$("goalTitle").value=g.title||"";$("goalDate").value=g.targetDate||"";$("goalDescription").value=g.description||"";$("goalSubmit").textContent="変更を保存";$("goalCancel").classList.remove("hidden");$("goalForm").scrollIntoView({behavior:"smooth",block:"center"});}));
 document.querySelectorAll("[data-goal-delete]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.goalDelete,g=goalItems.find(x=>x.id===id);if(!g||!confirm("「"+g.title+"」を削除しますか？"))return;try{await updateDoc(doc(db,"users",currentUser.uid,"goals",id),{deletedAt:serverTimestamp(),updatedAt:serverTimestamp()});goalItems=goalItems.filter(x=>x.id!==id);$("pageContent").innerHTML=renderHabits();bindHabitEvents();showToast("目標を削除しました");}catch(error){console.error(error);showToast("削除できませんでした。");}}));
 document.querySelectorAll("[data-goal-progress]").forEach(input=>input.addEventListener("change",async()=>{const id=input.dataset.goalProgress,value=Number(input.value);input.disabled=true;try{await updateDoc(doc(db,"users",currentUser.uid,"goals",id),{progress:value,updatedAt:serverTimestamp()});goalItems=goalItems.map(g=>g.id===id?{...g,progress:value}:g);$("pageContent").innerHTML=renderHabits();bindHabitEvents();showToast("進捗を更新しました");}catch(error){console.error(error);showToast("進捗を保存できませんでした。");input.disabled=false;}}));
}



const homeLabels={stats:"今日の状況カード",events:"今日の予定",tasks:"やること",habits:"今日の習慣",money:"今月のお金",shortcuts:"機能ショートカット"};
async function loadHomePrefs(){try{const s=await getDoc(doc(db,"users",currentUser.uid,"settings","homeDashboard"));if(s.exists()){const p=s.data();homePrefs={visible:Array.isArray(p.visible)?p.visible:homePrefs.visible,order:Array.isArray(p.order)?p.order:homePrefs.order};}}catch(e){console.error(e);}applyHomePrefs();}
function applyHomePrefs(){const root=$("pageContent");if(!root)return;root.querySelectorAll("[data-home-widget]").forEach(el=>el.style.display=homePrefs.visible.includes(el.dataset.homeWidget)?"":"none");const dashboard=$("dashboardContent"),grid=dashboard?.querySelector(".dashboard-grid");if(grid){const cards=[...grid.querySelectorAll("[data-home-widget]")];cards.sort((a,b)=>homePrefs.order.indexOf(a.dataset.homeWidget)-homePrefs.order.indexOf(b.dataset.homeWidget)).forEach(el=>grid.appendChild(el));}}
function renderHomePrefs(){const p=$("homeCustomizePanel");if(!p)return;const keys=homePrefs.order.filter(k=>homeLabels[k]);p.innerHTML='<div class="card-heading"><h3>ホームに表示する項目</h3><span class="card-hint">CUSTOMIZE</span></div>'+keys.map((k,i)=>'<div class="home-pref-row"><label><input type="checkbox" data-home-check="'+k+'" '+(homePrefs.visible.includes(k)?"checked":"")+'> '+homeLabels[k]+'</label><span><button type="button" data-home-up="'+k+'" '+(!i?"disabled":"")+'>↑</button><button type="button" data-home-down="'+k+'" '+(i===keys.length-1?"disabled":"")+'>↓</button></span></div>').join("")+'<div class="home-pref-actions"><button type="button" class="secondary-button" id="homePrefsReset">初期状態に戻す</button><button type="button" class="primary-button" id="homePrefsSave">保存</button></div>';
p.querySelectorAll("[data-home-check]").forEach(b=>b.addEventListener("change",()=>{const k=b.dataset.homeCheck;homePrefs.visible=b.checked?[...new Set([...homePrefs.visible,k])]:homePrefs.visible.filter(x=>x!==k);}));
p.querySelectorAll("[data-home-up],[data-home-down]").forEach(b=>b.addEventListener("click",()=>{const k=b.dataset.homeUp||b.dataset.homeDown,i=homePrefs.order.indexOf(k),j=b.dataset.homeUp?i-1:i+1;if(j<0||j>=homePrefs.order.length)return;[homePrefs.order[i],homePrefs.order[j]]=[homePrefs.order[j],homePrefs.order[i]];renderHomePrefs();}));
$("homePrefsReset").onclick=()=>{homePrefs={visible:["stats","events","tasks","habits","money","shortcuts"],order:["stats","events","tasks","habits","money","shortcuts"]};renderHomePrefs();};
$("homePrefsSave").onclick=async()=>{try{await setDoc(doc(db,"users",currentUser.uid,"settings","homeDashboard"),{visible:homePrefs.visible,order:homePrefs.order,updatedAt:serverTimestamp()});applyHomePrefs();p.classList.add("hidden");showToast("ホーム画面を保存しました");}catch(e){console.error(e);showToast("保存できませんでした。");}};}
function bindHomePrefs(){$("homeCustomizeToggle")?.addEventListener("click",()=>{const p=$("homeCustomizePanel");p.classList.toggle("hidden");if(!p.classList.contains("hidden"))renderHomePrefs();});}

let moneyItems=[];
let moneyMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);
let editingMoneyId=null;
let moneyLoadToken=0;
const moneyCategories={
 income:["給料・お小遣い","臨時収入","その他"],
 expense:["食費","交通費","買い物","趣味","学習","交際費","その他"]
};
function moneyCollection(){return collection(db,"users",currentUser.uid,"transactions");}
function moneyMonthKey(date){return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0");}
function moneyFormat(value){return new Intl.NumberFormat("ja-JP",{style:"currency",currency:"JPY",maximumFractionDigits:0}).format(value||0);}
function moneyItemsInMonth(){const key=moneyMonthKey(moneyMonth);return moneyItems.filter(x=>(x.date||"").slice(0,7)===key);}
function renderMoney(){
 const items=moneyItemsInMonth().sort((a,b)=>(b.date||"").localeCompare(a.date||"")||(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
 const income=items.filter(x=>x.type==="income").reduce((s,x)=>s+(Number(x.amount)||0),0);
 const expense=items.filter(x=>x.type==="expense").reduce((s,x)=>s+(Number(x.amount)||0),0);
 const balance=income-expense;
 const categoryTotals=moneyCategories.expense.map(c=>({name:c,value:items.filter(x=>x.type==="expense"&&x.category===c).reduce((s,x)=>s+(Number(x.amount)||0),0)})).filter(x=>x.value>0).sort((a,b)=>b.value-a.value);
 const maxCategory=Math.max(1,...categoryTotals.map(x=>x.value));
 const bars=categoryTotals.map(x=>'<div class="money-category-row"><div class="money-category-label"><span>'+escapeHtml(x.name)+'</span><strong>'+moneyFormat(x.value)+'</strong></div><div class="money-category-track"><span style="width:'+Math.round(x.value/maxCategory*100)+'%"></span></div></div>').join("");
 const rows=items.map(x=>'<article class="money-transaction-row"><div class="money-type-icon '+x.type+'">'+(x.type==="income"?"＋":"－")+'</div><div class="money-transaction-main"><strong>'+escapeHtml(x.title)+'</strong><small>'+escapeHtml(x.category||"その他")+' ・ '+escapeHtml(x.date||"")+'</small>'+(x.note?'<p>'+escapeHtml(x.note)+'</p>':"")+'</div><strong class="money-amount '+x.type+'">'+(x.type==="income"?"+":"−")+moneyFormat(x.amount)+'</strong><div class="money-row-actions"><button type="button" data-money-edit="'+escapeHtml(x.id)+'">編集</button><button type="button" data-money-delete="'+escapeHtml(x.id)+'">削除</button></div></article>').join("");
 const monthLabel=new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"long"}).format(moneyMonth);
 return '<div class="section-intro"><h2>お金の流れを見える化しよう</h2><p>収入と支出を記録して、毎月のお金の使い方を確認できます。</p></div>'+
 '<section class="content-card money-month-bar"><button type="button" id="moneyPrevMonth" aria-label="前の月">‹</button><strong>'+monthLabel+'</strong><button type="button" id="moneyNextMonth" aria-label="次の月">›</button><button type="button" id="moneyThisMonth">今月</button></section>'+
 '<div class="money-summary-grid"><article class="money-summary-card"><span>収入</span><strong class="income">'+moneyFormat(income)+'</strong></article><article class="money-summary-card"><span>支出</span><strong class="expense">'+moneyFormat(expense)+'</strong></article><article class="money-summary-card"><span>収支</span><strong class="'+(balance>=0?"income":"expense")+'">'+(balance>0?"+":"")+moneyFormat(balance)+'</strong></article></div>'+
 '<section class="content-card money-form-card"><div class="card-heading"><h3 id="moneyFormHeading">'+(editingMoneyId?"記録を編集":"収支を記録")+'</h3><span class="card-hint">ADD TRANSACTION</span></div>'+
 '<form id="moneyForm" class="money-form"><div class="money-form-type"><label><input type="radio" name="moneyType" value="expense" checked> 支出</label><label><input type="radio" name="moneyType" value="income"> 収入</label></div>'+
 '<div class="money-form-grid"><div><label for="moneyTitle">内容</label><input id="moneyTitle" maxlength="60" required placeholder="例：昼ごはん"></div><div><label for="moneyAmount">金額（円）</label><input id="moneyAmount" type="number" min="1" max="99999999" step="1" required placeholder="500"></div><div><label for="moneyDate">日付</label><input id="moneyDate" type="date" required value="'+dateKey(new Date())+'"></div><div><label for="moneyCategory">カテゴリー</label><select id="moneyCategory">'+moneyCategories.expense.map(c=>'<option value="'+c+'">'+c+'</option>').join("")+'</select></div></div>'+
 '<label for="moneyNote">メモ（任意）</label><textarea id="moneyNote" rows="2" maxlength="200" placeholder="買ったものや補足など"></textarea><div class="money-form-actions"><button type="submit" class="primary-button" id="moneySubmit">'+(editingMoneyId?"変更を保存":"記録を追加")+'</button><button type="button" class="secondary-button '+(editingMoneyId?"":"hidden")+'" id="moneyCancel">キャンセル</button></div></form></section>'+
 '<div class="money-detail-grid"><section class="content-card money-breakdown-card"><div class="card-heading"><h3>支出の内訳</h3><span class="card-hint">BY CATEGORY</span></div>'+(bars||'<div class="schedule-empty">この月の支出はまだありません。</div>')+'</section>'+
 '<section class="content-card money-history-card"><div class="card-heading"><h3>取引履歴</h3><span class="card-hint">'+items.length+' RECORDS</span></div><div class="money-history-list">'+(rows||'<div class="schedule-empty">記録はまだありません。<br>上から最初の収支を登録しましょう。</div>')+'</div></section></div>';
}
async function loadMoney(){
 const token=++moneyLoadToken;if(!currentUser)return;
 try{const snap=await getDocs(moneyCollection());if(token!==moneyLoadToken)return;moneyItems=snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt);$("pageContent").innerHTML=renderMoney();bindMoneyEvents();}
 catch(error){console.error("Money load failed:",error);if(token===moneyLoadToken&&$("pageTitle").textContent==="お金管理")$("pageContent").innerHTML='<div class="content-card task-empty"><strong>お金の記録を読み込めませんでした</strong><p>通信状態を確認して、もう一度お試しください。</p><button type="button" id="retryMoney" class="secondary-button">再読み込み</button></div>';$("retryMoney")?.addEventListener("click",loadMoney);}
}
function bindMoneyEvents(){
 $("moneyPrevMonth")?.addEventListener("click",()=>{moneyMonth=new Date(moneyMonth.getFullYear(),moneyMonth.getMonth()-1,1);$("pageContent").innerHTML=renderMoney();bindMoneyEvents();});
 $("moneyNextMonth")?.addEventListener("click",()=>{moneyMonth=new Date(moneyMonth.getFullYear(),moneyMonth.getMonth()+1,1);$("pageContent").innerHTML=renderMoney();bindMoneyEvents();});
 $("moneyThisMonth")?.addEventListener("click",()=>{moneyMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);$("pageContent").innerHTML=renderMoney();bindMoneyEvents();});
 const typeInputs=document.querySelectorAll('input[name="moneyType"]');
 const updateCategories=()=>{const type=document.querySelector('input[name="moneyType"]:checked')?.value||"expense";$("moneyCategory").innerHTML=moneyCategories[type].map(c=>'<option value="'+c+'">'+c+'</option>').join("");};
 typeInputs.forEach(input=>input.addEventListener("change",updateCategories));
 $("moneyForm")?.addEventListener("submit",async event=>{event.preventDefault();const type=document.querySelector('input[name="moneyType"]:checked')?.value||"expense";const amount=Number($("moneyAmount").value);const title=$("moneyTitle").value.trim();const date=$("moneyDate").value;if(!title||!date||!Number.isSafeInteger(amount)||amount<1)return showToast("内容・日付・金額を確認してください。");
 const payload={type,title,amount,date,category:$("moneyCategory").value,note:$("moneyNote").value.trim(),updatedAt:serverTimestamp()};const btn=$("moneySubmit");btn.disabled=true;btn.textContent="保存中...";
 try{if(editingMoneyId){const id=editingMoneyId;await updateDoc(doc(db,"users",currentUser.uid,"transactions",id),payload);moneyItems=moneyItems.map(x=>x.id===id?{...x,...payload}:x);showToast("記録を更新しました");}
 else{const ref=await addDoc(moneyCollection(),{...payload,createdAt:serverTimestamp()});moneyItems.push({id:ref.id,...payload});showToast("収支を記録しました");}
 editingMoneyId=null;$("pageContent").innerHTML=renderMoney();bindMoneyEvents();}
 catch(error){console.error("Money save failed:",error);showToast("保存できませんでした。Firestoreルールを確認してください。");btn.disabled=false;btn.textContent=editingMoneyId?"変更を保存":"記録を追加";}
 });
 $("moneyCancel")?.addEventListener("click",()=>{editingMoneyId=null;$("pageContent").innerHTML=renderMoney();bindMoneyEvents();});
 document.querySelectorAll("[data-money-edit]").forEach(button=>button.addEventListener("click",()=>{const item=moneyItems.find(x=>x.id===button.dataset.moneyEdit);if(!item)return;editingMoneyId=item.id;document.querySelector('input[name="moneyType"][value="'+item.type+'"]').checked=true;updateCategories();$("moneyTitle").value=item.title||"";$("moneyAmount").value=item.amount||"";$("moneyDate").value=item.date||dateKey(new Date());$("moneyCategory").value=item.category||"その他";$("moneyNote").value=item.note||"";$("moneyFormHeading").textContent="記録を編集";$("moneySubmit").textContent="変更を保存";$("moneyCancel").classList.remove("hidden");$("moneyForm").scrollIntoView({behavior:"smooth",block:"center"});}));
 document.querySelectorAll("[data-money-delete]").forEach(button=>button.addEventListener("click",async()=>{const item=moneyItems.find(x=>x.id===button.dataset.moneyDelete);if(!item||!confirm("「"+item.title+"」の記録を削除しますか？"))return;try{await updateDoc(doc(db,"users",currentUser.uid,"transactions",item.id),{deletedAt:serverTimestamp(),updatedAt:serverTimestamp()});moneyItems=moneyItems.filter(x=>x.id!==item.id);$("pageContent").innerHTML=renderMoney();bindMoneyEvents();showToast("記録を削除しました");}catch(error){console.error(error);showToast("削除できませんでした。");}}));
}



let analyticsPeriod="month",analyticsOffset=0,analyticsData=null;
const exportCollections=[["events","予定"],["tasks","タスク"],["habits","習慣"],["habitLogs","習慣の記録"],["goals","目標"],["transactions","収支"],["notes","メモ"]];
function analyticsRange(){const now=new Date();if(analyticsPeriod==="all")return {start:null,end:null,label:"全期間"};if(analyticsPeriod==="year"){const y=now.getFullYear()+analyticsOffset;return {start:new Date(y,0,1),end:new Date(y+1,0,1),label:y+"年"};}const span=analyticsPeriod==="quarter"?3:1;const base=new Date(now.getFullYear(),now.getMonth()+analyticsOffset,1);return {start:new Date(base.getFullYear(),base.getMonth()-span+1,1),end:new Date(base.getFullYear(),base.getMonth()+1,1),label:span===3?new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"short"}).format(new Date(base.getFullYear(),base.getMonth()-2,1))+"〜"+new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"short"}).format(base):new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"long"}).format(base)};}
function analyticsInRange(value,range){if(!range.start)return true;if(!value)return false;const d=new Date(value+"T00:00:00");return d>=range.start&&d<range.end;}
function analyticsMonthKey(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");}
function renderAnalyticsPage(){return '<div class="section-intro"><h2>生活の記録を振り返ろう</h2><p>タスク・習慣・予定・お金の記録から、毎日の変化を確認できます。</p></div><div class="analytics-toolbar content-card"><div class="analytics-periods"><button type="button" data-analytics-period="month" class="'+(analyticsPeriod==="month"?"selected":"")+'">月</button><button type="button" data-analytics-period="quarter" class="'+(analyticsPeriod==="quarter"?"selected":"")+'">3か月</button><button type="button" data-analytics-period="year" class="'+(analyticsPeriod==="year"?"selected":"")+'">年</button><button type="button" data-analytics-period="all" class="'+(analyticsPeriod==="all"?"selected":"")+'">全期間</button></div><div class="analytics-range"><button type="button" id="analyticsPrev" '+(analyticsPeriod==="all"?"disabled":"")+'>‹</button><strong id="analyticsRangeLabel">読み込み中...</strong><button type="button" id="analyticsNext" '+(analyticsPeriod==="all"?"disabled":"")+'>›</button><button type="button" id="analyticsCurrent">現在</button></div></div><div id="analyticsContent"><div class="content-card analytics-loading">統計データを集計しています...</div></div>';}
async function loadAnalytics(){const area=$("analyticsContent");if(!area||!currentUser)return;area.innerHTML='<div class="content-card analytics-loading">統計データを集計しています...</div>';try{const names=exportCollections.map(x=>x[0]);const snaps=await Promise.all(names.map(n=>getDocs(collection(db,"users",currentUser.uid,n))));const data={};snaps.forEach((s,i)=>data[names[i]]=s.docs.map(d=>({id:d.id,...d.data()})).filter(x=>!x.deletedAt));analyticsData=data;renderAnalyticsData();bindAnalyticsControls();}catch(e){console.error("Analytics load failed:",e);area.innerHTML='<div class="content-card schedule-empty">統計を読み込めませんでした。通信状態とFirestoreルールを確認してください。</div>';}}
function renderAnalyticsData(){const area=$("analyticsContent");if(!area||!analyticsData)return;const range=analyticsRange();$("analyticsRangeLabel").textContent=range.label;const d=analyticsData,events=d.events.filter(x=>analyticsInRange(x.date,range)),tasks=d.tasks,taskDone=tasks.filter(x=>x.completed&&(!x.updatedAt||!range.start||new Date((x.updatedAt.toDate?.()||x.updatedAt).seconds?x.updatedAt.toDate():x.updatedAt)>=range.start)).length,taskActive=tasks.filter(x=>!x.completed).length,habits=d.habits,logs=d.habitLogs.filter(x=>analyticsInRange(x.date,range)),habitHits=logs.length,todayStart=new Date(new Date().getFullYear(),new Date().getMonth(),new Date().getDate()),habitPossible=habits.reduce((sum,h)=>{const created=h.createdAt?.toDate?h.createdAt.toDate():h.createdAt?.seconds?new Date(h.createdAt.seconds*1000):range.start||todayStart;const start=range.start&&range.start>created?range.start:created;const end=range.end&&range.end<new Date(todayStart.getTime()+86400000)?range.end:new Date(todayStart.getTime()+86400000);return sum+Math.max(0,Math.ceil((end-start)/86400000));},0),habitRate=habitPossible?Math.min(100,Math.round(habitHits/habitPossible*100)):0,goals=d.goals,goalAverage=goals.length?Math.round(goals.reduce((s,x)=>s+(Number(x.progress)||0),0)/goals.length):0,tx=d.transactions.filter(x=>analyticsInRange(x.date,range)),income=tx.filter(x=>x.type==="income").reduce((s,x)=>s+(Number(x.amount)||0),0),expense=tx.filter(x=>x.type==="expense").reduce((s,x)=>s+(Number(x.amount)||0),0),fmt=n=>new Intl.NumberFormat("ja-JP",{style:"currency",currency:"JPY",maximumFractionDigits:0}).format(n);
const monthCount=analyticsPeriod==="year"?12:analyticsPeriod==="quarter"?3:analyticsPeriod==="all"?6:6;const end=range.end?new Date(range.end.getFullYear(),range.end.getMonth()-1,1):new Date();const months=Array.from({length:monthCount},(_,i)=>new Date(end.getFullYear(),end.getMonth()-monthCount+1+i,1));const monthRows=months.map(m=>{const key=analyticsMonthKey(m),items=d.transactions.filter(x=>(x.date||"").slice(0,7)===key&&!x.deletedAt),inc=items.filter(x=>x.type==="income").reduce((s,x)=>s+(Number(x.amount)||0),0),exp=items.filter(x=>x.type==="expense").reduce((s,x)=>s+(Number(x.amount)||0),0);return {label:(m.getMonth()+1)+"月",inc,exp};});const maxMoney=Math.max(1,...monthRows.flatMap(x=>[x.inc,x.exp]));const bars=monthRows.map(x=>'<div class="analytics-bar-group"><div class="analytics-bars"><span class="income-bar" style="height:'+Math.max(2,x.inc/maxMoney*100)+'%" title="収入 '+fmt(x.inc)+'"></span><span class="expense-bar" style="height:'+Math.max(2,x.exp/maxMoney*100)+'%" title="支出 '+fmt(x.exp)+'"></span></div><small>'+x.label+'</small></div>').join("");
const categories={};tx.filter(x=>x.type==="expense").forEach(x=>categories[x.category||"その他"]=(categories[x.category||"その他"]||0)+(Number(x.amount)||0));const categoryRows=Object.entries(categories).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([name,value])=>'<div class="analytics-category"><div><span>'+escapeHtml(name)+'</span><strong>'+fmt(value)+'</strong></div><div class="analytics-track"><i style="width:'+Math.round(value/Math.max(1,...Object.values(categories))*100)+'%"></i></div></div>').join("");
area.innerHTML='<div class="analytics-kpi-grid"><article class="analytics-kpi"><span>登録された予定</span><strong>'+events.length+'</strong><small>件</small></article><article class="analytics-kpi"><span>未完了タスク</span><strong>'+taskActive+'</strong><small>件</small></article><article class="analytics-kpi"><span>習慣の記録</span><strong>'+habitRate+'%</strong><small>'+habitHits+' 回の完了記録</small></article><article class="analytics-kpi"><span>今期の収支</span><strong class="'+(income-expense>=0?"income":"expense")+'">'+fmt(income-expense)+'</strong><small>収入 '+fmt(income)+' / 支出 '+fmt(expense)+'</small></article></div><div class="analytics-grid"><section class="content-card analytics-panel"><div class="card-heading"><h3>収入・支出の推移</h3><span class="card-hint">MONTHLY</span></div><div class="analytics-chart-legend"><span><i class="income-key"></i>収入</span><span><i class="expense-key"></i>支出</span></div><div class="analytics-chart">'+bars+'</div></section><section class="content-card analytics-panel"><div class="card-heading"><h3>支出カテゴリー</h3><span class="card-hint">EXPENSES</span></div>'+(categoryRows||'<div class="schedule-empty">支出の記録はまだありません。</div>')+'</section><section class="content-card analytics-panel"><div class="card-heading"><h3>タスク・目標</h3><span class="card-hint">PROGRESS</span></div><div class="analytics-progress-line"><span>完了したタスク</span><strong>'+tasks.filter(x=>x.completed).length+' / '+tasks.length+'</strong></div><div class="analytics-track"><i style="width:'+(tasks.length?Math.round(tasks.filter(x=>x.completed).length/tasks.length*100):0)+'%"></i></div><div class="analytics-progress-line"><span>目標の平均進捗</span><strong>'+goalAverage+'%</strong></div><div class="analytics-track"><i style="width:'+goalAverage+'%"></i></div><p class="analytics-footnote">タスク・目標は現在登録されている全件の状況です。</p></section><section class="content-card analytics-panel"><div class="card-heading"><h3>記録の概要</h3><span class="card-hint">OVERVIEW</span></div><div class="analytics-summary-row"><span>習慣の登録数</span><strong>'+habits.length+'</strong></div><div class="analytics-summary-row"><span>目標の登録数</span><strong>'+goals.length+'</strong></div><div class="analytics-summary-row"><span>予定の登録数</span><strong>'+d.events.length+'</strong></div><div class="analytics-summary-row"><span>収支の記録数</span><strong>'+d.transactions.length+'</strong></div></section></div>';}
function bindAnalyticsControls(){document.querySelectorAll("[data-analytics-period]").forEach(b=>b.addEventListener("click",()=>{analyticsPeriod=b.dataset.analyticsPeriod;analyticsOffset=0;renderPage("analytics");}));$("analyticsPrev")?.addEventListener("click",()=>{analyticsOffset+=analyticsPeriod==="year"?-1:analyticsPeriod==="quarter"?-3:-1;renderAnalyticsData();bindAnalyticsControls();});$("analyticsNext")?.addEventListener("click",()=>{analyticsOffset+=analyticsPeriod==="year"?1:analyticsPeriod==="quarter"?3:1;renderAnalyticsData();bindAnalyticsControls();});$("analyticsCurrent")?.addEventListener("click",()=>{analyticsOffset=0;renderAnalyticsData();bindAnalyticsControls();});}
function renderExportPage(){return '<div class="section-intro"><h2>データを手元に保存</h2><p>CSVは表計算ソフトで確認・編集できます。JSONバックアップはLifyのデータをまとめて保管するための形式です。</p></div><section class="content-card export-backup-card"><div><span class="card-hint">FULL BACKUP</span><h3>すべての個人データをバックアップ</h3><p>予定・タスク・習慣・習慣の記録・目標・収支・メモ・設定をJSONファイルにまとめます。</p></div><button type="button" class="primary-button" id="exportJsonButton">JSONバックアップを保存</button></section><section class="content-card export-csv-card"><div class="card-heading"><h3>CSVで個別に出力</h3><span class="card-hint">CSV EXPORT</span></div><p class="muted">必要な種類だけ選んで保存できます。</p><div class="export-csv-grid">'+exportCollections.map(x=>'<button type="button" class="export-csv-button" data-export-csv="'+x[0]+'"><span>'+x[1]+'</span><small>CSVを保存 →</small></button>').join("")+'</div></section><p class="export-notice">出力ファイルはこの端末に保存されます。共有グループのデータは個人バックアップには含まれません。</p>';}
function csvCell(value){let v=value;if(v&&typeof v==="object"){if(typeof v.toDate==="function")v=v.toDate().toISOString();else v=JSON.stringify(v);}let s=String(v??"");if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function downloadTextFile(name,content,type){const blob=new Blob(["\uFEFF",content],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);}
async function fetchExportData(){const snaps=await Promise.all(exportCollections.map(x=>getDocs(collection(db,"users",currentUser.uid,x[0]))));const data={};snaps.forEach((s,i)=>data[exportCollections[i][0]]=s.docs.map(d=>({id:d.id,...d.data()})));const settings=await getDoc(doc(db,"users",currentUser.uid));data.profile=settings.exists()?settings.data():{};return {app:"Lify",formatVersion:1,exportedAt:new Date().toISOString(),uid:currentUser.uid,data};}
function bindExportPage(){ $("exportJsonButton")?.addEventListener("click",async b=>{b.currentTarget.disabled=true;b.currentTarget.textContent="準備中...";try{const backup=await fetchExportData();downloadTextFile("lify-backup-"+dateKey(new Date())+".json",JSON.stringify(backup,null,2),"application/json");showToast("バックアップを保存しました");}catch(e){console.error(e);showToast("バックアップを作成できませんでした。");}finally{b.currentTarget.disabled=false;b.currentTarget.textContent="JSONバックアップを保存";}});document.querySelectorAll("[data-export-csv]").forEach(b=>b.addEventListener("click",async()=>{const key=b.dataset.exportCsv,meta=exportCollections.find(x=>x[0]===key);b.disabled=true;try{const snap=await getDocs(collection(db,"users",currentUser.uid,key));const rows=snap.docs.map(d=>({id:d.id,...d.data()}));const headers=[...new Set(rows.flatMap(x=>Object.keys(x)))];const csv=[headers.map(csvCell).join(","),...rows.map(x=>headers.map(h=>csvCell(x[h])).join(","))].join("\r\n");downloadTextFile("lify-"+key+"-"+dateKey(new Date())+".csv",csv,"text/csv;charset=utf-8");showToast(meta[1]+"をCSVで保存しました");}catch(e){console.error(e);showToast("CSVを出力できませんでした。");}finally{b.disabled=false;}}));}

const searchSets=[["events","予定"],["tasks","タスク"],["habits","習慣"],["goals","目標"],["transactions","お金"],["notes","メモ"]];
function renderSearchPage(){return '<div class="section-intro"><h2>Lify全体を検索</h2><p>予定・タスク・習慣・目標・お金・メモをまとめて探せます。</p></div><section class="content-card"><form id="allSearchForm" class="global-search-form"><input id="allSearchInput" type="search" placeholder="キーワードを入力..." required><button class="primary-button">検索</button></form><div id="allSearchResults" class="global-search-results"></div></section>';}
function bindSearch(){ $("allSearchForm")?.addEventListener("submit",async e=>{e.preventDefault();const q=$("allSearchInput").value.trim().toLowerCase();const out=$("allSearchResults");if(!q)return;out.innerHTML='<p class="muted">検索中...</p>';try{const snaps=await Promise.all(searchSets.map(x=>getDocs(collection(db,"users",currentUser.uid,x[0]))));const rows=[];snaps.forEach((s,i)=>s.docs.forEach(d=>{const x=d.data();if(x.deletedAt)return;const hay=[x.title,x.description,x.note,x.category,x.date,x.dueDate].filter(Boolean).join(" ").toLowerCase();if(hay.includes(q))rows.push({kind:searchSets[i][1],title:x.title||"（タイトルなし）",date:x.date||x.dueDate||"",note:x.description||x.note||""});}));out.innerHTML=rows.length?rows.map(x=>'<article class="search-result-row"><span class="card-hint">'+x.kind+' '+escapeHtml(x.date)+'</span><strong>'+escapeHtml(x.title)+'</strong><p>'+escapeHtml(x.note)+'</p></article>').join(""):'<div class="schedule-empty">一致する情報はありません。</div>';}catch(err){console.error(err);out.innerHTML='<p class="muted">検索できませんでした。通信状態を確認してください。</p>';}});}
function renderTrashPage(){return '<div class="section-intro"><h2>ゴミ箱</h2><p>削除したデータを復元、または完全に削除できます。</p></div><section class="content-card"><div class="card-heading"><h3>削除したデータ</h3></div><div id="trashItems"><p class="muted">読み込み中...</p></div></section>';}
async function loadTrash(){const area=$("trashItems");if(!area)return;try{const snaps=await Promise.all(searchSets.map(x=>getDocs(collection(db,"users",currentUser.uid,x[0]))));const rows=[];snaps.forEach((s,i)=>s.docs.forEach(d=>{const x=d.data();if(x.deletedAt)rows.push({id:d.id,col:searchSets[i][0],kind:searchSets[i][1],title:x.title||"（タイトルなし）",date:x.date||x.dueDate||""});}));area.innerHTML=rows.length?rows.map(x=>'<div class="trash-row"><div><strong>'+escapeHtml(x.title)+'</strong><small>'+x.kind+' '+escapeHtml(x.date)+'</small></div><span><button type="button" data-restore="'+x.col+'|'+x.id+'">復元</button><button type="button" data-purge="'+x.col+'|'+x.id+'">完全削除</button></span></div>').join(""):'<div class="schedule-empty">ゴミ箱は空です。</div>';area.querySelectorAll("[data-restore]").forEach(b=>b.onclick=async()=>{const [c,id]=b.dataset.restore.split("|");try{await updateDoc(doc(db,"users",currentUser.uid,c,id),{deletedAt:null,updatedAt:serverTimestamp()});showToast("復元しました");loadTrash();}catch(e){console.error(e);showToast("復元できませんでした。");}});area.querySelectorAll("[data-purge]").forEach(b=>b.onclick=async()=>{const [c,id]=b.dataset.purge.split("|");if(!confirm("完全に削除しますか？"))return;try{await deleteDoc(doc(db,"users",currentUser.uid,c,id));showToast("完全に削除しました");loadTrash();}catch(e){console.error(e);showToast("削除できませんでした。");}});}catch(e){console.error(e);area.innerHTML='<p class="muted">ゴミ箱を読み込めませんでした。</p>';}}

function renderPage(page) {
  const config = pages[page] || pages.home;
  $("pageTitle").textContent = config.title;
  $("pageEyebrow").textContent = config.eyebrow;
  document.querySelectorAll(".nav-item[data-page]").forEach(item => item.classList.toggle("active", item.dataset.page === page));
  $("pageContent").innerHTML = page === "home" ? renderHome() : page === "settings" ? renderSettings() : page === "tasks" ? renderTasks() : page === "schedule" ? renderSchedule() : page === "habits" ? renderHabits() : page === "money" ? renderMoney() : page === "search" ? renderSearchPage() : page === "trash" ? renderTrashPage() : page === "analytics" ? renderAnalyticsPage() : page === "export" ? renderExportPage() : `
    <div class="section-intro"><h2>${config.title}</h2><p>${config.description || ""}</p></div>
    <section class="content-card placeholder-panel"><div class="empty-symbol">${config.icon}</div><h3>この機能はこれから作ります</h3><p>まずはプロフィール設定を追加しました。次の開発ステップで、この画面にも実際に使える機能を追加していきます。</p></section>`;
  $("pageContent").querySelectorAll("[data-page]").forEach(button => button.addEventListener("click", () => renderPage(button.dataset.page)));
  if (page === "home") { bindHomePrefs(); loadHomePrefs().then(()=>loadDashboard().then(applyHomePrefs)); }
  if (page === "search") bindSearch();
  if (page === "analytics") loadAnalytics();
  if (page === "export") bindExportPage();
  if (page === "trash") loadTrash();
  if (page === "settings") bindSettingsEvents();
  if (page === "tasks") bindTaskEvents();
  if (page === "habits") { habitTab="habits"; editingHabitId=null; editingGoalId=null; loadHabits(); }
  if (page === "money") { editingMoneyId=null; loadMoney(); }
  if (page === "schedule") { scheduleMode="personal"; selectedSharedGroup=null; stopSharedEvents(); loadSchedule(); }
}
async function loadProfile(user) {
  const ref = doc(db, "users", user.uid);
  const snapshot = await getDoc(ref);
  if (!snapshot.exists()) {
    await setDoc(ref, { displayName: user.displayName || "ユーザー", email: user.email || "", createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
  const profile = snapshot.exists() ? snapshot.data() : {};
  profileData = {
    displayName: profile.displayName || user.displayName || "ユーザー",
    bio: profile.bio || "",
    avatar: profile.avatar || "🙂",
    avatarImage: typeof profile.avatarImage === "string" ? profile.avatarImage : ""
  };
  updateProfileDisplay();
}
$("todayLabel").textContent = dateLabel();
onAuthStateChanged(auth, async (user) => {
  const version = ++authStateVersion;
  currentUser = user;
  if (!user) {
    stopSharedEvents();
    profileData = { displayName: "", bio: "", avatar: "🙂", avatarImage: "" };
    selectedAvatarImage = "";
    habitItems = []; habitDoneIds = new Set(); goalItems = [];
    taskItems = []; scheduleItems = []; sharedEvents = [];
    showScreen("auth");
    setAuthMode(false);
    return;
  }
  showScreen("loading");
  try {
    await loadProfile(user);
    if (version !== authStateVersion || auth.currentUser?.uid !== user.uid) return;
    showScreen("app");
    renderPage("home");
  } catch (error) {
    if (version !== authStateVersion || auth.currentUser?.uid !== user.uid) return;
    console.error("Profile load failed:", error);
    showScreen("app");
    renderPage("home");
    showToast("プロフィールを読み込めませんでした。通信状態を確認して再読み込みしてください。");
  }
}, error => {
  console.error("Authentication state error:", error);
  showScreen(auth.currentUser ? "app" : "auth");
  showToast("ログイン状態を確認できませんでした。ページを再読み込みしてください。");
});