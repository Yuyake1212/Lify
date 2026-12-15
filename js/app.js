import { auth, db } from "./firebase.js";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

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
let profileData = { displayName: "", bio: "", avatar: "🙂" };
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
$("logoutButton").addEventListener("click", async () => {
  await signOut(auth);
  showToast("ログアウトしました");
});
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
  const icons = ["🙂", "😎", "🐱", "🐶", "🐼", "🦊", "🐸", "🐧", "🌸", "⭐", "🚀", "🎮"];
  return `
    <div class="section-intro"><h2>自分のプロフィール</h2><p>プロフィールやアカウント情報を管理できます。変更内容は自分のアカウントに保存されます。</p></div>
    <section class="content-card settings-card">
      <div class="settings-profile-preview">
        <div class="profile-avatar-large" id="profileAvatarPreview">${escapeHtml(profileData.avatar || "🙂")}</div>
        <div><strong id="profileNamePreview">${escapeHtml(profileData.displayName || currentUser?.displayName || "ユーザー")}</strong><p>あなたのプロフィール</p></div>
      </div>
      <form id="profileForm" class="settings-form">
        <label for="profileDisplayName">表示名</label>
        <input id="profileDisplayName" type="text" maxlength="24" required value="${escapeHtml(profileData.displayName || currentUser?.displayName || "")}" placeholder="表示名を入力">
        <label>プロフィールアイコン</label>
        <div class="avatar-picker">${icons.map(icon => `<button type="button" class="avatar-choice ${(profileData.avatar || "🙂") === icon ? "selected" : ""}" data-avatar="${icon}" aria-label="アイコン ${icon}">${icon}</button>`).join("")}</div>
        <input id="profileAvatar" type="hidden" value="${escapeHtml(profileData.avatar || "🙂")}">
        <label for="profileBio">自己紹介</label>
        <textarea id="profileBio" maxlength="160" rows="3" placeholder="好きなことや、自分について書いてみましょう">${escapeHtml(profileData.bio || "")}</textarea>
        <p class="field-hint">自己紹介は160文字まで入力できます。</p>
        <button class="primary-button settings-save" type="submit" id="profileSaveButton">プロフィールを保存</button>
      </form>
    </section>
    <section class="content-card account-card">
      <div class="card-heading"><h3>アカウント情報</h3><span class="card-hint">ACCOUNT</span></div>
      <div class="account-row"><span>メールアドレス</span><strong>${escapeHtml(currentUser?.email || "未設定")}</strong></div>
      <div class="account-row"><span>アカウント作成日</span><strong>${currentUser?.metadata?.creationTime ? escapeHtml(new Date(currentUser.metadata.creationTime).toLocaleDateString("ja-JP")) : "—"}</strong></div>
      <p class="field-hint">メールアドレスの変更やパスワードの再設定は、今後のアップデートで追加予定です。</p>
    </section>
    <section class="content-card logout-card">
      <div><h3>ログアウト</h3><p>この端末でのログインを終了します。</p></div>
      <button type="button" class="secondary-button" id="settingsLogoutButton">ログアウト</button>
    </section>`;
}
function bindSettingsEvents() {
  const form = $("profileForm");
  if (!form) return;
  form.querySelectorAll("[data-avatar]").forEach(button => button.addEventListener("click", () => {
    $("profileAvatar").value = button.dataset.avatar;
    $("profileAvatarPreview").textContent = button.dataset.avatar;
    form.querySelectorAll("[data-avatar]").forEach(item => item.classList.toggle("selected", item === button));
  }));
  $("profileDisplayName").addEventListener("input", event => {
    $("profileNamePreview").textContent = event.target.value.trim() || "ユーザー";
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentUser) return;
    const displayName = $("profileDisplayName").value.trim();
    const bio = $("profileBio").value.trim();
    const avatar = $("profileAvatar").value || "🙂";
    if (!displayName) return showToast("表示名を入力してください。");
    const saveButton = $("profileSaveButton");
    saveButton.disabled = true;
    saveButton.textContent = "保存中...";
    try {
      await updateProfile(currentUser, { displayName });
      await setDoc(doc(db, "users", currentUser.uid), {
        displayName, bio, avatar, email: currentUser.email || "", updatedAt: serverTimestamp()
      }, { merge: true });
      profileData = { displayName, bio, avatar };
      updateProfileDisplay();
      showToast("プロフィールを保存しました");
      renderPage("settings");
    } catch (error) {
      console.error("Profile save failed:", error);
      showToast("保存できませんでした。Firestoreルールを確認してください。");
      saveButton.disabled = false;
      saveButton.textContent = "プロフィールを保存";
    }
  });
  $("settingsLogoutButton")?.addEventListener("click", async () => {
    await signOut(auth);
    showToast("ログアウトしました");
  });
}
function updateProfileDisplay() {
  const name = profileData.displayName || currentUser?.displayName || "ユーザー";
  const avatar = profileData.avatar || "🙂";
  $("sidebarName").textContent = name;
  $("sidebarEmail").textContent = currentUser?.email || "";
  $("avatarInitial").textContent = avatar;
  $("topAvatar").textContent = avatar;
}
function renderPage(page) {
  const config = pages[page] || pages.home;
  $("pageTitle").textContent = config.title;
  $("pageEyebrow").textContent = config.eyebrow;
  document.querySelectorAll(".nav-item[data-page]").forEach(item => item.classList.toggle("active", item.dataset.page === page));
  $("pageContent").innerHTML = page === "home" ? renderHome() : page === "settings" ? renderSettings() : `
    <div class="section-intro"><h2>${config.title}</h2><p>${config.description || ""}</p></div>
    <section class="content-card placeholder-panel"><div class="empty-symbol">${config.icon}</div><h3>この機能はこれから作ります</h3><p>まずはプロフィール設定を追加しました。次の開発ステップで、この画面にも実際に使える機能を追加していきます。</p></section>`;
  $("pageContent").querySelectorAll("[data-page]").forEach(button => button.addEventListener("click", () => renderPage(button.dataset.page)));
  if (page === "settings") bindSettingsEvents();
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
    avatar: profile.avatar || "🙂"
  };
  updateProfileDisplay();
}
$("todayLabel").textContent = dateLabel();
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (!user) {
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