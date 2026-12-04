import { useEffect, useState, type CSSProperties } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Trash2,
  Copy,
  ExternalLink,
  FileText,
  CheckCircle2,
  ArrowLeft,
  GripVertical,
  Type,
  ListChecks,
  ShieldCheck,
  Download,
  Eye,
} from "lucide-react";
import { api, money, toPaise, type Me } from "./api";
import "./collections.css";

type Item = {
  name: string;
  quantity: number;
  unit_price: number;
  priceText?: string;
  optional?: boolean;
  payer_adjustable_quantity?: boolean;
  max_quantity?: number;
};
type Question = {
  id: string;
  label: string;
  kind: string;
  required: boolean;
  options: string[];
  default_value?: string;
  editable?: boolean;
  identifier?: boolean;
  help_text?: string;
  placeholder?: string;
};
type Definition = {
  title: string;
  description: string;
  business_name: string;
  support_email: string;
  items: Item[];
  questions: Question[];
  note: string;
  discount: number;
  tax_basis_points: number;
  audience?: "public" | "customer";
  collect_phone?: boolean;
  tracking_field?: "email" | "phone";
  require_email?: boolean;
  recipient_name?: string;
  recipient_email?: string | null;
  accent_color?: string;
  cta_label?: string;
  success_heading?: string;
  success_message?: string;
  show_powered_by?: boolean;
};
type PublicPage = Definition & {
  page_version: string;
  total: number;
  subtotal: number;
  tax: number;
  mode: string;
};
type PageRow = {
  id: string;
  title: string;
  token: string;
  total: number;
  responses: number;
  paid: number;
  collected: number;
  audience: string;
};
function ErrorNotice({ error }: { error: unknown }) {
  return error ? (
    <p className="error" role="alert">
      {error instanceof Error ? error.message : "Unable to complete request"}
    </p>
  ) : null;
}
function computeBill(data: Definition, itemQuantities?: Record<string, number>) {
  const effectiveItems = data.items.map((entry, index) => {
    const qty = itemQuantities ? (itemQuantities[String(index)] ?? (entry.optional ? 0 : entry.quantity)) : entry.quantity;
    return { ...entry, quantity: qty };
  }).filter((entry) => entry.quantity > 0);
  const subtotal = effectiveItems.reduce(
    (sum, item) => sum + item.quantity * item.unit_price,
    0,
  );
  const tax = Math.round(
    ((subtotal - data.discount) * data.tax_basis_points) / 10000,
  );
  return {
    effectiveItems,
    subtotal,
    tax,
    total: subtotal - data.discount + tax,
  };
}
function Bill({
  data,
  itemQuantities,
}: {
  data: Definition;
  itemQuantities?: Record<string, number>;
}) {
  const { effectiveItems, subtotal, tax, total } = computeBill(data, itemQuantities);
  return (
    <div className="bill">
      <div className="bill-head">
        <span>Description</span>
        <span>Amount</span>
      </div>
      {effectiveItems.map((item, index) => (
        <div className="bill-line" key={index}>
          <span>
            {item.name || "Item description"}
            <small>
              {item.quantity} × {money(item.unit_price)}
            </small>
          </span>
          <strong>{money(item.quantity * item.unit_price)}</strong>
        </div>
      ))}
      <div className="bill-subtotal">
        <span>Subtotal</span>
        <span>{money(subtotal)}</span>
      </div>
      {data.discount > 0 && (
        <div className="bill-subtotal">
          <span>Discount</span>
          <span>−{money(data.discount)}</span>
        </div>
      )}
      {data.tax_basis_points > 0 && (
        <div className="bill-subtotal">
          <span>Tax ({data.tax_basis_points / 100}%)</span>
          <span>{money(tax)}</span>
        </div>
      )}
      <div className="bill-total">
        <span>Total due</span>
        <strong>{money(total)}</strong>
      </div>
    </div>
  );
}
function Share({ token }: { token: string }) {
  const [message, setMessage] = useState("");
  const url = window.location.origin + "/pay/" + token;
  return (
    <div className="share-box">
      <label>
        Customer payment link
        <input
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
        />
      </label>
      <div>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setMessage("Link copied");
            } catch {
              setMessage("Select the link above to copy it");
            }
          }}
        >
          <Copy size={16} />
          Copy link
        </button>
        <a className="button-link" href={url} target="_blank" rel="noreferrer">
          <ExternalLink size={16} />
          Open payment page
        </a>
        <a
          className="button-link"
          href={
            "mailto:?subject=Payment%20request&body=" + encodeURIComponent(url)
          }
        >
          Share by email
        </a>
      </div>
      <small role="status">{message}</small>
      {["localhost", "127.0.0.1"].includes(location.hostname) && (
        <p className="muted">
          This link is available on this computer. A hosted domain is required
          to share it with customers on other devices.
        </p>
      )}
    </div>
  );
}
export function EditBuilder({ me, pageId }: { me: Me; pageId: string }) {
  const location = useLocation();
  const org =
    new URLSearchParams(location.search).get("workspace") ??
    me.organizations[0]?.id;
  const query = useQuery({
    queryKey: ["edit-page", org, pageId],
    queryFn: () =>
      api<Definition>("/organizations/" + org + "/payment-pages/" + pageId),
  });
  if (query.isPending) return <main className="loading">Loading form…</main>;
  if (!query.data)
    return (
      <main className="loading">
        <ErrorNotice error={query.error} />
      </main>
    );
  return (
    <Builder
      key={pageId}
      me={me}
      initial={query.data}
      initialOrg={org}
      pageId={pageId}
    />
  );
}
const ACCENT_PRESETS = [
  "#176b57",
  "#1d4ed8",
  "#7c3aed",
  "#b45309",
  "#be123c",
  "#0f172a",
];

function createTemplate(kind: string, businessName: string, supportEmail: string): Definition {
  const base: Definition = {
    audience: "public",
    collect_phone: true,
    tracking_field: "phone",
    require_email: true,
    recipient_name: "",
    recipient_email: null,
    title: "",
    description: "",
    business_name: businessName,
    support_email: supportEmail,
    items: [{ name: "", quantity: 1, unit_price: 0, optional: false, payer_adjustable_quantity: false, max_quantity: 10 }],
    questions: [],
    note: "",
    discount: 0,
    tax_basis_points: 0,
    accent_color: "#176b57",
    cta_label: "Continue to payment",
    success_heading: "Test payment complete",
    success_message: "Your response and payment record have been saved.",
    show_powered_by: true,
  };
  if (kind === "event") {
    return {
      ...base,
      title: "Product Builders Meetup 2026",
      description: "Reserve your seat and add an optional printed workbook.",
      accent_color: "#1d4ed8",
      cta_label: "Pay & Reserve Seat",
      items: [
        { name: "General Admission Pass", quantity: 1, unit_price: 49900, optional: false, payer_adjustable_quantity: true, max_quantity: 5 },
        { name: "Printed Workbook Add-on", quantity: 1, unit_price: 15000, optional: true, payer_adjustable_quantity: false, max_quantity: 1 },
      ],
      questions: [
        { id: "tracks", label: "Tracks you plan to attend", kind: "checkboxes", required: true, options: ["Payments & Ledger", "Product Design", "Deployment"] },
        { id: "tshirt", label: "T-shirt size", kind: "select", required: false, options: ["S", "M", "L", "XL"] },
      ],
    };
  }
  if (kind === "tuition") {
    return {
      ...base,
      title: "Monthly Cohort Tuition Fee",
      description: "Tracked by your registered mobile number. Email is optional.",
      require_email: false,
      accent_color: "#7c3aed",
      cta_label: "Complete Fee Payment",
      items: [{ name: "Monthly Batch Tuition", quantity: 1, unit_price: 250000, optional: false, payer_adjustable_quantity: false, max_quantity: 1 }],
      questions: [
        { id: "student_id", label: "Student ID", kind: "text", required: true, identifier: true, options: [], placeholder: "e.g. COH-2026-042" },
        { id: "batch", label: "Batch timing", kind: "radio", required: true, options: ["Morning (8 AM)", "Evening (7 PM)"] },
      ],
    };
  }
  if (kind === "consult") {
    return {
      ...base,
      title: "1-on-1 Advisory Session",
      description: "Book a 60-minute review and share your project link beforehand.",
      accent_color: "#0f172a",
      cta_label: "Pay & Confirm Slot",
      items: [
        { name: "60-min Strategy Call", quantity: 1, unit_price: 150000, optional: false, payer_adjustable_quantity: false, max_quantity: 1 },
        { name: "Written Audit Follow-up", quantity: 1, unit_price: 50000, optional: true, payer_adjustable_quantity: false, max_quantity: 1 },
      ],
      questions: [
        { id: "preferred_date", label: "Preferred session date", kind: "date", required: true, options: [] },
        { id: "project_url", label: "Project or portfolio URL", kind: "url", required: false, options: [], placeholder: "https://example.com" },
        { id: "agree", label: "I agree to the 24-hour rescheduling policy", kind: "consent", required: true, options: [] },
      ],
    };
  }
  return base;
}

export function Builder({
  me,
  initial,
  initialOrg,
  pageId,
}: {
  me: Me;
  initial?: Definition;
  initialOrg?: string;
  pageId?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [orgId, setOrgId] = useState(
    initialOrg ?? me.organizations[0]?.id ?? "",
  );
  const [data, setData] = useState<Definition>(
    initial
      ? {
          require_email: true,
          accent_color: "#176b57",
          cta_label: "Continue to payment",
          success_heading: "Test payment complete",
          success_message: "Your response and payment record have been saved.",
          show_powered_by: true,
          ...initial,
        }
      : createTemplate("blank", me.organizations[0]?.name ?? "", me.email),
  );
  const [operationKey] = useState(() => crypto.randomUUID());
  const [published, setPublished] = useState<string | null>(null);
  const [tab, setTab] = useState("bill");
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const mutation = useMutation({
    mutationFn: () =>
      api<{ token: string }>(
        "/organizations/" +
          orgId +
          "/payment-pages" +
          (pageId ? "/" + pageId + "/versions" : ""),
        {
          ...data,
          items: data.items.map(({ name, quantity, unit_price, optional, payer_adjustable_quantity, max_quantity }) => ({
            name,
            quantity,
            unit_price,
            optional: !!optional,
            payer_adjustable_quantity: !!payer_adjustable_quantity,
            max_quantity: max_quantity ?? Math.max(10, quantity),
          })),
        },
        operationKey,
      ),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({
        queryKey: ["/organizations/" + orgId, "payment-pages"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["/organizations/" + orgId, "responses"],
      });
      setPublished(result.token);
    },
    onError: () => window.scrollTo({ top: 0, behavior: "smooth" }),
  });
  function attemptPublish() {
    const errors: string[] = [];
    if (data.title.trim().length < 2)
      errors.push("Enter a payment page title with at least two characters.");
    if (data.business_name.trim().length < 2)
      errors.push("Enter your business name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.support_email))
      errors.push("Enter a valid support email.");
    if (
      data.audience === "customer" &&
      ((data.recipient_name ?? "").trim().length < 2 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.recipient_email ?? ""))
    )
      errors.push("Enter the recipient name and valid email.");
    data.items.forEach((item, index) => {
      if (!item.name.trim())
        errors.push(`Enter a description for item ${index + 1}.`);
      if (!Number.isInteger(item.quantity) || item.quantity < 1)
        errors.push(`Enter a positive whole quantity for item ${index + 1}.`);
      if (!Number.isInteger(item.unit_price) || item.unit_price <= 0)
        errors.push(`Enter a valid price for item ${index + 1}.`);
      if (item.payer_adjustable_quantity && (item.max_quantity ?? 10) < item.quantity)
        errors.push(`Set maximum quantity >= default quantity for item ${index + 1}.`);
    });
    if (data.items.every((entry) => entry.optional))
      errors.push("Include at least one required bill item.");
    if (
      data.discount > 0 &&
      data.discount >=
        data.items.reduce(
          (sum, item) => sum + item.unit_price * item.quantity,
          0,
        )
    )
      errors.push("The discount must be smaller than the bill subtotal.");
    const billInvalid = errors.length > 0;
    data.questions.forEach((question, index) => {
      if (!question.label.trim())
        errors.push(`Enter a label for question ${index + 1}.`);
      if (
        ["select", "radio", "checkboxes"].includes(question.kind) &&
        (!question.options.length ||
          question.options.some((option) => !option.trim()))
      )
        errors.push(`Add nonempty options for question ${index + 1}.`);
      if (
        question.editable === false &&
        question.required &&
        !question.default_value?.trim()
      )
        errors.push(`Set a fixed value for question ${index + 1}.`);
    });
    setValidationErrors(errors);
    if (errors.length) {
      setTab(billInvalid ? "bill" : "questions");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    mutation.mutate();
  }
  function set<K extends keyof Definition>(key: K, value: Definition[K]) {
    setValidationErrors([]);
    if (mutation.error) mutation.reset();
    setData((previous) => ({ ...previous, [key]: value }));
  }
  function item(index: number, patch: Partial<Item>) {
    set(
      "items",
      data.items.map((value, position) =>
        position === index ? { ...value, ...patch } : value,
      ),
    );
  }
  function question(index: number, patch: Partial<Question>) {
    set(
      "questions",
      data.questions.map((value, position) =>
        position === index ? { ...value, ...patch } : value,
      ),
    );
  }
  if (published)
    return (
      <main className="publish-success">
        <CheckCircle2 size={44} />
        <h1>Your payment page is ready</h1>
        <p>Share the link to collect responses and payments in one place.</p>
        <Share token={published} />
        <button className="primary" onClick={() => navigate("/payment-pages")}>
          View payment pages
        </button>
      </main>
    );
  return (
    <div className="builder">
      <header className="builder-header">
        <Link className="button-link" to="/payment-pages">
          <ArrowLeft size={17} />
          Back
        </Link>
        <div>
          <strong>
            {pageId ? "Edit payment page" : "Create payment page"}
          </strong>
          <small>Bill, customer details, and checkout</small>
        </div>
        <span className="draft-label">
          {pageId ? "Published · editing" : "Unpublished"}
        </span>
        <button
          className="primary"
          type="submit"
          form="page-builder"
          disabled={mutation.isPending}
        >
          {mutation.isPending
            ? "Publishing…"
            : pageId
              ? "Update published form"
              : "Publish & get link"}
        </button>
      </header>
      {(validationErrors.length > 0 || mutation.error) && (
        <div className="publish-errors" role="alert">
          <strong>Please complete the form before publishing</strong>
          {validationErrors.length > 0 && (
            <ul>
              {validationErrors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          )}
          {mutation.error && <p>{mutation.error.message}</p>}
        </div>
      )}
      <div className="builder-layout">
        <aside className="builder-nav">
          <span className="eyebrow">PAGE CONTENT</span>
          <button
            className={tab === "bill" ? "selected" : ""}
            onClick={() => setTab("bill")}
          >
            <FileText size={18} />
            Bill & business details
          </button>
          <button
            className={tab === "questions" ? "selected" : ""}
            onClick={() => setTab("questions")}
          >
            <ListChecks size={18} />
            Customer questions
          </button>
          <div className="builder-tip">
            <ShieldCheck size={20} />
            <h3>One link. A complete payment flow.</h3>
            <p>
              Your customer sees the bill, fills in their details, and receives
              a downloadable receipt after payment.
            </p>
          </div>
        </aside>
        <form
          id="page-builder"
          noValidate
          className="builder-editor"
          onSubmit={(event) => {
            event.preventDefault();
            attemptPublish();
          }}
        >
          <div className="editor-title">
            <h1>
              {tab === "bill"
                ? "Build your payment request"
                : "Ask for the details you need"}
            </h1>
            <p>
              {tab === "bill"
                ? "Make it clear what your customer is paying for."
                : "Name and email are included on every payment page."}
            </p>
          </div>
          <section className="editor-section" hidden={tab !== "bill"}>
            {!pageId && (
              <div className="template-strip">
                <span className="eyebrow">STARTER TEMPLATES</span>
                <div className="template-buttons">
                  {[
                    { id: "blank", label: "Blank form" },
                    { id: "event", label: "Event & add-ons" },
                    { id: "tuition", label: "Tuition (phone key)" },
                    { id: "consult", label: "Consultation" },
                  ].map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setValidationErrors([]);
                        setData(createTemplate(tpl.id, data.business_name, data.support_email));
                      }}
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <h2>Who is this form for?</h2>
            <div className="audience-options">
              <label>
                <input
                  type="radio"
                  name="audience"
                  checked={data.audience !== "customer"}
                  disabled={!!pageId}
                  onChange={() =>
                    setData((previous) => ({
                      ...previous,
                      audience: "public",
                      recipient_name: "",
                      recipient_email: null,
                    }))
                  }
                />
                Public form
                <small>
                  One reusable link. Each person enters their own details.
                </small>
              </label>
              <label>
                <input
                  type="radio"
                  name="audience"
                  checked={data.audience === "customer"}
                  disabled={!!pageId}
                  onChange={() => set("audience", "customer")}
                />
                Particular customer
                <small>A request addressed to a named recipient.</small>
              </label>
            </div>
            {data.audience === "customer" && (
              <div className="two-fields">
                <label>
                  Recipient name
                  <input
                    value={data.recipient_name ?? ""}
                    readOnly={!!pageId}
                    onChange={(event) =>
                      set("recipient_name", event.target.value)
                    }
                  />
                </label>
                <label>
                  Recipient email
                  <input
                    type="email"
                    value={data.recipient_email ?? ""}
                    readOnly={!!pageId}
                    onChange={(event) =>
                      set("recipient_email", event.target.value || null)
                    }
                  />
                </label>
              </div>
            )}
            <h2>Customer tracking</h2>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={data.collect_phone ?? false}
                onChange={(event) =>
                  setData((previous) => ({
                    ...previous,
                    collect_phone: event.target.checked,
                    tracking_field: event.target.checked
                      ? previous.tracking_field
                      : "email",
                    require_email: event.target.checked
                      ? previous.require_email
                      : true,
                  }))
                }
              />
              Collect a phone number
            </label>
            <label>
              Primary tracking key
              <select
                value={data.tracking_field ?? "email"}
                onChange={(event) => {
                  const next = event.target.value as "email" | "phone";
                  setData((previous) => ({
                    ...previous,
                    tracking_field: next,
                    require_email: next === "email" ? true : previous.require_email,
                  }));
                }}
              >
                <option value="email">Email address</option>
                <option value="phone" disabled={!data.collect_phone}>
                  Phone number (primary key)
                </option>
              </select>
            </label>
            {data.audience !== "customer" && data.collect_phone && data.tracking_field === "phone" && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={data.require_email !== false}
                  onChange={(event) => set("require_email", event.target.checked)}
                />
                Require email address (uncheck for phone-only checkout)
              </label>
            )}
            <p className="muted">Group repeat payments by this primary key. Every payment keeps its own reference and customer link. Phone numbers are normalized (e.g. +91) and are not OTP verified.</p>
            <h2>Page details</h2>
            <label>
              Workspace
              <select
                value={orgId}
                disabled={!!pageId}
                onChange={(event) => {
                  setOrgId(event.target.value);
                  set(
                    "business_name",
                    me.organizations.find(
                      (org) => org.id === event.target.value,
                    )?.name ?? "",
                  );
                }}
              >
                {me.organizations
                  .filter((org) =>
                    ["owner", "administrator", "finance_manager"].includes(
                      org.role,
                    ),
                  )
                  .map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Payment page title
              <input
                placeholder="e.g. Website design package"
                value={data.title}
                onChange={(event) => set("title", event.target.value)}
                maxLength={120}
              />
            </label>
            <label>
              Description
              <textarea
                placeholder="Explain what is included and what happens next."
                value={data.description}
                onChange={(event) => set("description", event.target.value)}
                maxLength={2000}
              />
            </label>
            <div className="two-fields">
              <label>
                Business name
                <input
                  value={data.business_name}
                  onChange={(event) => set("business_name", event.target.value)}
                />
              </label>
              <label>
                Support email
                <input
                  type="email"
                  value={data.support_email}
                  onChange={(event) => set("support_email", event.target.value)}
                />
              </label>
            </div>
          </section>
          <section className="editor-section" hidden={tab !== "bill"}>
            <div className="section-title">
              <h2>Itemized bill</h2>
              <span>INR</span>
            </div>
            {data.items.map((value, index) => (
              <div className="item-card" key={index}>
                <div className="item-editor">
                  <label>
                    Item {index + 1}
                    <input
                      aria-label={"Item description " + (index + 1)}
                      placeholder="Product or service"
                      value={value.name}
                      onChange={(event) =>
                        item(index, { name: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Qty
                    <input
                      aria-label={"Quantity " + (index + 1)}
                      type="number"
                      min={1}
                      max={10000}
                      value={value.quantity}
                      onChange={(event) =>
                        item(index, { quantity: Number(event.target.value) })
                      }
                    />
                  </label>
                  <label>
                    Unit price
                    <input
                      aria-label={"Unit price " + (index + 1)}
                      inputMode="decimal"
                      placeholder="0.00"
                      value={
                        value.priceText ??
                        (value.unit_price ? String(value.unit_price / 100) : "")
                      }
                      onChange={(event) => {
                        try {
                          item(index, {
                            unit_price: toPaise(event.target.value),
                            priceText: event.target.value,
                          });
                        } catch {
                          item(index, {
                            unit_price: 0,
                            priceText: event.target.value,
                          });
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={"Remove item " + (index + 1)}
                    disabled={data.items.length === 1}
                    onClick={() =>
                      set(
                        "items",
                        data.items.filter((_, position) => position !== index),
                      )
                    }
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
                <div className="item-options">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={!!value.optional}
                      onChange={(event) =>
                        item(index, { optional: event.target.checked })
                      }
                    />
                    Optional add-on for payer
                  </label>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={!!value.payer_adjustable_quantity}
                      onChange={(event) =>
                        item(index, {
                          payer_adjustable_quantity: event.target.checked,
                          max_quantity: Math.max(value.max_quantity ?? 10, value.quantity),
                        })
                      }
                    />
                    Let payer choose quantity
                  </label>
                  {value.payer_adjustable_quantity && (
                    <label className="max-qty-input">
                      Max qty
                      <input
                        type="number"
                        min={value.quantity}
                        max={1000}
                        value={value.max_quantity ?? 10}
                        onChange={(event) =>
                          item(index, { max_quantity: Number(event.target.value) })
                        }
                      />
                    </label>
                  )}
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                set("items", [
                  ...data.items,
                  { name: "", quantity: 1, unit_price: 0 },
                ])
              }
            >
              <Plus size={16} />
              Add line item
            </button>
            <div className="two-fields">
              <label>
                Tax rate (%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  defaultValue={data.tax_basis_points / 100}
                  onChange={(event) =>
                    set(
                      "tax_basis_points",
                      Math.round(Number(event.target.value) * 100),
                    )
                  }
                />
              </label>
              <label>
                Discount (INR)
                <input
                  inputMode="decimal"
                  defaultValue={data.discount / 100}
                  onChange={(event) => {
                    try {
                      set(
                        "discount",
                        event.target.value === "0"
                          ? 0
                          : toPaise(event.target.value),
                      );
                    } catch {
                      set("discount", 0);
                    }
                  }}
                />
              </label>
            </div>
            <label>
              Payment notes
              <textarea
                value={data.note}
                onChange={(event) => set("note", event.target.value)}
                placeholder="Delivery details, cancellation terms, or a thank-you note."
                maxLength={1000}
              />
            </label>
          </section>
          <section className="editor-section" hidden={tab !== "bill"}>
            <h2>Appearance & checkout</h2>
            <div className="accent-picker">
              <span>Brand accent color</span>
              <div className="accent-swatches">
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={"swatch " + ((data.accent_color ?? "#176b57").toLowerCase() === hex ? "active" : "")}
                    style={{ background: hex }}
                    aria-label={"Accent color " + hex}
                    onClick={() => set("accent_color", hex)}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom accent color"
                  value={data.accent_color ?? "#176b57"}
                  onChange={(event) => set("accent_color", event.target.value)}
                />
              </div>
            </div>
            <div className="two-fields">
              <label>
                Checkout button text
                <input
                  value={data.cta_label ?? "Continue to payment"}
                  maxLength={60}
                  onChange={(event) => set("cta_label", event.target.value)}
                />
              </label>
              <label>
                Confirmation heading
                <input
                  value={data.success_heading ?? "Test payment complete"}
                  maxLength={120}
                  onChange={(event) => set("success_heading", event.target.value)}
                />
              </label>
            </div>
            <label>
              Confirmation message
              <input
                value={data.success_message ?? "Your response and payment record have been saved."}
                maxLength={500}
                onChange={(event) => set("success_message", event.target.value)}
              />
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={data.show_powered_by !== false}
                onChange={(event) => set("show_powered_by", event.target.checked)}
              />
              Show Powered by finledger badge
            </label>
          </section>
          <section hidden={tab !== "questions"} className="question-editor">
            <div className="included-fields">
              <CheckCircle2 size={18} />
              Name{data.require_email !== false ? " and email are" : " is"} included{data.collect_phone ? `, plus a required phone number${data.tracking_field === "phone" ? " (primary key)" : ""}` : ""}
            </div>
            {data.questions.map((value, index) => (
              <div className="editor-section" key={value.id}>
                <div className="section-title">
                  <h2>{value.kind === "section" ? "Content section" : "Question"} {index + 1}</h2>
                  <div>
                    <button
                      type="button"
                      aria-label={"Move question " + (index + 1) + " up"}
                      disabled={index === 0}
                      onClick={() => {
                        const reordered = [...data.questions];
                        [reordered[index - 1], reordered[index]] = [
                          reordered[index],
                          reordered[index - 1],
                        ];
                        set("questions", reordered);
                      }}
                    >
                      Move up
                    </button>
                    <button
                      type="button"
                      aria-label={"Move question " + (index + 1) + " down"}
                      disabled={index === data.questions.length - 1}
                      onClick={() => {
                        const reordered = [...data.questions];
                        [reordered[index], reordered[index + 1]] = [
                          reordered[index + 1],
                          reordered[index],
                        ];
                        set("questions", reordered);
                      }}
                    >
                      Move down
                    </button>
                    <button
                      type="button"
                      aria-label={"Duplicate question " + (index + 1)}
                      onClick={() => {
                        const copy = {
                          ...value,
                          id: crypto.randomUUID(),
                          options: [...value.options],
                          label: value.label ? value.label + " (copy)" : "",
                        };
                        const next = [...data.questions];
                        next.splice(index + 1, 0, copy);
                        set("questions", next);
                      }}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={"Remove question " + (index + 1)}
                      onClick={() =>
                        set(
                          "questions",
                          data.questions.filter(
                            (_, position) => position !== index,
                          ),
                        )
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <label>
                  {value.kind === "section" ? "Section heading" : "Question label"}
                  <input
                    value={value.label}
                    onChange={(event) =>
                      question(index, { label: event.target.value })
                    }
                  />
                </label>
                <label>
                  Answer type
                  <select
                    value={value.kind}
                    onChange={(event) =>
                      question(index, {
                        kind: event.target.value,
                        required: event.target.value !== "section",
                        identifier: false,
                        default_value: "",
                        editable: true,
                      })
                    }
                  >
                    <option value="text">Short answer</option>
                    <option value="textarea">Paragraph</option>
                    <option value="email">Email address</option>
                    <option value="number">Number</option>
                    <option value="select">Dropdown</option>
                    <option value="radio">Multiple choice</option>
                    <option value="checkboxes">Checkboxes (multi-select)</option>
                    <option value="consent">Consent checkbox</option>
                    <option value="phone">Phone number</option>
                    <option value="date">Date</option>
                    <option value="url">Website / URL</option>
                    <option value="section">Heading & instructions</option>
                  </select>
                </label>
                {["select", "radio", "checkboxes"].includes(value.kind) && (
                  <label>
                    Options, one per line
                    <textarea
                      value={value.options.join("\n")}
                      onChange={(event) =>
                        question(index, {
                          options: event.target.value.split("\n"),
                        })
                      }
                    />
                  </label>
                )}
                <label>{value.kind === "section" ? "Section content" : "Help text"}<textarea value={value.help_text ?? ""} maxLength={2000} onChange={event => question(index, {help_text:event.target.value})} /></label>
                {value.kind !== "section" && <>
                <label>Placeholder<input value={value.placeholder ?? ""} maxLength={160} onChange={event => question(index, {placeholder:event.target.value})} /></label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={value.required}
                    disabled={value.identifier === true}
                    onChange={(event) =>
                      question(index, { required: event.target.checked })
                    }
                  />
                  Required answer
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={value.identifier ?? false}
                    onChange={(event) =>
                      question(index, {
                        identifier: event.target.checked,
                        required: event.target.checked || value.required,
                      })
                    }
                  />
                  Use this answer to identify the response
                </label>
                <p className="muted">
                  For example, student ID, membership number, or booking
                  reference.
                </p>
                {value.kind !== "consent" && (
                  <>
                    <label>
                      Default or fixed value
                      <input
                        value={value.default_value ?? ""}
                        onChange={(event) =>
                          question(index, { default_value: event.target.value })
                        }
                      />
                    </label>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={value.editable !== false}
                        onChange={(event) =>
                          question(index, { editable: event.target.checked })
                        }
                      />
                      Payer can edit this field
                    </label>
                  </>
                )}
                </>}
              </div>
            ))}
            <div className="field-palette">
              <span className="eyebrow">ADD FIELD OR BLOCK</span>
              <div className="field-actions">
                {[
                  { kind: "text", label: "Short answer" },
                  { kind: "phone", label: "Phone" },
                  { kind: "select", label: "Dropdown" },
                  { kind: "radio", label: "Multiple choice" },
                  { kind: "checkboxes", label: "Checkboxes" },
                  { kind: "date", label: "Date" },
                  { kind: "url", label: "Website / URL" },
                  { kind: "number", label: "Number" },
                  { kind: "consent", label: "Consent" },
                  { kind: "section", label: "Heading & info" },
                ].map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() =>
                      set("questions", [
                        ...data.questions,
                        {
                          id: crypto.randomUUID(),
                          label: "",
                          kind: item.kind,
                          required: item.kind !== "section",
                          options: ["select", "radio", "checkboxes"].includes(item.kind) ? ["Option 1", "Option 2"] : [],
                          help_text: "",
                        },
                      ])
                    }
                  >
                    <Plus size={15} />
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="add-question"
              onClick={() =>
                set("questions", [
                  ...data.questions,
                  {
                    id: crypto.randomUUID(),
                    label: "",
                    kind: "text",
                    required: true,
                    options: [],
                  },
                ])
              }
            >
              <Plus size={18} />
              Add question
            </button>
          </section>
        </form>
        <aside className="builder-preview">
          <div className="preview-label">
            <Eye size={16} />
            Customer preview
          </div>
          <div
            className="preview-paper"
            style={{ "--brand-accent": data.accent_color || "#176b57" } as CSSProperties}
          >
            <div className="merchant-monogram">
              {data.business_name.slice(0, 1)}
            </div>
            <span className="muted">{data.business_name}</span>
            <h2>{data.title || "Your payment page"}</h2>
            <p>{data.description || "Your description will appear here."}</p>
            <Bill data={data} />
            <h3>Your details</h3>
            <div className="preview-input">Full name *</div>
            {data.require_email !== false ? (
              <div className="preview-input">Email address *</div>
            ) : (
              <div className="preview-input">Email address (optional)</div>
            )}
            {data.collect_phone && <div className="preview-input">Phone number * {data.tracking_field === "phone" ? "· Primary tracking field" : ""}</div>}
            {data.questions.map((value) => (
              <div className={value.kind === "section" ? "form-content" : "preview-input"} key={value.id}>
                {value.kind === "section" ? <h3>{value.label || "Section heading"}</h3> : value.label || "Untitled question"}
                {value.required ? " *" : ""}
                {value.help_text && <p>{value.help_text}</p>}
                {value.kind !== "section" && <small>{value.default_value || value.placeholder || value.options.join(" · ")}</small>}
              </div>
            ))}
            <div className="preview-pay">{data.cta_label || "Continue to payment"}</div>
            <p className="preview-note">PDF receipt after payment</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
function PhoneHistory({
  base,
  selectedPhone,
}: {
  base: string;
  selectedPhone?: string;
}) {
  const [input, setInput] = useState(selectedPhone ?? "");
  const [submitted, setSubmitted] = useState(selectedPhone ?? "");
  useEffect(() => {
    if (selectedPhone) {
      setInput(selectedPhone);
      setSubmitted(selectedPhone);
    }
  }, [selectedPhone]);
  const lookup = useQuery({
    queryKey: [base, "phone-history", submitted],
    enabled: submitted.length > 0,
    queryFn: () =>
      api<{
        phone: string;
        responses: number;
        paid: number;
        collected: number;
        items: {
          id: string;
          reference: string;
          name: string;
          email: string;
          title: string;
          state: string;
          amount: number;
          created_at: string;
        }[];
      }>(base + "/collection-phone-history?phone=" + encodeURIComponent(submitted)),
  });
  return (
    <section className="panel phone-history">
      <div className="phone-history-head">
        <div>
          <h3>Phone payment lookup</h3>
          <p className="muted">
            Use a payer mobile number as a primary key to inspect all linked submissions and payments.
          </p>
        </div>
        <form
          className="phone-lookup-form"
          onSubmit={(event) => {
            event.preventDefault();
            setSubmitted(input.trim());
          }}
        >
          <input
            aria-label="Lookup phone number"
            placeholder="9876543210 or +919876543210"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          <button type="submit" disabled={!input.trim()}>
            Look up
          </button>
        </form>
      </div>
      <ErrorNotice error={lookup.error} />
      {lookup.data && (
        <div className="phone-history-result">
          <div className="phone-history-stats">
            <span>
              <strong>{lookup.data.phone}</strong>
            </span>
            <span>{lookup.data.responses} responses</span>
            <span>{lookup.data.paid} paid</span>
            <span>{money(lookup.data.collected)} collected</span>
          </div>
          {lookup.data.items.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Page</th>
                    <th>Customer</th>
                    <th>Payment ref</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th className="numeric">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {lookup.data.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.title}</td>
                      <td>
                        {item.name}
                        {item.email && <small>{item.email}</small>}
                      </td>
                      <td className="mono">{item.reference.slice(0, 8)}</td>
                      <td>
                        <span className={"status " + item.state}>
                          {item.state === "captured" ? "Paid" : item.state}
                        </span>
                      </td>
                      <td>{new Date(item.created_at).toLocaleDateString()}</td>
                      <td className="numeric">{money(item.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">No submissions recorded for this phone number yet.</p>
          )}
        </div>
      )}
    </section>
  );
}
export function PageLibrary({ base }: { base: string }) {
  const pages = useQuery({
    queryKey: [base, "payment-pages"],
    staleTime: 0,
    queryFn: () => api<{ items: PageRow[] }>(base + "/payment-pages"),
    refetchInterval: 10000,
  });
  const [selectedToken, setSelectedToken] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"responses" | "phone">("responses");
  const [lookupPhone, setLookupPhone] = useState("");
  const selected = pages.data?.items.find(
    (page) => page.token === selectedToken,
  );
  const responses = useQuery({
    queryKey: [base, "responses", selected?.id],
    staleTime: 0,
    queryFn: () =>
      api<{
        items: {
          id: string;
          payment_id?: string;
          name: string;
          email: string;
          phone: string;
          tracking_key: string;
          state: string;
          amount: number;
          answers: Record<string, string>;
          identifiers: Record<string, string>;
        }[];
      }>(base + "/payment-pages/" + selected?.id + "/responses"),
    enabled: !!selected && viewMode === "responses",
    refetchInterval: 10000,
  });
  const phoneSummary = useQuery({
    queryKey: [base, "phone-summary", selected?.id],
    staleTime: 0,
    queryFn: () =>
      api<{
        items: {
          tracking_key: string;
          phone: string;
          latest_name: string;
          latest_email: string;
          responses: number;
          paid: number;
          pending: number;
          failed: number;
          collected: number;
          latest_state: string;
          latest_payment_id: string;
          latest_at: string;
        }[];
      }>(base + "/payment-pages/" + selected?.id + "/phone-summary"),
    enabled: !!selected && viewMode === "phone",
    refetchInterval: 10000,
  });
  return (
    <div className="page-library">
      <div className="library-intro">
        <div>
          <span className="eyebrow">COLLECT WITH A LINK</span>
          <h2>Your bill. Your form. One payment page.</h2>
          <p>
            Create a branded request, collect the details you need, and track
            every response.
          </p>
        </div>
        <Link className="primary button-link" to="/payments/new">
          <Plus size={17} />
          Create payment page
        </Link>
      </div>
      <PhoneHistory base={base} selectedPhone={lookupPhone} />
      <ErrorNotice error={pages.error} />
      {pages.isPending && <p role="status">Loading payment pages…</p>}
      <div className="page-cards">
        {pages.data?.items.map((page) => (
          <button
            className={
              "page-card " + (selected?.id === page.id ? "chosen" : "")
            }
            key={page.id}
            onClick={() => setSelectedToken(page.token)}
          >
            <span className="page-card-icon">
              <FileText size={24} />
            </span>
            <span className="published-label">
              {page.audience === "customer"
                ? "Customer request"
                : "Public form"}
            </span>
            <h3>{page.title}</h3>
            <span>{money(page.total)} per payment</span>
            <div className="page-stats">
              <div>
                <strong>{page.responses}</strong>
                <small>Responses</small>
              </div>
              <div>
                <strong>{page.paid}</strong>
                <small>Paid</small>
              </div>
              <div>
                <strong>{money(page.collected)}</strong>
                <small>Collected</small>
              </div>
            </div>
          </button>
        ))}
      </div>
      {pages.data?.items.length === 0 && (
        <div className="empty">
          <FileText size={32} />
          <h3>Create your first payment page</h3>
          <p>
            Start with a bill, then add customer questions and publish a link.
          </p>
        </div>
      )}
      {selected && (
        <section className="panel response-panel">
          <h2>{selected.title}</h2>
          <Link
            className="button-link"
            to={
              "/payments/edit/" +
              selected.id +
              "?workspace=" +
              base.split("/").at(-1)
            }
          >
            Edit form · keep link
          </Link>
          <Share token={selected.token} />
          <div className="response-panel-head">
            <h3>Responses & payments</h3>
            <div className="view-toggle" role="tablist">
              <button
                type="button"
                className={viewMode === "responses" ? "active" : ""}
                onClick={() => setViewMode("responses")}
              >
                All responses
              </button>
              <button
                type="button"
                className={viewMode === "phone" ? "active" : ""}
                onClick={() => setViewMode("phone")}
              >
                Tracked by phone
              </button>
            </div>
          </div>
          {viewMode === "phone" ? (
            <>
              <ErrorNotice error={phoneSummary.error} />
              {phoneSummary.isPending ? (
                <p>Grouping payments by phone number…</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Primary key (Phone / Contact)</th>
                        <th>Customer</th>
                        <th>Payments</th>
                        <th>Latest status</th>
                        <th className="numeric">Collected</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {phoneSummary.data?.items.map((row) => (
                        <tr key={row.tracking_key}>
                          <td>
                            <strong>{row.phone || row.tracking_key}</strong>
                          </td>
                          <td>
                            {row.latest_name}
                            {row.latest_email && <small>{row.latest_email}</small>}
                          </td>
                          <td>
                            {row.paid}/{row.responses} paid
                            {row.pending > 0 && <small>{row.pending} pending</small>}
                          </td>
                          <td>
                            <span className={"status " + row.latest_state}>
                              {row.latest_state === "captured" ? "Paid" : row.latest_state}
                            </span>
                          </td>
                          <td className="numeric">{money(row.collected)}</td>
                          <td>
                            {row.phone && (
                              <button
                                type="button"
                                onClick={() => {
                                  setLookupPhone(row.phone);
                                  window.scrollTo({ top: 0, behavior: "smooth" });
                                }}
                              >
                                View history
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {phoneSummary.data?.items.length === 0 && (
                    <p className="empty">
                      No submissions recorded for this page yet.
                    </p>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <ErrorNotice error={responses.error} />
              {responses.isPending ? (
                <p>Loading responses…</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Answers</th>
                        <th>Payment</th>
                        <th className="numeric">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {responses.data?.items.map((row) => (
                        <tr key={row.id}>
                          <td>
                            {row.name}
                            {row.email && <small>{row.email}</small>}
                            {row.phone && (
                              <small>
                                <button
                                  type="button"
                                  className="link-inline"
                                  onClick={() => {
                                    setLookupPhone(row.phone);
                                    window.scrollTo({ top: 0, behavior: "smooth" });
                                  }}
                                >
                                  {row.phone}
                                </button>
                              </small>
                            )}
                            <small>Tracking: {row.tracking_key}</small>
                            {Object.entries(row.identifiers ?? {}).map(
                              ([label, value]) => (
                                <small key={label}>
                                  <strong>{label}</strong> {value}
                                </small>
                              ),
                            )}
                          </td>
                          <td>
                            <small>Response {row.id.slice(0, 8)}</small>
                            {Object.entries(row.answers).map(([label, value]) => (
                              <div key={label}>
                                <strong>{label}</strong> {value}
                              </div>
                            ))}
                          </td>
                          <td>
                            <span className={"status " + row.state}>
                              {row.state === "captured" ? "Paid" : row.state}
                            </span>
                          </td>
                          <td className="numeric">{money(row.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {responses.data?.items.length === 0 && (
                    <p className="empty">
                      Responses will appear when customers submit this page.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
export function PublicCheckout({ token }: { token: string }) {
  const page = useQuery({
    queryKey: ["public-page", token],
    queryFn: () => api<PublicPage>("/public/pages/" + token),
  });
  const [operationKey, setOperationKey] = useState(() => crypto.randomUUID());
  const [itemQuantities, setItemQuantities] = useState<Record<string, number>>({});
  const [session, setSession] = useState<string | null>(() =>
    sessionStorage.getItem("payment-session-" + token),
  );
  const status = useQuery({
    queryKey: ["payer-session", session],
    queryFn: () =>
      api<{
        state: string;
        amount: number;
        reference: string;
        definition: PublicPage;
      }>("/public/sessions/" + session),
    enabled: !!session,
    refetchInterval: session ? 5000 : false,
  });
  const submission = useMutation({
    mutationFn: (body: unknown) =>
      api<{ token: string }>(
        "/public/pages/" + token + "/submit",
        body,
        operationKey,
      ),
    onSuccess: (result) => {
      sessionStorage.setItem("payment-session-" + token, result.token);
      setSession(result.token);
    },
  });
  const pay = useMutation({
    mutationFn: () => api("/public/sessions/" + session + "/test-payment", {}),
    onSuccess: () => {
      void status.refetch();
    },
  });
  if (page.isPending || (session && status.isPending))
    return <main className="loading">Loading payment details…</main>;
  if (!page.data)
    return (
      <main className="public-payment">
        <ErrorNotice error={page.error} />
      </main>
    );
  const data = status.data?.definition ?? page.data;
  const hasCustomizableItems = !session && data.items.some((entry) => entry.optional || entry.payer_adjustable_quantity);
  const resolvedQuantities = hasCustomizableItems
    ? Object.fromEntries(
        data.items.map((entry, index) => [
          String(index),
          itemQuantities[String(index)] ?? (entry.optional ? 0 : entry.quantity),
        ]),
      )
    : undefined;
  const liveBill = computeBill(data, resolvedQuantities);
  const accentStyle = { "--brand-accent": data.accent_color || "#176b57" } as CSSProperties;
  return (
    <main className="public-payment" style={accentStyle}>
      <div className="public-brand">
        <span className="merchant-monogram">
          {data.business_name.slice(0, 1)}
        </span>
        {data.business_name}
      </div>
      <div className="payer-layout">
        <section className="payer-summary">
          <span className="eyebrow">PAYMENT REQUEST</span>
          <h1>{data.title}</h1>
          <p>{data.description}</p>
          {hasCustomizableItems && (
            <div className="payer-item-controls">
              <strong>Customize your selection</strong>
              {data.items.map((entry, index) => {
                if (!entry.optional && !entry.payer_adjustable_quantity) return null;
                const key = String(index);
                const qty = resolvedQuantities?.[key] ?? (entry.optional ? 0 : entry.quantity);
                return (
                  <div className="payer-item-option" key={key}>
                    {entry.optional ? (
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={qty > 0}
                          onChange={(event) =>
                            setItemQuantities((prev) => ({
                              ...prev,
                              [key]: event.target.checked ? entry.quantity : 0,
                            }))
                          }
                        />
                        <span>
                          {entry.name} (+{money(entry.unit_price)})
                        </span>
                      </label>
                    ) : (
                      <span>{entry.name} ({money(entry.unit_price)} each)</span>
                    )}
                    {entry.payer_adjustable_quantity && (!entry.optional || qty > 0) && (
                      <label className="qty-picker">
                        Qty
                        <input
                          type="number"
                          min={entry.optional ? 0 : 1}
                          max={entry.max_quantity ?? 10}
                          value={qty}
                          onChange={(event) => {
                            const max = entry.max_quantity ?? 10;
                            const min = entry.optional ? 0 : 1;
                            const next = Math.max(min, Math.min(max, Number(event.target.value) || min));
                            setItemQuantities((prev) => ({ ...prev, [key]: next }));
                          }}
                        />
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <Bill data={data} itemQuantities={resolvedQuantities} />
          {data.note && <p className="payment-note">{data.note}</p>}
          <a href={"mailto:" + data.support_email}>
            Contact {data.support_email}
          </a>
          {data.show_powered_by !== false && (
            <div className="powered">
              Powered by <strong>finledger.</strong>
            </div>
          )}
        </section>
        <section className="payer-form">
          {status.data?.state === "captured" ? (
            <div className="payment-complete">
              <CheckCircle2 size={48} />
              <h2>{data.success_heading || "Test payment complete"}</h2>
              <p>{data.success_message || "Your response and payment record have been saved."}</p>
              <strong className="paid-amount">
                {money(status.data.amount)}
              </strong>
              <a
                className="primary button-link"
                href={"/api/v1/public/sessions/" + session + "/receipt.pdf"}
              >
                <Download size={18} />
                Download PDF receipt
              </a>
              <small>Reference {status.data.reference}</small>
              {data.audience !== "customer" && (
                <button
                  onClick={() => {
                    sessionStorage.removeItem("payment-session-" + token);
                    setSession(null);
                    setOperationKey(crypto.randomUUID());
                    submission.reset();
                    pay.reset();
                  }}
                >
                  Submit another response
                </button>
              )}
              <p className="muted">
                Test transaction · No funds were transferred.
              </p>
            </div>
          ) : session ? (
            <>
              <span className="checkout-step">PAYMENT</span>
              <h2>Confirm your payment</h2>
              <p>
                Your details have been saved. Complete the test checkout to
                receive your receipt.
              </p>
              <div className="test-checkout">
                <ShieldCheck size={22} />
                <div>
                  <strong>Test checkout</strong>
                  <p>
                    This workspace uses a test provider. No money will be
                    charged.
                  </p>
                </div>
              </div>
              <ErrorNotice error={status.error || pay.error} />
              <button
                className="primary wide"
                disabled={pay.isPending || status.isPending}
                onClick={() => pay.mutate()}
              >
                {pay.isPending
                  ? "Confirming payment…"
                  : "Complete test payment · " + money(status.data?.amount ?? liveBill.total)}
              </button>
            </>
          ) : (
            <>
              <span className="checkout-step">CUSTOMER DETAILS</span>
              <h2>Let’s get you checked out</h2>
              <p>Complete your details to continue to payment.</p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const values = new FormData(event.currentTarget);
                  const answers = Object.fromEntries(
                    data.questions.filter(question => question.kind !== "section").map((question) => [
                      question.id,
                      question.kind === "checkboxes"
                        ? values.getAll(question.id).map(String).join("\n")
                        : String(values.get(question.id) ?? ""),
                    ]),
                  );
                  submission.mutate({
                    page_version: data.page_version,
                    name: values.get("name"),
                    email: String(values.get("email") ?? ""),
                    phone: values.get("phone") ?? "",
                    answers,
                    ...(resolvedQuantities ? { item_quantities: resolvedQuantities } : {}),
                  });
                }}
              >
                <label>
                  Full name
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={120}
                    defaultValue={data.recipient_name ?? ""}
                    readOnly={data.audience === "customer"}
                    autoComplete="name"
                  />
                </label>
                <label>
                  Email address{data.require_email === false ? " (optional)" : ""}
                  <input
                    name="email"
                    type="email"
                    required={data.require_email !== false}
                    defaultValue={data.recipient_email ?? ""}
                    readOnly={data.audience === "customer"}
                    autoComplete="email"
                  />
                </label>
                {data.collect_phone && <label>Phone number{data.tracking_field === "phone" ? " *" : ""}<input aria-label="Phone number" name="phone" type="tel" required maxLength={40} autoComplete="tel" placeholder="9876543210 or +country code"/><small>10-digit Indian mobile, or include the international country code.</small></label>}
                {data.questions.map((question) => question.kind === "section" ? <section className="form-content" key={question.id}><h3>{question.label}</h3><p>{question.help_text}</p></section> : question.kind === "radio" && question.editable !== false ? <fieldset className="choice-field" key={question.id}><legend>{question.label}{question.required ? " *" : ""}</legend>{question.help_text && <p>{question.help_text}</p>}{question.options.map(option => <label className="checkbox-label" key={option}><input name={question.id} type="radio" value={option} defaultChecked={question.default_value === option} required={question.required}/>{option}</label>)}</fieldset> : question.kind === "checkboxes" && question.editable !== false ? <fieldset className="choice-field" key={question.id}><legend>{question.label}{question.required ? " *" : ""}</legend>{question.help_text && <p>{question.help_text}</p>}{question.options.map(option => <label className="checkbox-label" key={option}><input name={question.id} type="checkbox" value={option} defaultChecked={(question.default_value ?? "").split("\n").includes(option)}/>{option}</label>)}</fieldset> : (
                  <label
                    key={question.id}
                    className={
                      question.kind === "consent" ? "checkbox-label" : ""
                    }
                  >
                    {question.help_text && <small className="field-help">{question.help_text}</small>}
                    {question.kind === "consent" ? (
                      <>
                        <input
                          name={question.id}
                          type="checkbox"
                          value="yes"
                          required={question.required}
                        />
                        {question.label}
                      </>
                    ) : (
                      <>
                        {question.label}
                        {question.required ? " *" : ""}
                        {question.editable === false ? (
                          <>
                            <input
                              aria-label={question.label}
                            name={question.id}
                              value={question.default_value ?? ""}
                              readOnly
                            />
                            <small>Set by the business</small>
                          </>
                        ) : question.kind === "textarea" ? (
                          <textarea
                            aria-label={question.label}
                            name={question.id}
                            placeholder={question.placeholder}
                            defaultValue={question.default_value ?? ""}
                            required={question.required}
                            maxLength={2000}
                          />
                        ) : question.kind === "select" ? (
                          <select
                            aria-label={question.label}
                            name={question.id}
                            defaultValue={question.default_value ?? ""}
                            required={question.required}
                          >
                            <option value="">
                              {question.placeholder || "Select an option"}
                            </option>
                            {question.options.map((option) => (
                              <option key={option}>{option}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            aria-label={question.label}
                            name={question.id}
                            placeholder={question.placeholder}
                            defaultValue={question.default_value ?? ""}
                            type={
                              question.kind === "email"
                                ? "email"
                                : question.kind === "phone"
                                  ? "tel"
                                  : question.kind === "date"
                                    ? "date"
                                    : question.kind === "url"
                                      ? "url"
                                      : question.kind === "number"
                                        ? "number"
                                        : "text"
                            }
                            required={question.required}
                            maxLength={2000}
                          />
                        )}
                      </>
                    )}
                  </label>
                ))}
                <ErrorNotice error={submission.error} />
                <button
                  className="primary wide"
                  disabled={submission.isPending}
                >
                  {submission.isPending
                    ? "Saving details…"
                    : `${data.cta_label || "Continue to payment"} · ${money(liveBill.total)}`}
                </button>
                <p className="checkout-foot">
                  Test checkout · PDF receipt available after completion
                </p>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
