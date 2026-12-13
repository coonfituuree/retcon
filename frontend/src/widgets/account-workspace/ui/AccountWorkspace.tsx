"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Organization } from "@/entities/organization";
import { sessionService } from "@/entities/session";
import { roles, type User } from "@/entities/user";
import { Profile, Security } from "@/features/account";
import { Sessions } from "@/features/manage-sessions";
import { OrganizationSettings } from "@/features/organization-settings";
import { Team } from "@/features/user-access";
import { errorText } from "@/shared/api";
import { useAction } from "@/shared/lib";
import { Brand } from "@/shared/ui";
import { readAccount, type Account } from "../model/account";

const sections = {
  profile: "Профиль",
  security: "Безопасность",
  sessions: "Сеансы",
  team: "Сотрудники",
};

type Section = keyof typeof sections;

export function AccountWorkspace() {
  const [section, setSection] = useState<Section>("profile");
  const { busy, feedback, run } = useAction();
  const client = useQueryClient();
  const {
    data: account,
    error,
    refetch,
  } = useQuery({
    queryKey: ["account"],
    queryFn: ({ signal }) => readAccount(signal),
    refetchOnWindowFocus: "always",
  });
  useEffect(() => {
    function resume(event: PageTransitionEvent) {
      if (event.persisted) void refetch();
    }
    window.addEventListener("pageshow", resume);
    return () => window.removeEventListener("pageshow", resume);
  }, [refetch]);

  function logout() {
    void run(async () => {
      await sessionService.logout();
      window.location.replace("/");
    });
  }

  if (!account || error) {
    return (
      <main className="loading">
        <Brand />
        {error ? (
          <>
            <p role="alert">{errorText(error)}</p>
            <button className="primary" onClick={() => void refetch()}>
              Повторить
            </button>
            <button className="text-button" disabled={busy} onClick={logout}>
              Выйти
            </button>
            {feedback}
          </>
        ) : (
          <p role="status">Открываем кабинет…</p>
        )}
      </main>
    );
  }

  const { profile, workspace } = account;
  const admin = workspace.user.role === "ADMIN";
  const current = section === "team" && !admin ? "profile" : section;
  function update(profile: User) {
    client.setQueryData<Account>(["account"], (previous) =>
      previous?.profile.id === profile.id ? { ...previous, profile } : previous,
    );
  }

  function rename(organization: Organization) {
    client.setQueryData<Account>(["account"], (previous) => {
      if (previous?.workspace.organization.id !== organization.id) return previous;
      return { ...previous, workspace: { ...previous.workspace, organization } };
    });
  }

  return (
    <div className="workspace">
      <header className="toolbar">
        <Brand />
        <strong>{workspace.organization.name}</strong>
        <button className="text-button" disabled={busy} onClick={logout}>
          Выйти
        </button>
      </header>
      {feedback}
      <main className="desk" key={profile.id}>
        <aside>
          <div className="identity">
            <div className="avatar" aria-hidden="true">
              {(profile.displayName || profile.email)[0].toUpperCase()}
            </div>
            <div>
              <strong>{profile.displayName || profile.email}</strong>
              <p>{roles[profile.role]}</p>
            </div>
          </div>
          <nav aria-label="Личный кабинет">
            {(Object.keys(sections) as Section[]).map(
              (name) =>
                (name !== "team" || admin) && (
                  <button
                    key={name}
                    aria-current={current === name ? "page" : undefined}
                    onClick={() => setSection(name)}
                  >
                    {sections[name]}
                  </button>
                ),
            )}
          </nav>
        </aside>
        <section className="content">
          <h1>{sections[current]}</h1>
          {current === "profile" && <Profile user={profile} update={update} />}
          {current === "profile" && admin && (
            <OrganizationSettings organization={workspace.organization} onRename={rename} />
          )}
          {current === "security" && <Security user={profile} update={update} />}
          {current === "sessions" && <Sessions userId={profile.id} />}
          {current === "team" && admin && <Team currentId={profile.id} />}
        </section>
      </main>
    </div>
  );
}
