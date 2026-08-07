import Link from "next/link";
import type { NextpressMenuItem } from "NextPress/menus/buildMenuTree";

function MenuLabel({ item }: { item: NextpressMenuItem }) {
  if (item.link === null) return <span>{item.label}</span>;

  const external = item.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {};
  if (item.link.startsWith("/")) {
    return (
      <Link href={item.link} {...external}>
        {item.label}
      </Link>
    );
  }
  return (
    <a href={item.link} {...external}>
      {item.label}
    </a>
  );
}

function MenuItems({ items, className }: { items: NextpressMenuItem[]; className: string }) {
  return (
    <ul className={className}>
      {items.map((item, index) => (
        <li key={index}>
          <MenuLabel item={item} />
          {item.children.length > 0 && <MenuItems items={item.children} className="np-core-menu__list pl-4" />}
        </li>
      ))}
    </ul>
  );
}

export default function MenuListElement({ initialData }: { initialData?: unknown; [prop: string]: unknown }) {
  const items = initialData as NextpressMenuItem[] | null | undefined;
  if (!items || items.length === 0) return null;

  return <MenuItems items={items} className="np-core-menu__list" />;
}
