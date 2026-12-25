import { useEffect, useState } from "react";
import { Button, Field, Modal, inputClass } from "../ui";

export function RenameModal({
  open, initialName, saving, onClose, onSave,
}: {
  open: boolean;
  initialName: string;
  saving: boolean;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initialName);
  useEffect(() => {
    if (open) setName(initialName);
  }, [open, initialName]);
  const trimmed = name.trim();
  const submit = () => {
    if (trimmed && !saving) onSave(trimmed);
  };
  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title="Renomear projeto"
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button variant="primary" onClick={submit} loading={saving} disabled={!trimmed}>
            Salvar nome
          </Button>
        </>
      }
    >
      <Field label="Novo nome">
        <input
          autoFocus
          className={inputClass}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          onFocus={(e) => e.target.select()}
        />
      </Field>
    </Modal>
  );
}
