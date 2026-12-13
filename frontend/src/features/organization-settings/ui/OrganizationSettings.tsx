"use client";

import { type Organization, organizationService } from "@/entities/organization";
import { useAction } from "@/shared/lib";
import { Submit } from "@/shared/ui";

export function OrganizationSettings({
  organization,
  onRename,
}: {
  organization: Organization;
  onRename: (organization: Organization) => void;
}) {
  const { run, feedback, busy } = useAction();
  return (
    <form
      className="block"
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name"));
        void run(async () => {
          const result = await organizationService.rename(name);
          onRename(result);
        }, "Название организации сохранено.");
      }}
    >
      <label>
        Название организации
        <input
          name="name"
          autoComplete="organization"
          minLength={2}
          maxLength={160}
          required
          pattern=".*\S.*\S.*"
          defaultValue={organization.name}
        />
      </label>
      {feedback}
      <Submit busy={busy}>Сохранить название</Submit>
    </form>
  );
}
