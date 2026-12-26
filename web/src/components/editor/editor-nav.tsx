import Link from "next/link";

// For editors only. It sits on the /admin pages, which nothing public links to,
// so that an editor does not have to type each address.
const screens = [
  { href: "/admin/tests", name: "Tests" },
  { href: "/admin/notices", name: "Notices" },
  { href: "/admin/reports", name: "Reports" },
  { href: "/admin/stats", name: "Question results" },
  { href: "/account#security-settings", name: "Account security" },
] as const;

export function EditorNav({
  current,
}: {
  current: (typeof screens)[number]["href"];
}) {
  return (
    <nav aria-label="Editor screens" className="mb-8">
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {screens.map(({ href, name }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={href === current ? "page" : undefined}
              className="underline underline-offset-4 aria-[current=page]:font-semibold aria-[current=page]:no-underline"
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
