/* 入口雲端同步：只讀共用學習專案，絕不寫入任何 App 的 Firestore 文件。 */
(function (root) {
  "use strict";

  const FB_VER = "12.4.0";
  const FB_BASE = "https://www.gstatic.com/firebasejs/" + FB_VER;
  const APP_NAME = "thwang-portal";
  const ALLOWED_EMAIL = "thwang40@gmail.com";
  const CONFIG = {
    apiKey: "AIzaSyCpC_nPAG-t2HgnAw5szAf9_EhZTLXV-Uc",
    authDomain: "nh-study-sync.firebaseapp.com",
    projectId: "nh-study-sync",
    storageBucket: "nh-study-sync.firebasestorage.app",
    messagingSenderId: "677067855657",
    appId: "1:677067855657:web:f6374c477a8920a27c0938",
  };

  const state = {
    ready: false,
    signedIn: false,
    loading: false,
    email: "",
    error: "",
    lastFetched: 0,
    snapshot: null,
  };

  let mods = null;
  let namedApp = null;
  let defaultApp = null;
  let namedAuth = null;
  let defaultAuth = null;
  let db = null;
  let activeAuth = null;
  let started = false;
  let fetchGen = 0;
  const listeners = [];

  function emit() {
    const snap = publicState();
    for (const fn of listeners) {
      try {
        fn(snap);
      } catch {
        /* ignore listener errors */
      }
    }
  }

  function publicState() {
    return {
      ready: state.ready,
      signedIn: state.signedIn,
      loading: state.loading,
      email: state.email,
      error: state.error,
      lastFetched: state.lastFetched,
      snapshot: state.snapshot,
    };
  }

  function onChange(fn) {
    if (typeof fn === "function") listeners.push(fn);
  }

  function zhError(error) {
    const code = String((error && (error.code || error.message)) || error || "");
    if (/popup-closed-by-user|cancelled-popup-request|access_denied/i.test(code)) return "已取消登入";
    if (/popup-blocked/i.test(code)) return "彈出視窗被擋住，請允許後再試";
    if (/unauthorized-domain/i.test(code)) return "這個網址尚未獲授權登入";
    if (/network/i.test(code)) return "網路連線失敗，請稍後再試";
    if (/permission|insufficient/i.test(code)) return "目前無法讀取雲端進度";
    return "同步沒有成功，請再試一次";
  }

  async function loadSdk() {
    if (mods) return mods;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(FB_BASE + "/firebase-app.js"),
      import(FB_BASE + "/firebase-auth.js"),
      import(FB_BASE + "/firebase-firestore.js"),
    ]);
    mods = { ...appMod, ...authMod, ...fsMod };
    return mods;
  }

  function ensureApp(name) {
    const existing = mods.getApps().find((app) => app.name === name);
    if (existing) return existing;
    return name === "[DEFAULT]" ? mods.initializeApp(CONFIG) : mods.initializeApp(CONFIG, name);
  }

  async function ensureAuth(app) {
    try {
      return mods.initializeAuth(app, {
        persistence: [mods.indexedDBLocalPersistence, mods.browserLocalPersistence],
        popupRedirectResolver: mods.browserPopupRedirectResolver,
      });
    } catch {
      const auth = mods.getAuth(app);
      try {
        await mods.setPersistence(auth, mods.indexedDBLocalPersistence);
      } catch {
        try {
          await mods.setPersistence(auth, mods.browserLocalPersistence);
        } catch {
          /* keep default persistence */
        }
      }
      return auth;
    }
  }

  function pickAuth() {
    if (defaultAuth && defaultAuth.currentUser) return defaultAuth;
    if (namedAuth && namedAuth.currentUser) return namedAuth;
    return defaultAuth || namedAuth;
  }

  function currentUser() {
    const auth = pickAuth();
    return auth && auth.currentUser ? auth.currentUser : null;
  }

  function dbForCurrentUser() {
    const auth = pickAuth();
    if (auth && auth.app && mods) return mods.getFirestore(auth.app);
    return db;
  }

  async function readDoc(ref) {
    try {
      const snap = await mods.getDoc(ref);
      return snap.exists() ? snap.data() || {} : null;
    } catch (error) {
      const code = String((error && error.code) || "");
      if (/permission|not-found/i.test(code)) return null;
      throw error;
    }
  }

  async function fetchSnapshot(user) {
    const uid = user && user.uid;
    const store = dbForCurrentUser();
    if (!uid || !store) return null;
    const [nh, indonesian, lang, ha, ms] = await Promise.all([
      readDoc(mods.doc(store, "users", uid)),
      readDoc(mods.doc(store, "users", uid, "apps", "indonesian")),
      readDoc(mods.doc(store, "users", uid, "apps", "lang-scene-3d")),
      readDoc(mods.doc(store, "users", uid, "apps", "ha3d")),
      readDoc(mods.doc(store, "users", uid, "apps", "ms3d")),
    ]);
    return { nh, id: indonesian, lang, ha, ms };
  }

  async function refreshCloud() {
    const user = currentUser();
    if (!user) {
      state.signedIn = false;
      state.email = "";
      state.snapshot = null;
      state.lastFetched = 0;
      if (root.PortalProgress) root.PortalProgress.setCloudSnapshot(null);
      emit();
      return null;
    }
    const email = String(user.email || "").toLowerCase();
    if (email && email !== ALLOWED_EMAIL) {
      state.error = "請使用已授權的 Google 帳號登入";
      await signOut();
      return null;
    }
    const gen = ++fetchGen;
    state.loading = true;
    state.error = "";
    emit();
    try {
      const snapshot = await fetchSnapshot(user);
      if (gen !== fetchGen) return state.snapshot;
      state.snapshot = snapshot;
      state.signedIn = true;
      state.email = user.email || "";
      state.lastFetched = Date.now();
      if (root.PortalProgress) root.PortalProgress.setCloudSnapshot(snapshot);
      return snapshot;
    } catch (error) {
      if (gen !== fetchGen) return state.snapshot;
      state.error = zhError(error);
      return state.snapshot;
    } finally {
      if (gen === fetchGen) {
        state.loading = false;
        emit();
      }
    }
  }

  async function handleUser() {
    activeAuth = pickAuth();
    const user = currentUser();
    if (!user) {
      state.signedIn = false;
      state.email = "";
      state.snapshot = null;
      if (root.PortalProgress) root.PortalProgress.setCloudSnapshot(null);
      emit();
      return;
    }
    await refreshCloud();
  }

  async function start() {
    if (started) return publicState();
    started = true;
    try {
      await loadSdk();
      namedApp = ensureApp(APP_NAME);
      defaultApp = ensureApp("[DEFAULT]");
      namedAuth = await ensureAuth(namedApp);
      defaultAuth = await ensureAuth(defaultApp);
      db = mods.getFirestore(defaultApp);
      state.ready = true;
      mods.onAuthStateChanged(defaultAuth, () => {
        handleUser();
      });
      mods.onAuthStateChanged(namedAuth, () => {
        handleUser();
      });
      await handleUser();
    } catch (error) {
      state.ready = false;
      state.error = zhError(error);
      emit();
    }
    return publicState();
  }

  function signIn() {
    state.error = "";
    emit();
    const auth = defaultAuth || namedAuth;
    if (!auth || !mods) {
      state.error = "同步服務準備中，請再按一次";
      emit();
      start().then(() => {
        state.error = "已經準備好，請再按一次登入";
        emit();
      });
      return;
    }
    const provider = new mods.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    let popup;
    try {
      popup = mods.signInWithPopup(auth, provider, mods.browserPopupRedirectResolver);
    } catch (error) {
      state.error = zhError(error);
      emit();
      return;
    }
    popup
      .then(() => refreshCloud())
      .catch((error) => {
        state.error = zhError(error);
        emit();
      });
  }

  async function signOut() {
    try {
      if (defaultAuth && mods) await mods.signOut(defaultAuth);
    } catch {
      /* ignore */
    }
    try {
      if (namedAuth && mods) await mods.signOut(namedAuth);
    } catch {
      /* ignore */
    }
    state.signedIn = false;
    state.email = "";
    state.snapshot = null;
    state.loading = false;
    if (root.PortalProgress) root.PortalProgress.setCloudSnapshot(null);
    emit();
  }

  root.PortalCloud = {
    start,
    signIn,
    signOut,
    refresh: refreshCloud,
    onChange,
    getState: publicState,
  };
})(typeof window !== "undefined" ? window : globalThis);
