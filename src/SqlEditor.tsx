import { useState, type FormEvent } from "react";

type QueryResult = {
  columns: string[];
  rows: unknown[][];
  truncated: boolean;
};

function isQueryResult(value: unknown): value is QueryResult {
  return typeof value === "object" && value !== null
    && "columns" in value && Array.isArray(value.columns)
    && value.columns.every((column: unknown) => typeof column === "string")
    && "rows" in value && Array.isArray(value.rows) && value.rows.every(Array.isArray)
    && "truncated" in value && typeof value.truncated === "boolean";
}

const examples = [
  { label: "Tablolar", query: "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;" },
  { label: "Görevler", query: "SELECT id, title, due, owner, done, created_at FROM tasks ORDER BY created_at DESC LIMIT 50;" },
  { label: "Alışveriş", query: "SELECT id, name, done, created_at FROM shopping_items ORDER BY created_at DESC LIMIT 50;" },
  { label: "Bağlantı testi", query: "SELECT current_database() AS database, now() AS server_time;" },
];

function cellText(value: unknown): string {
  if (value === null) return "NULL";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > 1000 ? `${text.slice(0, 1000)}…` : text;
}

export default function SqlEditor() {
  const [token, setToken] = useState("");
  const [query, setQuery] = useState(examples[0].query);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function runQuery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/admin/sql", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ query }),
        cache: "no-store",
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const message = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
          ? body.error : "Sorgu tamamlanamadı.";
        throw new Error(message);
      }
      if (!isQueryResult(body)) throw new Error("Sunucu geçersiz bir sorgu sonucu döndürdü.");
      setResult(body);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Sunucuya bağlanılamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="sql-editor">
      <div className="welcome-row">
        <div>
          <p className="eyebrow">YÖNETİCİ ARAÇLARI</p>
          <h1>SQL Editörü</h1>
          <p className="welcome-subtitle">Neon veritabanını yalnızca okuma modunda sorgulayın.</p>
        </div>
      </div>
      <div className="storage-warning">
        SELECT / WITH · En fazla 200 satır · 5 saniye zaman sınırı.
        INSERT, UPDATE, DELETE ve şema değişiklikleri desteklenmez.
        Yönetici anahtarını yalnızca güvenilir cihazınızda kullanın.
      </div>
      <form className="panel sql-form" onSubmit={runQuery}>
        <label htmlFor="sql-token">Yönetici anahtarı</label>
        <input id="sql-token" type="password" autoComplete="off" value={token}
          maxLength={256} required disabled={busy}
          onChange={(event) => { setToken(event.target.value); setResult(null); }}
          placeholder="SQL_ADMIN_TOKEN" />
        <p className="sql-help">Anahtar bu sayfanın belleğinde tutulur; kaydedilmez. Ayrıldığınızda temizlenir.</p>
        <div className="sql-examples" aria-label="Örnek sorgular">
          {examples.map((example) => (
            <button type="button" key={example.label} disabled={busy}
              onClick={() => { setQuery(example.query); setResult(null); setError(""); }}>
              {example.label}
            </button>
          ))}
        </div>
        <label htmlFor="sql-query">SQL sorgusu</label>
        <textarea id="sql-query" value={query} onChange={(event) => setQuery(event.target.value)}
          required maxLength={10000} spellCheck={false} rows={8} disabled={busy} />
        <div className="sql-actions">
          <button type="submit" className="primary-button" disabled={busy || !token.trim() || !query.trim()}>
            {busy ? "Çalıştırılıyor..." : "Sorguyu çalıştır"}
          </button>
          <button type="button" className="text-button" disabled={busy}
            onClick={() => { setToken(""); setResult(null); setError(""); }}>Anahtarı ve sonuçları temizle</button>
        </div>
      </form>
      {error && <div className="storage-warning" role="alert">{error}</div>}
      {result && (
        <article className="panel sql-results">
          <h2>Sonuçlar</h2>
          <p role="status">{result.rows.length} satır{result.truncated ? " — ilk 200 satır gösteriliyor; sorguyu daraltın." : ""}</p>
          <div className="sql-table-scroll">
            <table>
              <thead><tr>{result.columns.map((column, index) => <th key={`${column}-${index}`} scope="col">{column}</th>)}</tr></thead>
              <tbody>{result.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>{row.map((cell, index) => <td key={index}>{cellText(cell)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
          {result.rows.length === 0 && <p className="empty-state">Sorgu kayıt döndürmedi.</p>}
        </article>
      )}
    </section>
  );
}
