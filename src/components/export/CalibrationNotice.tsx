import { useState } from "react";
import { Target } from "lucide-react";
import { Button, Notice } from "../ui";
import { api } from "../../services/api";
import { showError, useApp } from "../../stores/appStore";

/** Aviso honesto sobre alinhamento + botão do teste de calibração. */
export function CalibrationNotice() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const folder = await api.exportCalibration();
      useApp.getState().toast("Teste de calibração criado! Siga o arquivo LEIA-ME da pasta.", "success");
      await api.openFolder(folder);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Notice kind="warning">
      <p>
        O corte certinho em volta do desenho depende da sua impressora e da leitura das marcas pela Cameo. Faça sempre um teste
        antes de usar o papel bom.
      </p>
      <p className="mt-1">
        <strong>É a primeira vez?</strong> Faça o teste de calibração: é uma folha simples que mostra se tudo está alinhado.
      </p>
      <Button variant="secondary" size="sm" className="mt-3" loading={busy} onClick={run} icon={<Target className="size-4" />}>
        Teste de calibração
      </Button>
    </Notice>
  );
}
