import { createHash, timingSafeEqual } from "node:crypto";
import { DatabaseConfigurationError, ensureDatabase } from "./database.js";

export class SqlEditorError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireSqlAdmin(request) {
  const expected = process.env.SQL_ADMIN_TOKEN;
  if (!expected || expected.length < 32 || expected.length > 256) {
    throw new SqlEditorError(503, "SQL editörü kapalı. Sunucuda 32-256 karakterlik SQL_ADMIN_TOKEN tanımlayın.");
  }

  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (supplied.length > 256 || !timingSafeEqual(
    createHash("sha256").update(supplied).digest(),
    createHash("sha256").update(expected).digest(),
  )) {
    throw new SqlEditorError(401, "Yönetici anahtarı geçersiz.");
  }
}

export function prepareReadQuery(value) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 10000) {
    throw new SqlEditorError(400, "1-10000 karakter arasında bir SQL sorgusu yazın.");
  }

  const query = value.trim().replace(/;$/, "").trim();
  if (!/^(select|with)\b/i.test(query) || query.includes(";")) {
    throw new SqlEditorError(400, "Yalnızca tek bir SELECT veya WITH sorgusu desteklenir. Sorgu içinde noktalı virgül kullanmayın.");
  }

  return `SELECT * FROM (\n${query}\n) AS editor_result LIMIT 201`;
}

export async function executeReadQuery(query) {
  const prepared = prepareReadQuery(query);
  const { sql } = await ensureDatabase();
  try {
    const [, , result] = await sql.transaction([
      sql.query("SET LOCAL statement_timeout = '5s'"),
      sql.query("SET LOCAL lock_timeout = '1s'"),
      sql.query(prepared),
    ], { readOnly: true, arrayMode: true, fullResults: true });

    const rows = result.rows.slice(0, 200);
    const response = {
      columns: result.fields.map((field) => field.name),
      rows,
      truncated: result.rows.length > 200,
    };
    if (Buffer.byteLength(JSON.stringify(response), "utf8") > 512 * 1024) {
      throw new SqlEditorError(413, "Sonuç 512 KB sınırını aştı. Daha az sütun veya satır seçin.");
    }
    return response;
  } catch (error) {
    if (error instanceof SqlEditorError || error instanceof DatabaseConfigurationError) throw error;
    const code = error && typeof error === "object" && "code" in error ? error.code : "unknown";
    console.error("SQL editörü sorgusu başarısız; hata kodu:", code);
    throw new SqlEditorError(400, "Sorgu çalıştırılamadı. SQL sözdizimini kontrol edin. Yazma işlemleri yasaktır; zaman sınırı 5 saniyedir.");
  }
}
