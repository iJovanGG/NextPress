import OptionsForm from "./OptionsForm";
import type { OptionField, SaveOptionsAction } from "./types";
import AdminPage from "NextPress/cpanel-components/AdminPage";
import AdminCard from "NextPress/cpanel-components/AdminCard";

export interface OptionsPageProps {
  title: string;
  description?: string;
  fields: OptionField[];
  // Any handler can be attached; `saveOptionFields` is the default one.
  saveOptions: SaveOptionsAction;
  // Posted alongside the fields -- which role is being edited, say.
  hiddenFields?: Record<string, string>;
  // Remounts the form when it changes. The form seeds its values once, so
  // without this a client navigation keeps the previous subject's values.
  formKey?: string;
}

// Renders a settings subpage from a field array. Generic on purpose: a plugin
// can drive it with its own keys and its own save handler.
export default function OptionsPage({
  title,
  description,
  fields,
  saveOptions,
  hiddenFields,
  formKey,
}: OptionsPageProps) {
  return (
    <AdminPage title={title} description={description}>
      <AdminCard>
        <OptionsForm
          key={formKey}
          fields={fields}
          action={saveOptions}
          hiddenFields={hiddenFields}
        />
      </AdminCard>
    </AdminPage>
  );
}
