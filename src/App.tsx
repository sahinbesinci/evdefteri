import { useEffect, useState, type FormEvent } from "react";
import LoginScreen, { type User } from "./LoginScreen";
import SqlEditor from "./SqlEditor";
import ThemePicker from "./ThemePicker";

type Task = {
  id: string;
  title: string;
  due: string;
  owner: string;
  done: boolean;
};

type ShoppingItem = {
  id: string;
  name: string;
  done: boolean;
};

type Member = {
  email: string;
  name: string | null;
  picture: string | null;
};

type Page = "overview" | "tasks" | "shopping" | "upcoming" | "sql";

const navItems: { page: Page; label: string; icon: string }[] = [
  { page: "overview", label: "Genel Bakış", icon: "⌂" },
  { page: "tasks", label: "Görevler", icon: "✓" },
  { page: "shopping", label: "Alışveriş Listesi", icon: "▤" },
  { page: "upcoming", label: "Yemek Planı", icon: "♧" },
  { page: "upcoming", label: "Bütçe & Faturalar", icon: "◉" },
  { page: "upcoming", label: "Notlar", icon: "▧" },
  { page: "sql", label: "SQL Editörü", icon: "▦" },
];

const UNAUTHORIZED_EVENT = "evdefteri:unauthorized";

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
  });
  const body: unknown = await response.json();

  if (response.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  if (!response.ok) {
    const message = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
      ? body.error
      : "İstek tamamlanamadı.";
    throw new Error(message);
  }

  return body as T;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Beklenmeyen bir hata oluştu.";
}

function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then(async (response) => {
        const body: unknown = await response.json();
        const loaded = response.ok && typeof body === "object" && body !== null && "user" in body ? body.user as User : null;
        if (active) setUser(loaded);
      })
      .catch(() => { if (active) setUser(null); });
    const onUnauthorized = () => setUser(null);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, []);

  async function logout() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.google?.accounts.id.disableAutoSelect();
      setUser(null);
    }
  }

  if (user === undefined) return <div className="auth-loading" role="status">Yükleniyor...</div>;
  if (!user) return <LoginScreen onLogin={setUser} />;
  return <HomeApp user={user} onLogout={logout} />;
}

function memberLabel(member: Pick<Member, "email" | "name">): string {
  return member.name ?? member.email;
}

function initials(text: string, max = 1): string {
  return text
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, max)
    .map((part) => part.charAt(0).toLocaleUpperCase("tr-TR"))
    .join("");
}

function MemberAvatar({ member, index = 0, className = "", highlight = false }: {
  member: Member;
  index?: number;
  className?: string;
  highlight?: boolean;
}) {
  const label = memberLabel(member);
  const classes = `avatar ${index % 2 === 0 ? "avatar-s" : "avatar-e"} ${highlight ? "avatar-me" : ""} ${className}`;
  if (member.picture) {
    return <img className={`${classes} avatar-photo`} src={member.picture} alt={label} title={label} referrerPolicy="no-referrer" />;
  }
  return <div className={classes} title={label} role="img" aria-label={label}>{initials(label)}</div>;
}

function MemberStack({ members, currentEmail, small = false }: { members: Member[]; currentEmail?: string; small?: boolean }) {
  return (
    <div className={`avatar-pair ${small ? "small" : ""}`} aria-label={`Ev halkı: ${members.map(memberLabel).join(", ")}`}>
      {members.map((member, index) => (
        <MemberAvatar key={member.email} member={member} index={index} highlight={member.email === currentEmail} />
      ))}
    </div>
  );
}

function HomeApp({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [page, setPage] = useState<Page>(() => window.location.hash === "#sql" ? "sql" : "overview");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [shopping, setShopping] = useState<ShoppingItem[]>([]);
  const [members, setMembers] = useState<Member[]>([{ email: user.email, name: user.name, picture: user.picture }]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState("");
  const [shoppingDraft, setShoppingDraft] = useState("");
  const [toast, setToast] = useState("");

  const pendingTasks = tasks.filter((task) => !task.done);
  const pendingShopping = shopping.filter((item) => !item.done);
  const today = new Intl.DateTimeFormat("tr-TR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const heading = page === "overview" ? "Genel Bakış" : page === "tasks" ? "Görevler" : page === "shopping" ? "Alışveriş Listesi" : page === "sql" ? "SQL Editörü" : "Çok yakında";

  useEffect(() => {
    const syncHash = () => setPage(window.location.hash === "#sql" ? "sql" : "overview");
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const [loadedTasks, loadedShopping, loadedMembers] = await Promise.all([
          apiRequest<Task[]>("/tasks"),
          apiRequest<ShoppingItem[]>("/shopping-items"),
          apiRequest<Member[]>("/members"),
        ]);
        if (active) {
          setTasks(loadedTasks);
          setShopping(loadedShopping);
          if (loadedMembers.length > 0) setMembers(loadedMembers);
          setApiError(null);
        }
      } catch (error) {
        if (active) setApiError(errorMessage(error));
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void loadData();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 2400);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = taskDraft.trim();
    if (!title) return;
    try {
      const task = await apiRequest<Task>("/tasks", {
        method: "POST",
        body: JSON.stringify({ title, due: "Bugün" }),
      });
      setTasks((current) => [task, ...current]);
      setTaskDraft("");
      setApiError(null);
      setToast("Görev eklendi");
    } catch (error) {
      setApiError(errorMessage(error));
    }
  }

  async function addShoppingItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = shoppingDraft.trim();
    if (!name) return;
    try {
      const item = await apiRequest<ShoppingItem>("/shopping-items", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setShopping((current) => [...current, item]);
      setShoppingDraft("");
      setApiError(null);
      setToast("Listeye eklendi");
    } catch (error) {
      setApiError(errorMessage(error));
    }
  }

  async function toggleTask(id: string) {
    const task = tasks.find((current) => current.id === id);
    if (!task) return;
    try {
      const updatedTask = await apiRequest<Task>(`/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ done: !task.done }),
      });
      setTasks((current) => current.map((currentTask) => currentTask.id === id ? updatedTask : currentTask));
      setApiError(null);
    } catch (error) {
      setApiError(errorMessage(error));
    }
  }

  async function toggleShoppingItem(id: string) {
    const item = shopping.find((current) => current.id === id);
    if (!item) return;
    try {
      const updatedItem = await apiRequest<ShoppingItem>(`/shopping-items/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ done: !item.done }),
      });
      setShopping((current) => current.map((currentItem) => currentItem.id === id ? updatedItem : currentItem));
      setApiError(null);
    } catch (error) {
      setApiError(errorMessage(error));
    }
  }

  function openPage(nextPage: Page) {
    window.history.replaceState(null, "", nextPage === "sql" ? "#sql" : window.location.pathname + window.location.search);
    setPage(nextPage);
    if (nextPage === "upcoming") setToast("Bu bölüm sonraki adımlarda eklenecek");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); openPage("overview"); }}>
          <span className="brand-mark">e</span>
          <span>ev defteri<span className="brand-period">.</span></span>
        </a>

        <div className="home-switcher">
          <div className="home-icon home-monogram" aria-hidden="true">{members.map((member) => initials(memberLabel(member))).join("").slice(0, 3)}</div>
          <div className="home-copy"><strong>Bizim Ev</strong><span>{members.map((member) => memberLabel(member).split(" ")[0]).join(" & ")}</span></div>
          <span className="switch-chevron">⌄</span>
        </div>

        <p className="nav-caption">MENÜ</p>
        <nav className="side-nav" aria-label="Ana menü">
          {navItems.map((item, index) => (
            <button
              className={`nav-link ${page === item.page && (page !== "upcoming" || index === 3) ? "active" : ""}`}
              key={`${item.label}-${index}`}
              onClick={() => openPage(item.page)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.page === "tasks" && pendingTasks.length > 0 && <span className="nav-count">{pendingTasks.length}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="invite-card">
            <div className="invite-spark">✳</div>
            <strong>Birlikte daha kolay</strong>
            <p>Ev hayatınızı paylaşarak planlayın.</p>
            <button onClick={() => setToast("Davet özelliği yakında")}>Eşini davet et <span>→</span></button>
          </div>
          <div className="profile">
            <MemberAvatar member={{ email: user.email, name: user.name, picture: user.picture }} index={Math.max(0, members.findIndex((member) => member.email === user.email))} />
            <div className="profile-copy"><strong>{user.name}</strong><span>{user.email}</span></div>
            <button className="more-button" aria-label="Çıkış yap" title="Çıkış yap" onClick={onLogout}>⎋</button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>Bizim Ev</span><span className="crumb-slash">/</span><strong>{heading}</strong></div>
          <div className="topbar-right">
            <span className="date-label">{today}</span>
            <ThemePicker />
            <button className="icon-button logout-button" aria-label="Çıkış yap" title="Çıkış yap" onClick={onLogout}>⎋</button>
            <button className="icon-button notification-button" aria-label="Bildirimler" onClick={() => setToast("Yeni bildirimin yok")}>
              ♧<i />
            </button>
            <MemberStack members={members} currentEmail={user.email} />
          </div>
        </header>

        <div className="page-content">
          {page !== "sql" && apiError && <div className="storage-warning" role="alert">{apiError}</div>}
          {page !== "sql" && isLoading && <div className="storage-warning" role="status">Veritabanından yükleniyor...</div>}
          {page === "sql" && <SqlEditor />}
          {page === "overview" && (
            <>
              <section className="welcome-row">
                <div>
                  <p className="eyebrow">{today}</p>
                  <h1>Merhaba, <span>{user.name.split(" ")[0]}</span> <span className="wave">✳</span></h1>
                  <p className="welcome-subtitle">Eviniz için güzel bir gün. İşte bugünkü planınız.</p>
                </div>
                <button className="primary-button" onClick={() => { setPage("tasks"); document.getElementById("task-input")?.focus(); }}>
                  <span>＋</span> Yeni görev
                </button>
              </section>

              <section className="summary-grid" aria-label="Günlük özet">
                <article className="summary-card task-summary">
                  <div className="summary-icon">✓</div>
                  <div><p>Bugünkü görevler</p><strong>{pendingTasks.length}<span> / {tasks.length}</span></strong></div>
                  <div className="summary-decoration">↗</div>
                </article>
                <article className="summary-card shopping-summary">
                  <div className="summary-icon">▤</div>
                  <div><p>Alınacaklar</p><strong>{pendingShopping.length}<span> ürün</span></strong></div>
                  <div className="summary-decoration">⌑</div>
                </article>
                <article className="summary-card home-summary">
                  <div className="summary-icon">⌂</div>
                  <div><p>Evdeki kişiler</p><strong>{members.length}<span> kişi</span></strong></div>
                  <div className="member-mini"><MemberStack members={members} small /></div>
                </article>
              </section>

              <section className="dashboard-grid">
                <article className="panel tasks-panel">
                  <div className="panel-heading">
                    <div><div className="panel-title-row"><span className="section-dot green-dot" /><h2>Bugünün görevleri</h2></div><p>Birlikte halledilecek küçük işler</p></div>
                    <button className="text-button" onClick={() => setPage("tasks")}>Tümünü gör <span>→</span></button>
                  </div>
                  <form className="inline-add" onSubmit={addTask}>
                    <span className="add-plus">＋</span>
                    <input id="task-input" value={taskDraft} onChange={(event) => setTaskDraft(event.target.value)} placeholder="Yeni bir görev ekle..." aria-label="Yeni görev" />
                    {taskDraft.trim() && <button type="submit">Ekle</button>}
                  </form>
                  <div className="task-list">
                    {tasks.slice(0, 4).map((task) => <TaskRow key={task.id} task={task} members={members} onToggle={toggleTask} />)}
                    {!isLoading && tasks.length === 0 && <p className="empty-state">Henüz görev yok. İlk görevinizi ekleyin.</p>}
                  </div>
                  <div className="panel-footer"><span className="footer-check">✓</span> {pendingTasks.length === 0 ? "Harika, tüm görevler tamamlandı!" : `${pendingTasks.length} görev kaldı`}</div>
                </article>

                <article className="panel shopping-panel">
                  <div className="panel-heading">
                    <div><div className="panel-title-row"><span className="section-dot orange-dot" /><h2>Alışveriş listesi</h2></div><p>Bir dahaki market alışverişiniz için</p></div>
                    <button className="text-button" onClick={() => setPage("shopping")}>Listeye git <span>→</span></button>
                  </div>
                  <form className="shopping-add" onSubmit={addShoppingItem}>
                    <input value={shoppingDraft} onChange={(event) => setShoppingDraft(event.target.value)} placeholder="Listeye ürün ekle..." aria-label="Alışveriş ürünü" />
                    <button type="submit" aria-label="Ürün ekle">＋</button>
                  </form>
                  <div className="shopping-list">
                    {shopping.slice(0, 4).map((item) => <ShoppingRow key={item.id} item={item} onToggle={toggleShoppingItem} />)}
                    {shopping.length === 0 && <p className="empty-state">Listeniz boş. İlk ürünü ekleyin.</p>}
                  </div>
                  <div className="shopping-footer"><span>Bu liste ortak</span><MemberStack members={members} small /></div>
                </article>
              </section>

              <section className="bottom-note">
                <div className="note-icon">✳</div>
                <div><strong>Ufak bir hatırlatma</strong><p>Paylaştığınız her şey ikinizin de gününü kolaylaştırır.</p></div>
                <span className="note-leaf">✿</span>
              </section>
            </>
          )}

          {page === "tasks" && (
            <section className="single-panel">
              <div className="welcome-row compact">
                <div><p className="eyebrow">ORTAK YAŞAM</p><h1>Görevler</h1><p className="welcome-subtitle">Evde yapılacakları birlikte takip edin.</p></div>
              </div>
              <article className="panel">
                <div className="panel-heading"><div><div className="panel-title-row"><span className="section-dot green-dot" /><h2>Tüm görevler</h2></div><p>{pendingTasks.length} tamamlanmamış görev</p></div></div>
                <form className="inline-add" onSubmit={addTask}><span className="add-plus">＋</span><input id="task-input" value={taskDraft} onChange={(event) => setTaskDraft(event.target.value)} placeholder="Yeni bir görev ekle..." aria-label="Yeni görev" />{taskDraft.trim() && <button type="submit">Ekle</button>}</form>
                <div className="task-list">{tasks.map((task) => <TaskRow key={task.id} task={task} members={members} onToggle={toggleTask} />)}</div>
                {tasks.length === 0 && <p className="empty-state">Henüz görev yok. Bir tane ekleyerek başlayın.</p>}
              </article>
            </section>
          )}

          {page === "shopping" && (
            <section className="single-panel">
              <div className="welcome-row compact">
                <div><p className="eyebrow">ORTAK YAŞAM</p><h1>Alışveriş Listesi</h1><p className="welcome-subtitle">İhtiyaçlarınızı ekleyin, markette aldıklarınızı işaretleyin.</p></div>
              </div>
              <article className="panel">
                <div className="panel-heading"><div><div className="panel-title-row"><span className="section-dot orange-dot" /><h2>Bizim alışveriş listemiz</h2></div><p>{pendingShopping.length} ürün alınmayı bekliyor</p></div><MemberStack members={members} small /></div>
                <form className="shopping-add full" onSubmit={addShoppingItem}><input value={shoppingDraft} onChange={(event) => setShoppingDraft(event.target.value)} placeholder="Örn. zeytinyağı..." aria-label="Alışveriş ürünü" /><button type="submit"><span>＋</span> Ürün ekle</button></form>
                <div className="shopping-list full-list">{shopping.map((item) => <ShoppingRow key={item.id} item={item} onToggle={toggleShoppingItem} />)}</div>
                {shopping.length === 0 && <p className="empty-state">Listeniz boş. İlk ürünü ekleyin.</p>}
                {shopping.length > 0 && <div className="panel-footer"><span className="footer-check">✓</span> {pendingShopping.length === 0 ? "Alışveriş tamamlandı!" : `${pendingShopping.length} ürün alınacak`}</div>}
              </article>
            </section>
          )}

          {page === "upcoming" && (
            <section className="coming-soon">
              <span className="coming-icon">✳</span>
              <p className="eyebrow">SIRADAKİ ADIMLARDA</p>
              <h1>Bu alanı birlikte şekillendirelim.</h1>
              <p>Önce görevler ve alışveriş listesiyle başlıyoruz. Yemek planı, bütçe ve notlar sonraki aşamalarda eklenecek.</p>
              <button className="primary-button" onClick={() => setPage("overview")}>Genel bakışa dön <span>→</span></button>
            </section>
          )}
        </div>
      </main>

      <nav className="mobile-nav" aria-label="Mobil menü">
        {navItems.filter((item) => item.page !== "upcoming").map((item) => (
          <button key={item.label} className={page === item.page ? "mobile-active" : ""} onClick={() => openPage(item.page)}>
            <span>{item.icon}</span>{item.page === "overview" ? "Ana Sayfa" : item.page === "tasks" ? "Görevler" : item.page === "sql" ? "SQL" : "Alışveriş"}
          </button>
        ))}
      </nav>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function TaskRow({ task, members, onToggle }: { task: Task; members: Member[]; onToggle: (id: string) => void }) {
  const ownerIndex = members.findIndex((member) => member.email === task.owner);
  const owner = ownerIndex >= 0 ? members[ownerIndex] : { email: task.owner, name: null, picture: null };
  return (
    <div className={`task-row ${task.done ? "is-done" : ""}`}>
      <button className={`check-button ${task.done ? "checked" : ""}`} onClick={() => onToggle(task.id)} aria-label={task.done ? "Görevi tamamlanmadı olarak işaretle" : "Görevi tamamlandı olarak işaretle"}>
        {task.done && <span>✓</span>}
      </button>
      <div className="task-copy"><strong>{task.title}</strong><span>{task.due}</span></div>
      <MemberAvatar member={owner} index={Math.max(0, ownerIndex)} className="task-avatar" />
    </div>
  );
}

function ShoppingRow({ item, onToggle }: { item: ShoppingItem; onToggle: (id: string) => void }) {
  return (
    <div className={`shopping-row ${item.done ? "is-done" : ""}`}>
      <button className={`check-button shopping-check ${item.done ? "checked" : ""}`} onClick={() => onToggle(item.id)} aria-label={item.done ? "Ürünü alınmadı olarak işaretle" : "Ürünü alındı olarak işaretle"}>
        {item.done && <span>✓</span>}
      </button>
      <span>{item.name}</span>
      {item.done && <small>Alındı</small>}
    </div>
  );
}

export default App;
