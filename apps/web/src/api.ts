export type Workspace = {
  id: string;
  name: string;
  mode: string;
  role: string;
};
export type Me = {
  name: string;
  email: string;
  csrf: string;
  organizations: Workspace[];
};
export type RecordRow = {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  amount?: number;
  description?: string;
  state?: string;
  method?: string;
  evidence?: string;
  created_at: string;
  debit_account?: string;
  credit_account?: string;
  source_id?: string;
  action?: string;
  resource_id?: string;
};
export type Collection = {
  items: RecordRow[];
  total: number;
  page: number;
  size: number;
};
export type Overview = {
  currency: string;
  captured: number;
  pending: number;
  failed: number;
  count: number;
  captured_count: number;
  daily: { date: string; amount: number }[];
  methods: { method: string; amount: number }[];
};
let csrf = "";
export function setCsrf(value: string) {
  csrf = value;
}
export async function api<T>(
  path: string,
  body?: unknown,
  key?: string,
): Promise<T> {
  const response = await fetch("/api/v1" + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrf,
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response
      .json()
      .catch(() => ({ detail: "The request could not be completed" }));
    throw new Error(
      typeof result.detail === "string"
        ? result.detail
        : Array.isArray(result.detail)
          ? result.detail
              .map(
                (issue: { loc?: (string | number)[]; msg?: string }) =>
                  `${(issue.loc ?? []).filter((part) => part !== "body").join(" › ")} — ${issue.msg ?? "Invalid value"}`,
              )
              .join("\n")
          : "Please check your entries and try again",
    );
  }
  return response.json() as Promise<T>;
}
export function money(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}
export function toPaise(value: string): number {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value))
    throw new Error("Enter a positive amount with up to two decimal places");
  const [whole, fraction = ""] = value.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (result <= 0) throw new Error("Amount must be greater than zero");
  return result;
}
