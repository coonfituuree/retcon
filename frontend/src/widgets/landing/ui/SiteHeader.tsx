"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { ActionLink, Brand } from "@/shared/ui";
import s from "./landing.module.css";

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <header
      className={s.header}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className={s.wrap}>
        <Link
          href="/"
          className={s.logo}
          aria-label="Retcon — главная"
          onClick={() => setOpen(false)}
        >
          <Brand />
        </Link>
        <div className={s.actions}>
          <Link href="/auth/login">Войти</Link>
          <ActionLink href="/auth/register" compact>
            Регистрация
          </ActionLink>
          <button
            type="button"
            ref={toggle}
            className={s.toggle}
            aria-label={open ? "Закрыть меню" : "Открыть меню"}
            aria-controls="main-nav"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <nav
          id="main-nav"
          className={s.nav}
          data-open={open}
          aria-label="Основное меню"
          onClick={() => setOpen(false)}
        >
          <a href="#features">Возможности</a>
          <a href="#workflow">Как это работает</a>
          <a href="#questions">Вопросы</a>
        </nav>
      </div>
    </header>
  );
}
