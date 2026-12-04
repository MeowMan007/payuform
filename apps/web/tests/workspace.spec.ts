import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("merchant publishes a bill and payer completes checkout with a PDF receipt", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await page.goto("/");
  await expect(
    page.getByText("SANDBOX WORKSPACE", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "New to FinLedger? Create an account" })
    .click();
  await page.getByLabel("Full name").fill("Collection Tester");
  await page.getByLabel("Business name").fill("Northstar Design Studio");
  await page
    .getByLabel("Email address")
    .fill(`collection-${Date.now()}@example.com`);
  await page
    .getByLabel("Password", { exact: true })
    .fill("Browser-test-password-2026");
  await page
    .getByRole("button", { name: "Create workspace", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Business overview" }),
  ).toBeVisible();
  await expect(
    page.getByText("Sandbox environment", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Create payment", exact: true })
    .click();
  await expect(page).toHaveURL(/payments\/new/);
  await page.setViewportSize({ width: 838, height: 678 });
  await page.getByRole("button", { name: "Publish & get link" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Enter a payment page title",
  );
  await page.screenshot({ path: "test-results/publish-validation.png" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel("Payment page title").fill("Brand identity workshop");
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill(
      "A guided strategy session and a custom visual direction for your next chapter.",
    );
  await page.getByLabel("Item description 1").fill("Brand strategy workshop");
  await page.getByLabel("Quantity 1").fill("2");
  await page.getByLabel("Unit price 1").fill("2500");
  await page.getByRole("button", { name: "Customer questions" }).click();
  await page.getByRole("button", { name: "Add question" }).click();
  await page.getByLabel("Question label").fill("Company name");
  await page.getByLabel("Use this answer to identify the response").check();
  await page.screenshot({
    path: "test-results/payment-builder.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Publish & get link" }).click();
  await expect(
    page.getByRole("heading", { name: "Your payment page is ready" }),
  ).toBeVisible();
  const url = await page.getByLabel("Customer payment link").inputValue();
  expect(url).toMatch(/\/pay\/[A-Za-z0-9_-]{32}/);
  const payer = await browser.newPage();
  await payer.goto(url);
  await expect(
    payer.getByRole("heading", { name: "Brand identity workshop" }),
  ).toBeVisible();
  await payer.getByLabel("Full name").fill("Sam Rivera");
  await payer.getByLabel("Email address").fill("sam@example.com");
  await payer.getByLabel("Phone number").fill("9876543210");
  await payer.getByLabel("Company name").fill("Rivera & Co");
  await payer.screenshot({
    path: "test-results/customer-payment-page.png",
    fullPage: true,
  });
  await payer.getByRole("button", { name: "Continue to payment" }).click();
  await payer.getByRole("button", { name: /Complete test payment/ }).click();
  await expect(
    payer.getByRole("heading", { name: "Test payment complete" }),
  ).toBeVisible();
  const downloadPromise = payer.waitForEvent("download");
  await payer.getByRole("link", { name: "Download PDF receipt" }).click();
  const download = await downloadPromise;
  await mkdir("../../tmp/pdfs", { recursive: true });
  await download.saveAs("../../tmp/pdfs/payment-receipt.pdf");
  await payer.reload();
  await expect(
    payer.getByRole("heading", { name: "Test payment complete" }),
  ).toBeVisible();
  await payer.setViewportSize({ width: 390, height: 844 });
  await payer.screenshot({
    path: "test-results/customer-payment-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "View payment pages" }).click();
  await page.getByRole("button", { name: /Brand identity workshop/ }).click();
  await expect(page.getByText("sam@example.com")).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: "sam@example.com" }),
  ).toContainText("Rivera & Co");
  await expect(
    page.getByRole("cell", { name: "Paid", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Edit form · keep link" }).click();
  await expect(page.getByLabel("Payment page title")).toHaveValue(
    "Brand identity workshop",
  );
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("Updated details for future customers.");
  await page.getByRole("button", { name: "Update published form" }).click();
  await expect(page.getByLabel("Customer payment link")).toHaveValue(url);
  await payer.reload();
  await expect(
    payer.getByText(
      "A guided strategy session and a custom visual direction for your next chapter.",
    ),
  ).toBeVisible();
  const nextPayer = await browser.newPage();
  await nextPayer.goto(url);
  await expect(
    nextPayer.getByText("Updated details for future customers."),
  ).toBeVisible();
  await nextPayer.getByLabel("Full name").fill("Second Customer");
  await nextPayer.getByLabel("Email address").fill("second@example.com");
  await nextPayer.getByLabel("Phone number").fill("9876543211");
  await nextPayer.getByLabel("Company name").fill("Second Company");
  await nextPayer.getByRole("button", { name: "Continue to payment" }).click();
  await nextPayer
    .getByRole("button", { name: /Complete test payment/ })
    .click();
  await expect(
    nextPayer.getByRole("heading", { name: "Test payment complete" }),
  ).toBeVisible();
  await nextPayer
    .getByRole("button", { name: "Submit another response" })
    .click();
  await expect(nextPayer.getByLabel("Full name")).toHaveValue("");
  await nextPayer.close();
  await payer.close();
  await page.getByRole("button", { name: "View payment pages" }).click();
  await page.getByRole("button", { name: /Brand identity workshop/ }).click();
  await expect(page.getByText("second@example.com")).toBeVisible();
  await expect(page.getByText("sam@example.com")).toBeVisible();
  await page.getByRole("button", { name: "Tracked by phone" }).click();
  await expect(page.getByText("+919876543210")).toBeVisible();
  await expect(page.getByText("+919876543211")).toBeVisible();
  await page.getByRole("link", { name: "Create payment page" }).click();
  await page.getByRole("radio", { name: /Particular customer/ }).check();
  await page.getByLabel("Recipient name").fill("Chosen Customer");
  await page.getByLabel("Recipient email").fill("chosen@example.com");
  await page.getByLabel("Payment page title").fill("Customer invoice");
  await page.getByLabel("Item description 1").fill("Consultation");
  await page.getByLabel("Unit price 1").fill("500");
  await page.getByRole("button", { name: "Customer questions" }).click();
  await page.getByRole("button", { name: "Add question" }).click();
  await page.getByLabel("Question label").fill("Booking reference");
  await page.getByLabel("Default or fixed value").fill("BOOK-42");
  await page.getByLabel("Payer can edit this field").uncheck();
  await page.getByRole("button", { name: "Publish & get link" }).click();
  await expect(page.getByLabel("Customer payment link")).toBeVisible();
  const addressed = await browser.newPage();
  await addressed.goto(
    await page.getByLabel("Customer payment link").inputValue(),
  );
  await expect(addressed.getByLabel("Full name")).toHaveValue(
    "Chosen Customer",
  );
  await expect(addressed.getByLabel("Email address")).toHaveAttribute(
    "readonly",
    "",
  );
  await expect(addressed.getByLabel("Booking reference")).toHaveValue(
    "BOOK-42",
  );
  await expect(
    addressed.getByLabel("Booking reference"),
  ).toHaveAttribute("readonly", "");
  await addressed.getByLabel("Phone number").fill("9876543212");
  await addressed.getByRole("button", { name: "Continue to payment" }).click();
  await addressed
    .getByRole("button", { name: /Complete test payment/ })
    .click();
  await expect(
    addressed.getByRole("heading", { name: "Test payment complete" }),
  ).toBeVisible();
  await expect(
    addressed.getByRole("button", { name: "Submit another response" }),
  ).toHaveCount(0);
  await addressed.close();
});
