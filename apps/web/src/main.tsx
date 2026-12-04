import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  NavLink,
  useLocation,
  Navigate,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
  useMutation,
} from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import {
  FileText,
  LayoutDashboard,
  ArrowDownLeft,
  ArrowUpRight,
  Users,
  Package,
  BookOpen,
  Activity,
  Search,
  ChevronDown,
  Plus,
  Download,
  X,
  Landmark,
  Menu,
  LogOut,
  Sun,
  Moon,
  ShieldCheck,
  CircleHelp,
  ArrowRightLeft,
  Check,
  Clock3,
  CreditCard,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  api,
  setCsrf,
  money,
  toPaise,
  type Me,
  type Collection,
  type Overview,
  type RecordRow,
} from "./api";
import "./styles.css";
import {
  Builder,
  EditBuilder,
  PageLibrary,
  PublicCheckout,
} from "./collections";

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 10000 } },
});
const navigation = [
  {
    group: "WORKSPACE",
    items: [
      { path: "overview", label: "Overview", icon: LayoutDashboard },
      { path: "activity", label: "Activity", icon: Activity },
    ],
  },
  {
    group: "FINANCIAL OPERATIONS",
    items: [
      { path: "payments", label: "Payments", icon: ArrowRightLeft },
      { path: "payment-pages", label: "Payment pages", icon: FileText },
      { path: "ledger", label: "Financial ledger", icon: BookOpen },
    ],
  },
  {
    group: "BUSINESS",
    items: [
      { path: "customers", label: "Customers", icon: Users },
      { path: "products", label: "Products & services", icon: Package },
    ],
  },
];
function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Landmark size={22} />
      </span>
      finledger<span className="brand-dot">.</span>
    </div>
  );
}
function ErrorMessage({ error }: { error: unknown }) {
  return error ? (
    <p className="error" role="alert">
      {error instanceof Error ? error.message : "Something went wrong"}
    </p>
  ) : null;
}
function Auth({ onDone }: { onDone: () => void }) {
  const [register, setRegister] = useState(false);
  const mutation = useMutation({
    mutationFn: (data: Record<string, string>) =>
      api<{ csrf: string }>("/auth/" + (register ? "register" : "login"), data),
    onSuccess: (data) => {
      setCsrf(data.csrf);
      onDone();
    },
  });
  return (
    <main className="auth-page">
      <section className="auth-story">
        <Brand />
        <div>
          <span className="eyebrow">YOUR FINANCES, CONNECTED</span>
          <h1>
            A clearer view.
            <br />A better way
            <br />
            to do business.
          </h1>
          <p>
            Collect payments, maintain financial records and reconcile your
            business finances in one workspace.
          </p>
        </div>
        <span className="auth-note">
          <ShieldCheck size={18} /> Financial operations with a complete audit
          trail
        </span>
      </section>
      <section className="auth-form">
        <div>
          <h2>{register ? "Start your workspace" : "Welcome back"}</h2>
          <p className="muted">
            {register
              ? "Create an account to organize your business finances."
              : "Sign in to your FinLedger account."}
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              mutation.mutate(
                Object.fromEntries(new FormData(event.currentTarget)) as Record<
                  string,
                  string
                >,
              );
            }}
          >
            {register && (
              <>
                <label>
                  Full name
                  <input
                    name="name"
                    required
                    minLength={2}
                    autoComplete="name"
                  />
                </label>
                <label>
                  Business name
                  <input
                    name="organization"
                    required
                    minLength={2}
                    autoComplete="organization"
                  />
                </label>
              </>
            )}
            <label>
              Email address
              <input name="email" type="email" required autoComplete="email" />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                required
                minLength={register ? 12 : 1}
                autoComplete={register ? "new-password" : "current-password"}
              />
            </label>
            {register && (
              <small className="muted">Use at least 12 characters.</small>
            )}
            <ErrorMessage error={mutation.error} />
            <button className="primary wide" disabled={mutation.isPending}>
              {mutation.isPending
                ? "Please wait…"
                : register
                  ? "Create workspace"
                  : "Sign in"}
            </button>
          </form>
          <button
            className="text-button"
            onClick={() => {
              setRegister(!register);
              mutation.reset();
            }}
          >
            {register
              ? "Already have an account? Sign in"
              : "New to FinLedger? Create an account"}
          </button>
          <p className="auth-foot">
            All payment activity in this release is sandbox activity.
          </p>
        </div>
      </section>
    </main>
  );
}
function Modal({
  open,
  close,
  title,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="modal" aria-describedby={undefined}>
          <header>
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="Close">
              <X size={20} />
            </Dialog.Close>
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function RecordForm({
  kind,
  base,
  close,
  refresh,
}: {
  kind: string;
  base: string;
  close: () => void;
  refresh: () => void;
}) {
  const [operationKey] = useState(() => crypto.randomUUID());
  const customers = useQuery({
    queryKey: [base, "customer-picker"],
    queryFn: () => api<Collection>(base + "/customers?size=100"),
    enabled: kind === "payments",
  });
  const mutation = useMutation({
    mutationFn: (values: Record<string, string>) => {
      const body: Record<string, unknown> = { ...values };
      if ("amount" in values) body.amount = toPaise(values.amount);
      return api(base + "/" + kind, body, operationKey);
    },
    onSuccess: () => {
      refresh();
      close();
    },
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          Object.fromEntries(new FormData(event.currentTarget)) as Record<
            string,
            string
          >,
        );
      }}
    >
      {kind === "customers" && (
        <>
          <label>
            Customer name
            <input name="name" required minLength={2} maxLength={120} />
          </label>
          <label>
            Email address
            <input name="email" type="email" required />
          </label>
          <label>
            Phone number
            <input name="phone" maxLength={30} />
          </label>
        </>
      )}
      {kind === "products" && (
        <label>
          Product or service name
          <input name="name" required minLength={2} maxLength={120} />
        </label>
      )}
      {kind === "payments" && (
        <>
          <p className="notice">
            This creates a sandbox payment. Resolve its outcome from the payment
            details.
          </p>
          <label>
            Customer
            <select name="customer_id" required defaultValue="">
              <option value="" disabled>
                Select a customer
              </option>
              {customers.data?.items.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} · {customer.email}
                </option>
              ))}
            </select>
          </label>
          <ErrorMessage error={customers.error} />
          {customers.data?.total === 0 && (
            <p className="muted">Add a customer before recording a payment.</p>
          )}
          <label>
            Description
            <input name="description" required minLength={2} maxLength={500} />
          </label>
          <label>
            Payment method
            <select name="method">
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="cash">Cash</option>
            </select>
          </label>
        </>
      )}
      {kind !== "customers" && (
        <label>
          Amount in INR
          <input
            name="amount"
            inputMode="decimal"
            placeholder="0.00"
            required
            pattern="[0-9]+(\.[0-9]{1,2})?"
          />
        </label>
      )}
      <ErrorMessage error={mutation.error} />
      <footer>
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={mutation.isPending}>
          {mutation.isPending
            ? "Saving…"
            : "Create " +
              (kind === "customers"
                ? "customer"
                : kind === "products"
                  ? "product"
                  : "payment")}
        </button>
      </footer>
    </form>
  );
}
function Status({ state }: { state?: string }) {
  return (
    <span className={"status " + state}>
      {state === "captured" ? (
        <Check size={12} />
      ) : state === "pending" ? (
        <Clock3 size={12} />
      ) : null}
      {state === "captured" ? "Completed" : state}
    </span>
  );
}
function FinancialTable({
  rows,
  kind,
  select,
}: {
  rows: RecordRow[];
  kind: string;
  select: (row: RecordRow) => void;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {kind === "payments" ? (
              <>
                <th>Transaction</th>
                <th>Method</th>
                <th>Status</th>
                <th>Date</th>
                <th className="numeric">Amount</th>
              </>
            ) : kind === "customers" ? (
              <>
                <th>Customer</th>
                <th>Email address</th>
                <th>Phone</th>
                <th>Added</th>
              </>
            ) : kind === "products" ? (
              <>
                <th>Product / service</th>
                <th>Currency</th>
                <th className="numeric">Unit price</th>
              </>
            ) : kind === "ledger" ? (
              <>
                <th>Journal entry</th>
                <th>Debit account</th>
                <th>Credit account</th>
                <th className="numeric">Debit = Credit</th>
              </>
            ) : (
              <>
                <th>Event</th>
                <th>Resource</th>
                <th>Recorded at</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {kind === "payments" ? (
                <>
                  <td>
                    <button className="row-button" onClick={() => select(row)}>
                      <span className="transaction-icon">
                        <ArrowDownLeft size={17} />
                      </span>
                      <span>
                        <strong>{row.description}</strong>
                        <small>
                          {row.id.slice(0, 8).toUpperCase()} · Sandbox
                        </small>
                      </span>
                    </button>
                  </td>
                  <td className="capitalize">
                    {row.method?.replace("_", " ")}
                  </td>
                  <td>
                    <Status state={row.state} />
                  </td>
                  <td>
                    {new Date(row.created_at).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                    })}
                  </td>
                  <td className="numeric strong">{money(row.amount ?? 0)}</td>
                </>
              ) : kind === "customers" ? (
                <>
                  <td>
                    <span className="customer-name">
                      <span className="avatar">
                        {row.name?.slice(0, 2).toUpperCase()}
                      </span>
                      <strong>{row.name}</strong>
                    </span>
                  </td>
                  <td>{row.email}</td>
                  <td>{row.phone || "—"}</td>
                  <td>{new Date(row.created_at).toLocaleDateString()}</td>
                </>
              ) : kind === "products" ? (
                <>
                  <td>
                    <strong>{row.name}</strong>
                  </td>
                  <td>INR</td>
                  <td className="numeric">{money(row.amount ?? 0)}</td>
                </>
              ) : kind === "ledger" ? (
                <>
                  <td>
                    <strong>{row.description}</strong>
                    <small>{row.source_id?.slice(0, 8)}</small>
                  </td>
                  <td>{row.debit_account}</td>
                  <td>{row.credit_account}</td>
                  <td className="numeric">{money(row.amount ?? 0)}</td>
                </>
              ) : (
                <>
                  <td>{row.action?.replaceAll(".", " · ")}</td>
                  <td className="mono">{row.resource_id?.slice(0, 12)}</td>
                  <td>{new Date(row.created_at).toLocaleString()}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && (
        <div className="empty">
          <BookOpen size={28} />
          <h3>No records yet</h3>
          <p>Your workspace records will appear here as you create them.</p>
        </div>
      )}
    </div>
  );
}
function Dashboard({
  base,
  days,
  select,
}: {
  base: string;
  days: number;
  select: (row: RecordRow) => void;
}) {
  const summary = useQuery({
    queryKey: [base, "overview", days],
    queryFn: () => api<Overview>(base + "/overview?days=" + days),
  });
  const recent = useQuery({
    queryKey: [base, "recent"],
    queryFn: () => api<Collection>(base + "/payments?size=5"),
  });
  if (summary.isPending)
    return (
      <div className="loading" role="status">
        Loading your financial overview…
      </div>
    );
  if (summary.error) return <ErrorMessage error={summary.error} />;
  const data = summary.data!;
  return (
    <>
      <div className="metrics">
        {[
          {
            label: "Gross collections",
            value: money(data.captured),
            note: "Captured sandbox payments",
            icon: ArrowDownLeft,
          },
          {
            label: "Pending collections",
            value: money(data.pending),
            note: "Awaiting payment outcome",
            icon: Clock3,
          },
          {
            label: "Successful payments",
            value: String(data.captured_count),
            note: `${data.count} total payment attempts`,
            icon: CreditCard,
          },
          {
            label: "Payment success rate",
            value: data.count
              ? ((data.captured_count / data.count) * 100).toFixed(1) + "%"
              : "—",
            note: "Captured / all payment attempts",
            icon: ShieldCheck,
          },
        ].map((metric) => (
          <section className="metric" key={metric.label}>
            <div>
              {metric.label}
              <metric.icon size={17} />
            </div>
            <h2>{metric.value}</h2>
            <small>{metric.note}</small>
          </section>
        ))}
      </div>
      <div className="charts">
        <section className="panel collections">
          <div className="panel-heading">
            <div>
              <h2>Collections over time</h2>
              <p>Daily captured payments · INR</p>
            </div>
            <span className="legend">
              <i /> Gross collections
            </span>
          </div>
          {data.daily.length ? (
            <div
              className="chart"
              role="img"
              aria-label={"Collections total " + money(data.captured)}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data.daily}
                  margin={{ top: 16, right: 16, bottom: 0, left: 0 }}
                >
                  <defs>
                    <linearGradient
                      id="collection-fill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="#176b57"
                        stopOpacity={0.16}
                      />
                      <stop
                        offset="100%"
                        stopColor="#176b57"
                        stopOpacity={0.01}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="3 4"
                    stroke="var(--border)"
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(date) =>
                      new Date(date).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                      })
                    }
                    axisLine={false}
                    tickLine={false}
                    minTickGap={30}
                    tick={{ fontSize: 12, fill: "#75808b" }}
                  />
                  <YAxis
                    tickFormatter={(value) => "₹" + value / 100000 + "k"}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: "#75808b" }}
                  />
                  <Tooltip
                    formatter={(value: number) => money(value)}
                    contentStyle={{
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="amount"
                    stroke="#23846c"
                    strokeWidth={2.5}
                    fill="url(#collection-fill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="empty">
              Complete a sandbox payment to see collections over time.
            </div>
          )}
          <details className="chart-data">
            <summary>View chart data</summary>
            <table>
              <tbody>
                {data.daily.map((item) => (
                  <tr key={item.date}>
                    <td>{item.date}</td>
                    <td>{money(item.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
        <section className="panel methods">
          <div className="panel-heading">
            <div>
              <h2>Payment methods</h2>
              <p>Share of captured collections</p>
            </div>
          </div>
          <div className="method-total">
            <span>Total collected</span>
            <strong>{money(data.captured)}</strong>
          </div>
          <div className="stacked-bar">
            {data.methods.map((method, index) => (
              <div
                key={method.method}
                style={{
                  width: (method.amount / data.captured) * 100 + "%",
                  background: ["#176b57", "#73aa96", "#b8d5c9", "#dbe9e2"][
                    index
                  ],
                }}
              />
            ))}
          </div>
          {data.methods.map((method, index) => (
            <div className="method-row" key={method.method}>
              <span>
                <i
                  style={{
                    background: ["#176b57", "#73aa96", "#b8d5c9", "#dbe9e2"][
                      index
                    ],
                  }}
                />
                {method.method.replace("_", " ")}
              </span>
              <strong>
                {((method.amount / data.captured) * 100).toFixed(1)}%
              </strong>
            </div>
          ))}
          {!data.methods.length && (
            <p className="muted">No captured payments in this period.</p>
          )}
          <div className="method-foot">
            <ShieldCheck size={16} /> Calculated from workspace records
          </div>
        </section>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Recent transactions</h2>
            <p>Your latest payment activity, in one place.</p>
          </div>
          <NavLink className="button-link" to="/payments">
            View all transactions
          </NavLink>
        </div>
        <ErrorMessage error={recent.error} />
        {recent.isPending ? (
          <div className="loading">Loading transactions…</div>
        ) : (
          <FinancialTable
            rows={recent.data?.items ?? []}
            kind="payments"
            select={select}
          />
        )}
      </section>
      <div className="bottom-note">
        <ShieldCheck size={14} /> Sandbox data · Amounts shown in INR{" "}
        <span>Every collection has a traceable financial record.</span>
      </div>
    </>
  );
}
function Records({
  base,
  kind,
  select,
}: {
  base: string;
  kind: string;
  select: (row: RecordRow) => void;
}) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useQuery({
    queryKey: [base, kind, debounced, page],
    queryFn: () =>
      api<Collection>(
        base +
          "/" +
          kind +
          "?search=" +
          encodeURIComponent(debounced) +
          "&page=" +
          page,
      ),
  });
  return (
    <section className="panel">
      {["payments", "customers", "products"].includes(kind) && (
        <div className="table-toolbar">
          <label className="search-box">
            <Search size={17} />
            <input
              aria-label="Search records"
              placeholder={"Search " + kind + "…"}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <span className="muted">{query.data?.total ?? 0} records</span>
        </div>
      )}
      <ErrorMessage error={query.error} />
      {query.isPending ? (
        <div className="loading" role="status">
          Loading records…
        </div>
      ) : (
        <FinancialTable
          rows={query.data?.items ?? []}
          kind={kind}
          select={select}
        />
      )}
      <div className="pagination">
        <span>Page {page}</span>
        <div>
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <button
            disabled={!query.data || page * 25 >= query.data.total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
function Workspace({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const [orgId, setOrgId] = useState(me.organizations[0]?.id ?? "");
  const [days, setDays] = useState(30);
  const [form, setForm] = useState<string | null>(null);
  const [selected, setSelected] = useState<RecordRow | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const [theme, setTheme] = useState(
    () => localStorage.getItem("finledger-theme") || "system",
  );
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
    };
    apply();
    media.addEventListener("change", apply);
    localStorage.setItem("finledger-theme", theme);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  const path = useLocation().pathname.slice(1) || "overview";
  const current = navigation
    .flatMap((group) => group.items)
    .find((item) => item.path === path);
  const base = "/organizations/" + orgId;
  const org = me.organizations.find((item) => item.id === orgId);
  const writable = ["owner", "administrator", "finance_manager"].includes(
    org?.role ?? "",
  );
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: [base] });
  };
  const resolve = useMutation({
    mutationFn: (outcome: string) =>
      api<RecordRow>(base + "/payments/" + selected?.id + "/simulate", {
        outcome,
      }),
    onSuccess: (row) => {
      setSelected(row);
      refresh();
    },
  });
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", {}),
    onSuccess: () => {
      queryClient.clear();
      window.location.assign("/");
    },
  });
  if (!current) return <Navigate to="/overview" replace />;
  return (
    <div className="shell">
      <aside className={mobileMenu ? "sidebar mobile-open" : "sidebar"}>
        <Brand />
        <div className="org-switch">
          <span className="workspace-icon">A</span>
          <select
            aria-label="Organization"
            value={orgId}
            onChange={(event) => {
              setOrgId(event.target.value);
              setSelected(null);
            }}
          >
            {me.organizations.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </div>
        <nav>
          {navigation.map((group) => (
            <div className="nav-group" key={group.group}>
              <span className="nav-heading">{group.group}</span>
              {group.items.map((item) => (
                <NavLink
                  key={item.path}
                  to={"/" + item.path}
                  onClick={() => setMobileMenu(false)}
                >
                  <item.icon size={18} />
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="side-action" onClick={() => setHelp(true)}>
            <CircleHelp size={18} />
            Help & documentation
          </button>
          <label className="theme-select">
            <Sun size={16} />
            <select
              aria-label="Color theme"
              value={theme}
              onChange={(event) => setTheme(event.target.value)}
            >
              <option value="system">System theme</option>
              <option value="light">Light theme</option>
              <option value="dark">Dark theme</option>
            </select>
          </label>
          <div className="profile">
            <span className="avatar">{me.name.slice(0, 2).toUpperCase()}</span>
            <div>
              <strong>{me.name}</strong>
              <small className="capitalize">{org?.role}</small>
            </div>
            <button
              className="icon-button"
              aria-label="Sign out"
              onClick={() => logout.mutate()}
            >
              <LogOut size={17} />
            </button>
          </div>
          <ErrorMessage error={logout.error} />
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-toggle"
              aria-label="Toggle navigation"
              onClick={() => setMobileMenu(!mobileMenu)}
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <span>/</span>
            <strong>{current.label}</strong>
          </div>
          <div className="topbar-right">
            <span className="sandbox">TEST MODE</span>
            <span className="avatar small-avatar">
              {me.name.slice(0, 2).toUpperCase()}
            </span>
          </div>
        </header>
        <main className="content">
          <div className="page-heading">
            <div>
              <span className="eyebrow">YOUR FINANCIAL WORKSPACE</span>
              <h1>
                {path === "overview" ? "Business overview" : current.label}
              </h1>
              <p>
                {path === "overview"
                  ? "A clear picture of your payments and financial activity."
                  : path === "ledger"
                    ? "Balanced, immutable postings for every captured payment."
                    : path === "activity"
                      ? "A traceable history of changes in this workspace."
                      : "Manage your " +
                        current.label.toLowerCase() +
                        " in one place."}
              </p>
            </div>
            <div className="heading-actions">
              {path === "overview" && (
                <select
                  aria-label="Reporting period"
                  value={days}
                  onChange={(event) => setDays(Number(event.target.value))}
                >
                  <option value={7}>Last 7 days</option>
                  <option value={30}>Last 30 days</option>
                  <option value={90}>Last 90 days</option>
                  <option value={365}>Last year</option>
                </select>
              )}
              {["overview", "payments"].includes(path) && (
                <a className="button-link" href={"/api/v1" + base + "/export"}>
                  <Download size={15} />
                  Export
                </a>
              )}
              {writable &&
                ["overview", "payments", "customers", "products"].includes(
                  path,
                ) && (
                  <button
                    className="primary"
                    onClick={() =>
                      path === "overview" || path === "payments"
                        ? window.location.assign("/payments/new")
                        : setForm(path)
                    }
                  >
                    <Plus size={16} />
                    {path === "customers"
                      ? "Add customer"
                      : path === "products"
                        ? "Add product"
                        : "Create payment"}
                  </button>
                )}
            </div>
          </div>
          {path === "payment-pages" ? (
            <PageLibrary base={base} />
          ) : path === "overview" ? (
            <Dashboard
              base={base}
              days={days}
              select={(row) => {
                resolve.reset();
                setSelected(row);
              }}
            />
          ) : (
            <Records
              key={base + path}
              base={base}
              kind={path}
              select={(row) => {
                resolve.reset();
                setSelected(row);
              }}
            />
          )}
        </main>
      </div>
      <Modal
        open={!!form}
        close={() => setForm(null)}
        title={
          form === "customers"
            ? "Add customer"
            : form === "products"
              ? "Add product or service"
              : "Create sandbox payment"
        }
      >
        {form && (
          <RecordForm
            kind={form}
            base={base}
            close={() => setForm(null)}
            refresh={refresh}
          />
        )}
      </Modal>
      <Modal
        open={!!selected}
        close={() => setSelected(null)}
        title="Payment details"
      >
        {selected && (
          <>
            <div className="detail-amount">
              {money(selected.amount ?? 0)}
              <Status state={selected.state} />
            </div>
            <dl>
              <dt>Description</dt>
              <dd>{selected.description}</dd>
              <dt>Payment ID</dt>
              <dd className="mono">{selected.id}</dd>
              <dt>Evidence</dt>
              <dd>Sandbox simulation</dd>
              <dt>Method</dt>
              <dd>{selected.method}</dd>
              <dt>Recorded</dt>
              <dd>{new Date(selected.created_at).toLocaleString()}</dd>
            </dl>
            <ErrorMessage error={resolve.error} />
            {selected.state === "pending" && writable && (
              <>
                <p className="notice">
                  Choose a sandbox outcome. Capture posts a balanced journal
                  entry atomically.
                </p>
                <footer>
                  <button
                    disabled={resolve.isPending}
                    onClick={() => resolve.mutate("failed")}
                  >
                    Simulate failure
                  </button>
                  <button
                    className="primary"
                    disabled={resolve.isPending}
                    onClick={() => resolve.mutate("captured")}
                  >
                    {resolve.isPending ? "Processing…" : "Simulate capture"}
                  </button>
                </footer>
              </>
            )}
          </>
        )}
      </Modal>
      <Modal
        open={help}
        close={() => setHelp(false)}
        title="Using your sandbox workspace"
      >
        <p>
          Create customers, add catalog items, and create sandbox payments. Open
          a pending payment to simulate capture or failure.
        </p>
        <p>
          Captured payments create immutable journal entries. Collections are
          recorded as unallocated customer receipts until an accounting purpose
          is assigned.
        </p>
        <p>
          Data is stored by your connected API. Live provider processing and
          advanced financial workflows remain on the implementation roadmap.
        </p>
        <a href="/docs" target="_blank" rel="noreferrer">
          Open local API documentation
        </a>
      </Modal>
    </div>
  );
}
function AuthenticatedApp() {
  const route = useLocation().pathname;
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const result = await api<Me>("/auth/me");
      setCsrf(result.csrf);
      return result;
    },
  });
  if (me.isPending) return <main className="loading">Opening FinLedger…</main>;
  if (!me.data)
    return (
      <Auth
        onDone={() => {
          void me.refetch();
        }}
      />
    );
  if (route.startsWith("/payments/edit/"))
    return <EditBuilder me={me.data} pageId={route.slice(15)} />;
  if (route === "/payments/new") return <Builder me={me.data} />;
  return <Workspace me={me.data} />;
}
function App() {
  const path = useLocation().pathname;
  if (path.startsWith("/pay/")) return <PublicCheckout token={path.slice(5)} />;
  return <AuthenticatedApp />;
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
