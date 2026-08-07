import type { NextpressMenuItem } from "./buildMenuTree";

function MenuList({ items }: { items: NextpressMenuItem[] }) {
  return (
    <ul className="flex flex-col gap-1 pl-4 first:pl-0">
      {items.map((item, index) => (
        <li key={index}>
          {item.link === null ? (
            <span>{item.label}</span>
          ) : (
            <a
              href={item.link}
              className="hover:underline"
              {...(item.newTab && { target: "_blank", rel: "noopener noreferrer" })}
            >
              {item.label}
            </a>
          )}
          {item.children.length > 0 && <MenuList items={item.children} />}
        </li>
      ))}
    </ul>
  );
}

export default function Menu({ items }: { items: NextpressMenuItem[] }) {
  if (items.length === 0) return null;

  return (
    <nav className="nextpress-menu p-4">
      <MenuList items={items} />
    </nav>
  );
}
