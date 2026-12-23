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
    expect(page(true, false)).toContain('href="/sign-in"');
  });

  it("keeps delete switched off until the words are typed", () => {
    const [download, remove] = buttons(page(true, true));
    expect(download).not.toContain(' disabled=""');
    expect(remove).toContain(' disabled=""');
  });
});
