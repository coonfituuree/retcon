"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { userService, roles, type User } from "@/entities/user";
import { errorText } from "@/shared/api";
import { useAction } from "@/shared/lib";
import { EmailField, PasswordField, Submit } from "@/shared/ui";

function RoleSelect({ role = "OPERATOR" }: { role?: User["role"] }) {
  return (
    <label>
      Роль
      <select name="role" defaultValue={role}>
        {Object.entries(roles).map(([key, title]) => (
          <option key={key} value={key}>
            {title}
          </option>
        ))}
      </select>
    </label>
  );
}

function Member({ user, self, reload }: { user: User; self: boolean; reload: () => void }) {
  const [editing, setEditing] = useState(false);
  const { busy, feedback, run } = useAction();
  return (
    <div className="member">
      <div className="entry-row">
        <div>
          <strong>
            {user.email}
            {self && " (вы)"}
          </strong>
          <p>
            {roles[user.role]}
            {!user.active && " · Доступ закрыт"}
          </p>
        </div>
        {!self && (
          <button
            className="text-button"
            disabled={busy}
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
          >
            {editing ? "Отмена" : "Изменить"}
          </button>
        )}
      </div>
      {editing && (
        <form
          method="post"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const active = fields.has("active");
            if (
              user.active &&
              !active &&
              !window.confirm(`Закрыть доступ для ${user.email} и завершить все сеансы?`)
            )
              return;
            void run(async () => {
              await userService.setAccess(user.id, {
                active,
                role: fields.get("role") as User["role"],
              });
              setEditing(false);
              reload();
            });
          }}
        >
          <RoleSelect role={user.role} />
          <label className="check">
            <input type="checkbox" name="active" defaultChecked={user.active} /> Доступ разрешён
          </label>
          {feedback}
          <Submit busy={busy}>Сохранить</Submit>
        </form>
      )}
    </div>
  );
}

export function Team({ currentId }: { currentId: string }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const { busy, feedback, run } = useAction();
  const { data, error, refetch } = useQuery({
    queryKey: ["users", currentId, page, search],
    queryFn: ({ signal }) => userService.list(page, search, signal),
  });
  function reload() {
    void refetch();
  }

  return (
    <>
      <section className="block">
        <button
          className="secondary"
          aria-expanded={adding}
          disabled={busy}
          onClick={() => setAdding(!adding)}
        >
          {adding ? "Отмена" : "Добавить сотрудника"}
        </button>
        {adding && (
          <form
            method="post"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              void run(async () => {
                await userService.create({
                  email: String(fields.get("email")),
                  password: String(fields.get("password")),
                  role: fields.get("role") as User["role"],
                });
                setPage(1);
                setSearch("");
                setAdding(false);
                if (page === 1 && !search) reload();
              }, "Сотрудник добавлен.");
            }}
          >
            <EmailField />
            <RoleSelect />
            <PasswordField fresh label="Начальный пароль" />
            <Submit busy={busy}>Создать аккаунт</Submit>
          </form>
        )}
        {feedback}
      </section>
      <section className="block">
        <form
          className="search"
          key={search}
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setSearch(String(new FormData(event.currentTarget).get("search")).trim());
          }}
        >
          <input
            type="search"
            name="search"
            aria-label="Поиск по почте"
            maxLength={254}
            defaultValue={search}
            placeholder="Поиск по почте"
          />
          <button type="submit" className="secondary">
            Найти
          </button>
        </form>
        {search && (
          <button
            className="text-button"
            onClick={() => {
              setPage(1);
              setSearch("");
            }}
          >
            Сбросить поиск
          </button>
        )}
        {error && (
          <p role="alert" className="error">
            {errorText(error)}{" "}
            <button className="text-button" onClick={reload}>
              Повторить
            </button>
          </p>
        )}
        {!data && !error && <p role="status">Загружаем сотрудников…</p>}
        {data?.total === 0 && <p>Сотрудников с такой почтой нет.</p>}
        {data?.items.map((user) => (
          <Member key={user.id} user={user} self={currentId === user.id} reload={reload} />
        ))}
        {data && data.total > data.limit && (
          <div className="row">
            <button className="text-button" disabled={page === 1} onClick={() => setPage(page - 1)}>
              Назад
            </button>
            <span>
              {page} из {Math.ceil(data.total / data.limit)}
            </span>
            <button
              className="text-button"
              disabled={page * data.limit >= data.total}
              onClick={() => setPage(page + 1)}
            >
              Далее
            </button>
          </div>
        )}
      </section>
    </>
  );
}
