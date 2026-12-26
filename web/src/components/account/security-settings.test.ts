import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SecuritySettings } from "./security-settings";

describe("account security settings", () => {
  it("explains that account MFA is unavailable while accounts are closed", () => {
    const html = renderToStaticMarkup(
      createElement(SecuritySettings, { enabled: false }),
    );
    expect(html).toContain("Account security");
    expect(html).toContain("Accounts are not open yet.");
  });

  it("offers a sign-in path before showing personal factors", () => {
    const html = renderToStaticMarkup(
      createElement(SecuritySettings, { enabled: true }),
    );
    expect(html).toContain("Sign in");
    expect(html).toContain("/sign-in?next=%2Faccount");
  });
});
