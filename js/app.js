import { auth, db } from "./firebase.js";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp, collection, getDocs, addDoc, updateDoc, deleteDoc, query, where, arrayUnion, onSnapshot } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);
const pages = {
  home: { title: "ホーム", eyebrow: "YOUR OVERVIEW" },
  schedule: { title: "スケジュール", eyebrow: "PLAN YOUR DAYS", description: "予定を整理して、自分や大切な人との時間を見通しよく管理します。", icon: "▦" },
  habits: { title: "習慣・目標", eyebrow: "BUILD YOUR ROUTINE", description: "毎日の小さな積み重ねと、少し先の目標を記録します。", icon: "◷" },
  money: { title: "お金管理", eyebrow: "UNDERSTAND YOUR MONEY", description: "収入・支出・貯金を記録して、お金の流れを把握します。", icon: "￥" },
  tasks: { title: "ToDo・タスク", eyebrow: "MAKE IT HAPPEN", description: "やることと期限を整理して、今日の行動につなげます。", icon: "✓" },
  settings: { title: "設定", eyebrow: "YOUR ACCOUNT", description: "プロフィールやアカウントに関する設定を管理します。", icon: "⚙" }
};
let isRegister = false;
let currentUser = null;
let profileData = { displayName: "", bio: "", avatar: "🙂", avatarImage: "" };
const THEME_KEY = "lify-theme";
let selectedAvatarImage = "";
let taskItems = [];
let taskFilter = "all";
let editingTaskId = null;
let taskLoadToken = 0;
let toastTimer;

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}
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
    "auth/too-many-requests": "試行回数が多すぎます。少し時間をおいてください。"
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
async function logout() { await signOut(auth); showToast("ログアウトしました"); }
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
    <div class="welcome-row"><div><h2>${greeting()}、${escapeHtml(currentUser?.displayName || "ユーザー")}さん</h2><p>今日も自分のペースで、少しずつ整えていきましょう。</p></div><span class="date-large">${dateLabel()}</span></div>
    <div class="stats-grid">
      ${statCard("▦", "今日の予定", "—", "スケジュール機能を準備中")}
      ${statCard("✓", "未完了のタスク", "—", "タスク機能を準備中")}
      ${statCard("◷", "今日の習慣", "—", "習慣機能を準備中")}
      ${statCard("￥", "今月の収支", "—", "お金管理機能を準備中")}
    </div>
    <div class="dashboard-grid">
      <section class="content-card"><div class="card-heading"><h3>今日の予定</h3><span class="card-hint">TODAY'S SCHEDULE</span></div><div class="empty-state"><div class="empty-symbol">▦</div>予定はまだありません。<br>スケジュール機能の追加後、ここに表示されます。</div></section>
      <section class="content-card"><div class="card-heading"><h3>今日のチェックリスト</h3><span class="card-hint">DAILY CHECK</span></div><div class="empty-state"><div class="empty-symbol">✓</div>今日やることを、ここで確認できるようにします。</div></section>
    </div>
    <div class="feature-grid">
      <button class="feature-card" data-page="schedule"><span class="feature-icon">▦</span><span><h3>スケジュール</h3><p>予定とカレンダーを管理</p></span></button>
      <button class="feature-card" data-page="habits"><span class="feature-icon">◷</span><span><h3>習慣・目標</h3><p>毎日の積み重ねを記録</p></span></button>
      <button class="feature-card" data-page="money"><span class="feature-icon">￥</span><span><h3>お金管理</h3><p>収入・支出・貯金を管理</p></span></button>
      <button class="feature-card" data-page="tasks"><span class="feature-icon">✓</span><span><h3>ToDo・タスク</h3><p>やることを整理</p></span></button>
    </div>`;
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
 form.addEventListener("submit",async event=>{event.preventDefault();if(!currentUser)return;const displayName=$("profileDisplayName").value.trim(),bio=$("profileBio").value.trim(),avatar=$("profileAvatar").value||"🙂";if(!displayName)return showToast("表示名を入力してください。");const save=$("profileSaveButton");save.disabled=true;save.textContent="保存中...";try{await updateProfile(currentUser,{displayName});await setDoc(doc(db,"users",currentUser.uid),{displayName,bio,avatar,avatarImage:selectedAvatarImage,email:currentUser.email||"",updatedAt:serverTimestamp()},{merge:true});profileData={displayName,bio,avatar,avatarImage:selectedAvatarImage};updateProfileDisplay();showToast("プロフィールを保存しました");renderPage("settings");}catch(error){console.error("Profile save failed:",error);showToast("保存できませんでした。Firestoreルールと画像サイズを確認してください。");save.disabled=false;save.textContent="プロフィールを保存";}});
 $("settingsLogoutButton")?.addEventListener("click",logout);
}
function updateAvatarElement(element,imageData,emoji){element.replaceChildren();if(imageData){const img=document.createElement("img");img.src=imageData;img.alt="プロフィール画像";element.append(img);element.classList.add("has-profile-image");}else{element.classList.remove("has-profile-image");element.textContent=emoji||"🙂";}}
function updateProfileDisplay(){const name=profileData.displayName||currentUser?.displayName||"ユーザー",avatar=profileData.avatar||"🙂";$("sidebarName").textContent=name;$("sidebarEmail").textContent=currentUser?.email||"";updateAvatarElement($("avatarInitial"),profileData.avatarImage,avatar);updateAvatarElement($("topAvatar"),profileData.avatarImage,avatar);}

function taskCollection() { return collection(db, "users", currentUser.uid, "tasks"); }
function formatTaskDate(value) { if (!value) return "期限なし"; return new Intl.DateTimeFormat("ja-JP", { month: "short", day: "numeric" }).format(new Date(value + "T00:00:00")); }
function taskIsOverdue(task) { return !task.completed && task.dueDate && task.dueDate < new Date().toLocaleDateString("sv-SE"); }
function renderTaskList() {
  const list = $("taskList"); if (!list) return;
  const filtered = taskItems.filter(task => taskFilter === "all" || (taskFilter === "active" && !task.completed) || (taskFilter === "completed" && task.completed)).sort((a,b) => {
    if (a.completed !== b.completed) return Number(a.completed)-Number(b.completed);
    if (!a.dueDate && b.dueDate) return 1; if (a.dueDate && !b.dueDate) return -1;
    if (a.dueDate !== b.dueDate) return (a.dueDate||"").localeCompare(b.dueDate||"");
    const rank={high:0,medium:1,low:2}; return (rank[a.priority]??1)-(rank[b.priority]??1);
  });
  $("taskCountActive").textContent=taskItems.filter(t=>!t.completed).length;
  $("taskCountDone").textContent=taskItems.filter(t=>t.completed).length;
  $("taskCountOverdue").textContent=taskItems.filter(taskIsOverdue).length;
  document.querySelectorAll("[data-task-filter]").forEach(button=>button.classList.toggle("selected",button.dataset.taskFilter===taskFilter));
  if(!filtered.length){list.innerHTML=`<div class="task-empty"><span>✓</span><strong>${taskFilter==="completed"?"完了したタスクはありません":taskFilter==="active"?"未完了のタスクはありません":"タスクはまだありません"}</strong><p>上のフォームから、最初のタスクを追加してみましょう。</p></div>`;return;}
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
  try{const snapshot=await getDocs(taskCollection());if(token!==taskLoadToken||!$("taskList"))return;taskItems=snapshot.docs.map(item=>({id:item.id,...item.data()}));renderTaskList();}
  catch(error){console.error("Task load failed:",error);if(token===taskLoadToken&&$("taskList"))$("taskList").innerHTML='<div class="task-empty"><strong>タスクを読み込めませんでした</strong><p>Firestoreルールで tasks が許可されているか確認してください。</p></div>';}
}
function resetTaskForm(){editingTaskId=null;$("taskForm")?.reset();$("taskFormTitle").textContent="新しいタスク";$("taskSubmitButton").textContent="タスクを追加";$("taskCancelEdit").classList.add("hidden");$("taskPriority").value="medium";$("taskCategory").value="personal";}
function beginTaskEdit(id){const task=taskItems.find(item=>item.id===id);if(!task)return;editingTaskId=id;$("taskTitle").value=task.title||"";$("taskDescription").value=task.description||"";$("taskDueDate").value=task.dueDate||"";$("taskPriority").value=task.priority||"medium";$("taskCategory").value=task.category||"personal";$("taskFormTitle").textContent="タスクを編集";$("taskSubmitButton").textContent="変更を保存";$("taskCancelEdit").classList.remove("hidden");$("taskTitle").focus();$("taskForm").scrollIntoView({behavior:"smooth",block:"center"});}
async function updateTask(id,changes){try{await updateDoc(doc(db,"users",currentUser.uid,"tasks",id),{...changes,updatedAt:serverTimestamp()});taskItems=taskItems.map(task=>task.id===id?{...task,...changes}:task);renderTaskList();showToast(changes.completed===true?"タスクを完了しました":changes.completed===false?"未完了に戻しました":"タスクを更新しました");}catch(error){console.error("Task update failed:",error);showToast("更新できませんでした。通信状態を確認してください。");await loadTasks();}}
async function removeTask(id){const task=taskItems.find(item=>item.id===id);if(!task||!confirm("「"+task.title+"」を削除しますか？"))return;try{await deleteDoc(doc(db,"users",currentUser.uid,"tasks",id));taskItems=taskItems.filter(item=>item.id!==id);renderTaskList();showToast("タスクを削除しました");}catch(error){console.error("Task delete failed:",error);showToast("削除できませんでした。通信状態を確認してください。");}}
function renderTasks(){taskFilter="all";editingTaskId=null;return `
  <div class="section-intro"><h2>やることを整理しよう</h2><p>タスクを登録して、期限や優先度を確認しながら進められます。</p></div>
  <div class="task-summary"><article class="task-summary-card"><span>未完了</span><strong id="taskCountActive">—</strong></article><article class="task-summary-card"><span>完了済み</span><strong id="taskCountDone">—</strong></article><article class="task-summary-card"><span>期限超過</span><strong id="taskCountOverdue">—</strong></article></div>
  <section class="content-card task-form-card"><div class="card-heading"><h3 id="taskFormTitle">新しいタスク</h3><span class="card-hint">ADD A TASK</span></div><form id="taskForm" class="task-form">
    <label for="taskTitle">タスク名 <span class="required-mark">必須</span></label><input id="taskTitle" type="text" maxlength="80" placeholder="例：数学の問題集を進める" required>
    <label for="taskDescription">メモ（任意）</label><textarea id="taskDescription" rows="2" maxlength="300" placeholder="内容や補足を書いておく"></textarea>
    <div class="task-form-grid"><div><label for="taskDueDate">期限</label><input id="taskDueDate" type="date"></div><div><label for="taskPriority">優先度</label><select id="taskPriority"><option value="high">高</option><option value="medium" selected>中</option><option value="low">低</option></select></div><div><label for="taskCategory">カテゴリー</label><select id="taskCategory"><option value="personal">個人</option><option value="study">勉強</option><option value="work">作業</option><option value="life">生活</option><option value="other">その他</option></select></div></div>
    <div class="task-form-actions"><button class="primary-button" id="taskSubmitButton" type="submit">タスクを追加</button><button class="secondary-button hidden" id="taskCancelEdit" type="button">編集をキャンセル</button></div>
  </form></section>
  <section class="task-list-section"><div class="task-list-heading"><div><h3>タスク一覧</h3><p>期限が近いもの、優先度が高いものから表示します。</p></div><div class="task-filters"><button type="button" class="selected" data-task-filter="all">すべて</button><button type="button" data-task-filter="active">未完了</button><button type="button" data-task-filter="completed">完了済み</button></div></div><div id="taskList" class="task-list"><div class="task-loading">タスクを読み込んでいます...</div></div></section>`;}
function bindTaskEvents(){
  $("taskForm")?.addEventListener("submit",async event=>{event.preventDefault();if(!currentUser)return;const title=$("taskTitle").value.trim();if(!title)return showToast("タスク名を入力してください。");
    const payload={title,description:$("taskDescription").value.trim(),dueDate:$("taskDueDate").value||"",priority:$("taskPriority").value,category:$("taskCategory").value,updatedAt:serverTimestamp()};
    const submit=$("taskSubmitButton");submit.disabled=true;submit.textContent="保存中...";
    try{if(editingTaskId){const id=editingTaskId;await updateDoc(doc(db,"users",currentUser.uid,"tasks",id),payload);taskItems=taskItems.map(task=>task.id===id?{...task,...payload}:task);showToast("タスクを更新しました");}
      else{const created=await addDoc(taskCollection(),{...payload,completed:false,createdAt:serverTimestamp()});taskItems.unshift({id:created.id,...payload,completed:false});showToast("タスクを追加しました");}
      resetTaskForm();renderTaskList();
    }catch(error){console.error("Task save failed:",error);showToast("保存できませんでした。Firestoreルールを確認してください。");}
    finally{submit.disabled=false;submit.textContent=editingTaskId?"変更を保存":"タスクを追加";}
  });
  $("taskCancelEdit")?.addEventListener("click",resetTaskForm);
  document.querySelectorAll("[data-task-filter]").forEach(button=>button.addEventListener("click",()=>{taskFilter=button.dataset.taskFilter;renderTaskList();}));
  loadTasks();
}


let scheduleMode="personal";
let sharedGroups=[];
let selectedSharedGroup=null;
let sharedEvents=[];
let sharedEventsUnsubscribe=null;
let sharedEditingEventId=null;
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
 const events=sharedEvents.slice().sort((a,b)=>(a.date||"").localeCompare(b.date||"")||(a.time||"").localeCompare(b.time||""));
 const eventRows=events.map(e=>`<article class="shared-event-row"><div class="shared-event-date"><strong>${escapeHtml(e.date||"")}</strong><small>${e.time?escapeHtml(e.time):"終日"}</small></div><div class="shared-event-info"><strong>${escapeHtml(e.title||"")}</strong>${e.description?`<p>${escapeHtml(e.description)}</p>`:""}<small>登録：${escapeHtml(e.createdByName||"メンバー")}</small></div><div class="shared-event-actions"><button type="button" data-shared-edit="${escapeHtml(e.id)}">編集</button><button type="button" data-shared-delete="${escapeHtml(e.id)}">削除</button></div></article>`).join("");
 return `<div class="shared-workspace"><div class="shared-group-sidebar content-card"><div class="card-heading"><h3>共有グループ</h3><button type="button" class="text-button" id="sharedBackButton">戻る</button></div>${groups}</div><div class="shared-main-column"><section class="content-card shared-group-header"><div><span class="card-hint">SHARED CALENDAR</span><h2>${escapeHtml(selectedSharedGroup.name||"共有スケジュール")}</h2><p>${(selectedSharedGroup.memberUids||[]).length}人で共有中</p></div><div class="shared-invite-box"><small>招待コード</small><strong>${escapeHtml(selectedSharedGroup.inviteCode||"------")}</strong><button type="button" class="secondary-button" id="copySharedCode">コードをコピー</button></div></section>
 <section class="content-card shared-add-card"><div class="card-heading"><h3>予定を追加</h3><span class="card-hint">ADD TO GROUP</span></div><form id="sharedEventForm" class="shared-event-form"><div class="shared-event-fields"><div><label for="sharedEventTitle">予定名</label><input id="sharedEventTitle" maxlength="80" required placeholder="例：土曜日に集合！"></div><div><label for="sharedEventDate">日付</label><input id="sharedEventDate" type="date" required value="${dateKey(new Date())}"></div><div><label for="sharedEventTime">時刻（任意）</label><input id="sharedEventTime" type="time"></div></div><label for="sharedEventDescription">メモ（任意）</label><textarea id="sharedEventDescription" rows="2" maxlength="300" placeholder="集合場所や持ち物など"></textarea><div class="shared-form-actions"><button type="submit" class="primary-button" id="sharedEventSubmit">${sharedEditingEventId?"変更を保存":"共有予定を追加"}</button><button type="button" class="secondary-button ${sharedEditingEventId?"":"hidden"}" id="sharedEventCancel">キャンセル</button></div></form></section>
 <section class="content-card shared-events-card"><div class="card-heading"><h3>みんなの予定</h3><span class="card-hint">GROUP EVENTS</span></div><div class="shared-events-list">${eventRows||'<div class="schedule-empty">共有予定はまだありません。<br>最初の予定を追加してみましょう。</div>'}</div></section></div></div>`;
}

function sharedGroupRef(id){return doc(db,"sharedGroups",id);}
function sharedEventRef(id){return collection(db,"sharedGroups",id,"events");}
function stopSharedEvents(){if(sharedEventsUnsubscribe){sharedEventsUnsubscribe();sharedEventsUnsubscribe=null;}}
function bindSharedEvents(){
 document.querySelectorAll("[data-schedule-mode]").forEach(button=>button.addEventListener("click",()=>{scheduleMode=button.dataset.scheduleMode;stopSharedEvents();selectedSharedGroup=null;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();if(scheduleMode==="shared")loadSharedGroups();}));
 $("sharedCreateForm")?.addEventListener("submit",async event=>{event.preventDefault();const name=$("sharedGroupName").value.trim();if(!name)return;const btn=$("sharedCreateButton");btn.disabled=true;btn.textContent="作成中...";let groupRef=null;try{let code="";for(let i=0;i<10;i++){code=Array.from(crypto.getRandomValues(new Uint8Array(6)),v=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[v%32]).join("");if(!(await getDoc(doc(db,"inviteCodes",code))).exists())break;code="";}if(!code)throw new Error("code-generation-failed");groupRef=doc(collection(db,"sharedGroups"));const groupData={name,ownerUid:currentUser.uid,memberUids:[currentUser.uid],inviteCode:code,createdAt:serverTimestamp()};await setDoc(groupRef,groupData);await setDoc(doc(db,"inviteCodes",code),{groupId:groupRef.id,createdAt:serverTimestamp()});selectedSharedGroup={id:groupRef.id,...groupData};showToast("共有グループを作成しました");await loadSharedGroups();}catch(error){console.error("Shared group create failed:",error);if(groupRef)try{await deleteDoc(groupRef);}catch(cleanupError){console.error(cleanupError);}showToast("作成できませんでした。Firestoreルールを更新したか確認してください。");btn.disabled=false;btn.textContent="グループを作成";}});
 $("sharedJoinForm")?.addEventListener("submit",async event=>{event.preventDefault();const code=$("sharedInviteInput").value.trim().toUpperCase();if(!/^[A-HJ-NP-Z2-9]{6}$/.test(code))return showToast("6文字の招待コードを確認してください。");const btn=$("sharedJoinButton");btn.disabled=true;btn.textContent="参加中...";try{const codeSnap=await getDoc(doc(db,"inviteCodes",code));if(!codeSnap.exists())throw new Error("invalid-code");const groupId=codeSnap.data().groupId;await updateDoc(sharedGroupRef(groupId),{memberUids:arrayUnion(currentUser.uid),joinCode:code});showToast("共有グループに参加しました");selectedSharedGroup=null;await loadSharedGroups();}catch(error){console.error("Shared group join failed:",error);showToast(error.message==="invalid-code"?"招待コードが見つかりません。":"参加できませんでした。コードとFirestoreルールを確認してください。");btn.disabled=false;btn.textContent="参加する";}});
 $("sharedBackButton")?.addEventListener("click",()=>{selectedSharedGroup=null;stopSharedEvents();$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();loadSharedGroups();});
 document.querySelectorAll("[data-shared-group]").forEach(button=>button.addEventListener("click",()=>{const group=sharedGroups.find(g=>g.id===button.dataset.sharedGroup);if(!group)return;selectedSharedGroup=group;sharedEditingEventId=null;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();subscribeSharedEvents();}));
 $("copySharedCode")?.addEventListener("click",()=>{const code=selectedSharedGroup?.inviteCode;if(code){if(navigator.clipboard?.writeText)navigator.clipboard.writeText(code).then(()=>showToast("招待コードをコピーしました")).catch(()=>showToast("招待コード："+code));else showToast("招待コード："+code);}});
 $("sharedEventCancel")?.addEventListener("click",()=>{sharedEditingEventId=null;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();});
 $("sharedEventForm")?.addEventListener("submit",async event=>{event.preventDefault();if(!selectedSharedGroup)return;const title=$("sharedEventTitle").value.trim(),date=$("sharedEventDate").value;if(!title||!date)return;const payload={title,date,time:$("sharedEventTime").value||"",description:$("sharedEventDescription").value.trim(),updatedAt:serverTimestamp()};const btn=$("sharedEventSubmit");btn.disabled=true;btn.textContent="保存中...";try{if(sharedEditingEventId){await updateDoc(doc(db,"sharedGroups",selectedSharedGroup.id,"events",sharedEditingEventId),payload);sharedEditingEventId=null;showToast("共有予定を更新しました");}else{await addDoc(sharedEventRef(selectedSharedGroup.id),{...payload,createdBy:currentUser.uid,createdByName:profileData.displayName||currentUser.displayName||"メンバー",createdAt:serverTimestamp()});showToast("共有予定を追加しました");}$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();subscribeSharedEvents();}catch(error){console.error("Shared event save failed:",error);showToast("保存できませんでした。Firestoreルールを確認してください。");btn.disabled=false;btn.textContent="保存する";}});
 document.querySelectorAll("[data-shared-edit]").forEach(button=>button.addEventListener("click",()=>{const e=sharedEvents.find(x=>x.id===button.dataset.sharedEdit);if(!e)return;sharedEditingEventId=e.id;$("sharedEventTitle").value=e.title||"";$("sharedEventDate").value=e.date||dateKey(new Date());$("sharedEventTime").value=e.time||"";$("sharedEventDescription").value=e.description||"";$("sharedEventSubmit").textContent="変更を保存";$("sharedEventCancel").classList.remove("hidden");$("sharedEventForm").scrollIntoView({behavior:"smooth",block:"center"});}));
 document.querySelectorAll("[data-shared-delete]").forEach(button=>button.addEventListener("click",async()=>{const e=sharedEvents.find(x=>x.id===button.dataset.sharedDelete);if(!e||!confirm("「"+e.title+"」を削除しますか？"))return;try{await deleteDoc(doc(db,"sharedGroups",selectedSharedGroup.id,"events",e.id));showToast("共有予定を削除しました");}catch(error){console.error(error);showToast("削除できませんでした。");}}));
}
async function loadSharedGroups(){if(!currentUser)return;try{const q=query(collection(db,"sharedGroups"),where("memberUids","array-contains",currentUser.uid));const snap=await getDocs(q);sharedGroups=snap.docs.map(d=>({id:d.id,...d.data()}));if(selectedSharedGroup)selectedSharedGroup=sharedGroups.find(g=>g.id===selectedSharedGroup.id)||null;$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();if(selectedSharedGroup)subscribeSharedEvents();}catch(error){console.error("Shared groups load failed:",error);showToast("共有グループを読み込めません。Firestoreルールを確認してください。");}}
function subscribeSharedEvents(){stopSharedEvents();if(!selectedSharedGroup)return;sharedEvents=[];sharedEventsUnsubscribe=onSnapshot(sharedEventRef(selectedSharedGroup.id),snap=>{sharedEvents=snap.docs.map(d=>({id:d.id,...d.data()}));if($("pageTitle").textContent==="スケジュール"&&scheduleMode==="shared"&&selectedSharedGroup){$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}},error=>{console.error("Shared events listener failed:",error);showToast("共有予定を受信できませんでした。");});}
async function loadSchedule(){const token=++scheduleLoadToken;try{const snap=await getDocs(eventCollection());if(token!==scheduleLoadToken||$("pageTitle").textContent!=="スケジュール")return;scheduleItems=snap.docs.map(x=>({id:x.id,...x.data()}));$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}catch(error){console.error("Schedule load failed:",error);const area=$("scheduleEventList");if(area)area.innerHTML='<div class="task-empty"><strong>予定を読み込めませんでした</strong><p>通信状態とFirestoreルールを確認してください。</p></div>';}}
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
 document.querySelectorAll("[data-event-delete]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.eventDelete,e=scheduleItems.find(x=>x.id===id);if(!e||!confirm("「"+e.title+"」を削除しますか？"))return;try{await deleteDoc(doc(db,"users",currentUser.uid,"events",id));scheduleItems=scheduleItems.filter(x=>x.id!==id);$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();showToast("予定を削除しました");}catch(error){console.error(error);showToast("削除できませんでした。通信状態を確認してください。");}}));
 $("scheduleForm").addEventListener("submit",async event=>{event.preventDefault();const title=$("eventTitle").value.trim(),date=$("eventDate").value;if(!title||!date)return showToast("予定名と日付を入力してください。");const payload={title,date,time:$("eventTime").value||"",category:$("eventCategory").value,description:$("eventDescription").value.trim(),updatedAt:serverTimestamp()},btn=$("eventSubmitButton");btn.disabled=true;btn.textContent="保存中...";try{if(editingEventId){await updateDoc(doc(db,"users",currentUser.uid,"events",editingEventId),payload);scheduleItems=scheduleItems.map(x=>x.id===editingEventId?{...x,...payload}:x);showToast("予定を更新しました");}else{const ref=await addDoc(eventCollection(),{...payload,createdAt:serverTimestamp()});scheduleItems.push({id:ref.id,...payload});showToast("予定を追加しました");}selectedScheduleDate=date;scheduleMonth=dateFromKey(date);$("pageContent").innerHTML=renderSchedule();bindScheduleEvents();}catch(error){console.error("Event save failed:",error);showToast("保存できませんでした。Firestoreルールを確認してください。");btn.disabled=false;btn.textContent=editingEventId?"変更を保存":"予定を保存";}});
}

function renderPage(page) {
  const config = pages[page] || pages.home;
  $("pageTitle").textContent = config.title;
  $("pageEyebrow").textContent = config.eyebrow;
  document.querySelectorAll(".nav-item[data-page]").forEach(item => item.classList.toggle("active", item.dataset.page === page));
  $("pageContent").innerHTML = page === "home" ? renderHome() : page === "settings" ? renderSettings() : page === "tasks" ? renderTasks() : page === "schedule" ? renderSchedule() : `
    <div class="section-intro"><h2>${config.title}</h2><p>${config.description || ""}</p></div>
    <section class="content-card placeholder-panel"><div class="empty-symbol">${config.icon}</div><h3>この機能はこれから作ります</h3><p>まずはプロフィール設定を追加しました。次の開発ステップで、この画面にも実際に使える機能を追加していきます。</p></section>`;
  $("pageContent").querySelectorAll("[data-page]").forEach(button => button.addEventListener("click", () => renderPage(button.dataset.page)));
  if (page === "settings") bindSettingsEvents();
  if (page === "tasks") bindTaskEvents();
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
  currentUser = user;
  if (!user) {
    stopSharedEvents();
    showScreen("auth");
    setAuthMode(false);
    return;
  }
  try {
    await loadProfile(user);
    showScreen("app");
    renderPage("home");
  } catch (error) {
    console.error("Profile load failed:", error);
    showScreen("app");
    renderPage("home");
    showToast("プロフィールの読み込みに失敗しました。Firestoreルールを確認してください。");
  }
});