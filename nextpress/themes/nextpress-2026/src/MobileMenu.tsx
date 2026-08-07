"use client";

import Link from "next/link";
import { useState } from "react";
import s from "./MobileMenu.module.css";
import type { NextpressMenuItem } from "nextpress/exports";

function itemClass(item: NextpressMenuItem): string {
  return item.children.length > 0 ? `${s.link} ${s.parent}` : s.link;
}

function MenuItem({ item }: { item: NextpressMenuItem }) {
  const [expanded, setExpanded] = useState(false);
  const hasChildren = item.children.length > 0;

  return (
    <li className={expanded ? `${s.item} ${s.expanded}` : s.item}>
      {item.link === null ? (
        <span className={itemClass(item)}>{item.label}</span>
      ) : (
        <Link
          href={item.link}
          className={itemClass(item)}
          {...(item.newTab && { target: "_blank", rel: "noopener noreferrer" })}
        >
          {item.label}
        </Link>
      )}
      {hasChildren && (
        <button
          type="button"
          className={s.expand}
          aria-expanded={expanded}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${item.label}`}
          onClick={() => setExpanded(!expanded)}
        />
      )}
      {hasChildren && <MenuList items={item.children} nested />}
    </li>
  );
}

function MenuList({
  items,
  nested = false,
}: {
  items: NextpressMenuItem[];
  nested?: boolean;
}) {
  return (
    <ul className={nested ? s.submenu : s.list}>
      {items.map((item, index) => (
        <MenuItem key={index} item={item} />
      ))}
    </ul>
  );
}

// The primary menu: a row on wide screens, a toggled panel on narrow ones.
export default function MobileMenu({ items = [] }: { items?: NextpressMenuItem[] }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;

  return (
    <nav className={s.nav} aria-label="Primary">
      <button
        type="button"
        className={s.toggle}
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen(!open)}
      >
        <span className={s.bar} />
        <span className={s.bar} />
        <span className={s.bar} />
      </button>
      <div className={`${s.panel} ${open ? s.open : ""}`}>
        <MenuList items={items} />
      </div>
    </nav>
  );
}
