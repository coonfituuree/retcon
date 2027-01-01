import Link from "next/link";
import {
  ArrowRight,
  ArrowUp,
  ArrowDownCircle,
  Boxes,
  MapPinned,
  Wallet,
  Plus,
  Truck,
  Undo2,
} from "lucide-react";
import { ActionLink, Brand, CrateIllustration } from "@/shared/ui";
import { SiteHeader } from "./SiteHeader";
import { Workflow } from "./Workflow";
import s from "./landing.module.css";

const features = [
  {
    icon: Boxes,
    title: "Учёт тары",
    description:
      "У каждого ящика свой QR-код. По нему можно узнать, где тара сейчас и кто принял её последним.",
  },
  {
    icon: MapPinned,
    title: "Поставки на карте",
    description:
      "Поставщик видит весь рейс и груз по точкам. Каждый магазин видит только свою доставку.",
  },
  {
    icon: Wallet,
    title: "Залоги и расчёты",
    description: "Выписка по договору показывает начисления, оплаты и сумму залога к возврату.",
  },
];

const questions = [
  [
    "Как подключить компанию?",
    "Заполните заявку для ИП, ТОО или АО. Если придёт письмо, подтвердите почту. Модератор свяжется с вами по телефону или почте. После одобрения войдите в кабинет.",
  ],
  [
    "Можно ли учитывать одноразовую упаковку?",
    "Да. Возвратные ящики учитываются поштучно, одноразовая упаковка — партиями. Коробки без обязательства возврата остаются в истории поставок.",
  ],
  [
    "Когда тара считается возвращённой?",
    "После приёмки на складе поставщика. Пока ящики у водителя, они числятся в пути. Если количество не совпало, спорную тару можно отметить отдельно.",
  ],
  [
    "Кто видит данные других магазинов?",
    "Поставщик видит свои точки и заказы. Каждый магазин получает доступ только к своим поставкам и расчётам. Геопозиция доступна на время подъезда к магазину, когда водитель включил передачу.",
  ],
];

export function Landing() {
  return (
    <div id="top" className={s.page}>
      <SiteHeader />
      <main>
        <section className={s.hero}>
          <div className={s.wrap}>
            <div className={s.copy}>
              <h1>
                Оборотная тара
                <br />
                под контролем
              </h1>
              <p>
                Retcon помогает поставщикам и магазинам отслеживать движение тары, контролировать
                возвраты и вести взаиморасчёты.
              </p>
              <div className={s.cta}>
                <ActionLink href="/auth/register">
                  Подключить компанию <ArrowRight size={20} aria-hidden />
                </ActionLink>
                <ActionLink href="#workflow" tone="secondary">
                  <ArrowDownCircle size={20} aria-hidden />
                  Как это работает
                </ActionLink>
              </div>
            </div>
            <div className={s.art} aria-hidden>
              <svg viewBox="0 0 620 560" fill="none" className={s.route}>
                <path
                  d="M160 95 C355 -42 668 102 558 320 M460 463 C220 599 -37 440 53 240"
                  stroke="currentColor"
                  strokeDasharray="6 8"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  d="m551 303 5 20 18-10M37 246l18-10 4 20"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <CrateIllustration />
              <span className={s.outbound}>
                <Truck size={22} />
                Отгрузка
              </span>
              <span className={s.inbound}>
                <Undo2 size={22} />
                Возврат
              </span>
            </div>
          </div>
        </section>
        <section id="features" className={`${s.wrap} ${s.features}`}>
          <h2>Возможности Retcon</h2>
          <div className={s.grid}>
            {features.map(({ icon: Icon, title, description }) => (
              <article key={title}>
                <Icon size={30} strokeWidth={1.7} aria-hidden />
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
        <Workflow />
        <section id="questions" className={`${s.wrap} ${s.faq}`}>
          <h2>Частые вопросы</h2>
          <div>
            {questions.map(([title, answer]) => (
              <details key={title} name="questions">
                <summary>
                  {title}
                  <Plus size={22} aria-hidden />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className={`${s.wrap} ${s.connect}`}>
          <h2>Подключите свою компанию</h2>
          <ActionLink tone="light" href="/auth/register">
            Оставить заявку <ArrowRight size={20} aria-hidden />
          </ActionLink>
        </section>
      </main>
      <footer className={`${s.wrap} ${s.footer}`}>
        <Link href="/" className={s.logo}>
          <Brand />
        </Link>
        <a href="#top">
          Наверх <ArrowUp size={18} aria-hidden />
        </a>
      </footer>
    </div>
  );
}
