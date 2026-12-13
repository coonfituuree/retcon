"use client";

import { useQuery } from "@tanstack/react-query";
import { sessionService } from "@/entities/session";
import { errorText } from "@/shared/api";
import { useAction } from "@/shared/lib";

function device(agent: string | null) {
  if (!agent) return "Неизвестное устройство";
  const system = agent.match(/Android|iPhone|iPad|Windows|Mac OS|Linux/)?.[0];
  const browser = agent.match(/Edg\//) ? "Edge" : agent.match(/Firefox|Chrome|Safari/)?.[0];
  return [browser, system].filter(Boolean).join(", ") || "Другой клиент";
}

export function Sessions({ userId }: { userId: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ["sessions", userId],
    queryFn: ({ signal }) => sessionService.list(signal),
  });
  const { busy, feedback, run } = useAction();
  return (
    <div className="block">
      {error && (
        <p className="error" role="alert">
          {errorText(error)}
        </p>
      )}
      {!data && !error && <p role="status">Загружаем сеансы…</p>}
      {data?.map((session) => (
        <div className="entry-row" key={session.id}>
          <div>
            <strong>{device(session.userAgent)}</strong>
            <p>
              {session.ipAddress} · {new Date(session.createdAt).toLocaleString("ru-RU")}
            </p>
          </div>
          {session.current ? (
            <span className="tag">Текущий</span>
          ) : (
            <button
              className="text-button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await sessionService.revoke(session.id);
                  await refetch();
                })
              }
            >
              Завершить
            </button>
          )}
        </div>
      ))}
      {feedback}
      <div className="actions">
        <button className="secondary" disabled={busy} onClick={() => void refetch()}>
          Обновить
        </button>
        <button
          className="text-button danger"
          disabled={busy}
          onClick={() => {
            if (!window.confirm("Завершить все сеансы, включая текущий?")) return;
            void run(async () => {
              await sessionService.logoutAll();
              window.location.replace("/");
            });
          }}
        >
          Выйти на всех устройствах
        </button>
      </div>
    </div>
  );
}
