"use client";

import { useState } from "react";
import { Store, Warehouse } from "lucide-react";
import s from "./landing.module.css";

const roles = [
  {
    title: "Поставщик",
    icon: Warehouse,
    steps: [
      [
        "Подключите магазин",
        "Отправьте приглашение и укажите точки доставки. Согласуйте сроки возврата и размер залога.",
      ],
      [
        "Соберите рейс",
        "Распределите заказы по остановкам. Водитель увидит, что выгрузить и какую тару забрать у каждого магазина.",
      ],
      [
        "Примите возврат",
        "Подтвердите количество на складе и осмотрите тару. По каждому магазину видно, сколько ещё осталось вернуть.",
      ],
    ],
  },
  {
    title: "Магазин",
    icon: Store,
    steps: [
      [
        "Выберите поставщика",
        "Примите приглашение и оформите заказ на нужную точку. По каждому поставщику ведётся отдельный учёт.",
      ],
      [
        "Встретьте доставку",
        "Посмотрите состав заказа. Когда водитель откроет доступ к геопозиции, следите за машиной на пути к вашей точке.",
      ],
      [
        "Передайте пустую тару",
        "Отметьте передачу водителю. После приёмки на складе поставщика остаток уменьшится, а запись сохранится в истории.",
      ],
    ],
  },
];

export function Workflow() {
  const [index, select] = useState(0);
  return (
    <section id="workflow" className={s.workflow}>
      <div className={s.wrap}>
        <div>
          <h2>Как это работает</h2>
          <div className={s.switcher} role="group" aria-label="Ваша роль">
            {roles.map(({ title, icon: Icon }, i) => (
              <button
                key={title}
                type="button"
                aria-pressed={i === index}
                onClick={() => select(i)}
              >
                <Icon size={19} aria-hidden />
                {title}
              </button>
            ))}
          </div>
        </div>
        <ol aria-live="polite" aria-atomic="true">
          {roles[index].steps.map(([title, copy]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
