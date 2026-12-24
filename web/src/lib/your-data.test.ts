// T-035 (t178): what /account shows before anything is pressed.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { YourData } from "@/components/account/your-data";

const session = vi.hoisted(() => ({ signedIn: false }));
vi.mock("@/lib/supabase/use-signed-in", () => ({
  useSignedIn: () => session.signedIn,
}));

const page = (accounts: boolean, signedIn: boolean) => {
  session.signedIn = signedIn;
  return renderToStaticMarkup(createElement(YourData, { accounts }));
};

const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? [];

describe("the your-data page", () => {
  it("offers nothing to press without accounts or a sign-in", () => {
    expect(buttons(page(false, false))).toEqual([]);
    expect(buttons(page(true, false))).toEqual([]);
    expect(page(true, false)).toContain('href="/sign-in?next=%2Faccount"');
  });

  it("keeps delete and close switched off until the words are typed", () => {
    const html = page(true, true);
    // Found by label: other buttons may be added around them.
    const tag = (label: string) =>
      html.match(new RegExp(`<button[^>]*>(?=${label}</button>)`))?.[0];
    expect(tag("Download my data")).toBeDefined();
    expect(tag("Download my data")).not.toContain(' disabled=""');
    expect(tag("Delete my data")).toContain(' disabled=""');
    expect(tag("Close my account")).toContain(' disabled=""');
  });
});
