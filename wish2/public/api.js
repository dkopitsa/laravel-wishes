const fallback = new Map([
  [400, "Проверьте введённые данные."],
  [401, "Войдите в аккаунт, чтобы продолжить."],
  [403, "У вас нет прав для этого действия."],
  [404, "Список или подарок недоступен."],
  [413, "Слишком большой объём данных."],
  [419, "Сессия обновилась. Повторите действие."],
  [422, "Проверьте введённые данные."],
  [429, "Слишком много попыток. Попробуйте чуть позже."],
]);

export class ApiError extends Error {
  constructor(status, message) {
    super(message ?? fallback.get(status) ?? "Сервис временно недоступен. Попробуйте ещё раз.");
    this.status = status;
  }
}

export async function request(path, { method = "GET", data, csrf } = {}) {
  const headers = { Accept: "application/json" };
  if (data !== undefined) headers["Content-Type"] = "application/json";
  if (csrf) headers["X-CSRF-TOKEN"] = csrf;

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Связь с сервером прервалась. Проверьте соединение и повторите действие.");
  }

  if (response.status === 204) return null;
  let json;
  try {
    if (response.headers.get("content-type")?.includes("application/json")) json = await response.json();
  } catch {
    throw new ApiError(response.status);
  }
  if (!response.ok) {
    const message = json?.message;
    // Laravel supplies the Russian text for business errors and technical text for other errors.
    throw new ApiError(response.status, typeof message === "string" && /[А-Яа-яЁё]/.test(message) ? message : undefined);
  }
  if (json === undefined) throw new ApiError(502);
  return json;
}

export function linkUrl(value, image = false) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!url.username && !url.password && (url.protocol === "https:" || (!image && url.protocol === "http:"))) {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function createId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export function parsePrice(raw) {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) throw new Error("Укажите цену в рублях, например 1990 или 1990,50.");
  const [whole, fraction = ""] = value.split(".");
  const kopecks = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (kopecks > 1_000_000_000) throw new Error("Укажите цену до 10 000 000 ₽.");
  return kopecks;
}
