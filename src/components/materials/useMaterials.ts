// Carrega a biblioteca de materiais e oferece as ações (favoritar, duplicar, excluir, salvar).

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../services/api";
import { showError, useApp } from "../../stores/appStore";
import type { Material, MaterialTest } from "../../types";

export function useMaterials() {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);

  const reload = useCallback(async () => {
    try {
      const list = await api.listMaterials();
      if (alive.current) setMaterials(list);
    } catch (e) {
      showError(e);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);

  const toggleFavorite = useCallback(async (m: Material) => {
    if (m.id == null) return;
    const id = m.id;
    const favorite = !m.favorite;
    setMaterials((list) => list.map((x) => (x.id === id ? { ...x, favorite } : x)));
    try {
      await api.setMaterialFavorite(id, favorite);
    } catch (e) {
      setMaterials((list) => list.map((x) => (x.id === id ? { ...x, favorite: !favorite } : x)));
      showError(e);
    }
  }, []);

  const duplicate = useCallback(
    async (m: Material): Promise<Material | null> => {
      if (m.id == null) return null;
      try {
        const copy = await api.duplicateMaterial(m.id);
        await reload();
        useApp.getState().toast(`Cópia criada: "${copy.name}".`, "success");
        return copy;
      } catch (e) {
        showError(e);
        return null;
      }
    },
    [reload],
  );

  /** Pede confirmação e exclui. Retorna true se excluiu. */
  const remove = useCallback(
    async (m: Material): Promise<boolean> => {
      if (m.id == null) return false;
      const message = m.builtin
        ? `"${m.name}" faz parte da biblioteca que já vem com o programa.\n\nSe você excluir, ele some da lista, junto com os seus testes de corte. Se quiser só mudar alguma informação, prefira "Editar" ou "Duplicar".`
        : `Tem certeza que deseja excluir "${m.name}"?${m.testCount > 0 ? `\n\nOs ${m.testCount} teste(s) de corte anotados também serão apagados.` : ""}`;
      const ok = await useApp.getState().confirm({
        title: "Excluir material?",
        message,
        confirmLabel: "Excluir",
        danger: true,
      });
      if (!ok) return false;
      try {
        await api.deleteMaterial(m.id);
        await reload();
        useApp.getState().toast("Material excluído.", "success");
        return true;
      } catch (e) {
        showError(e);
        return false;
      }
    },
    [reload],
  );

  /** Salva (cria ou atualiza). Lança erro para o formulário tratar. */
  const save = useCallback(
    async (m: Material): Promise<Material> => {
      const saved = await api.saveMaterial(m);
      await reload();
      return saved;
    },
    [reload],
  );

  return { materials, loading, reload, toggleFavorite, duplicate, remove, save };
}

/** Testes de corte de um material (mais recentes primeiro). */
export function useMaterialTests(materialId: number | null) {
  const [tests, setTests] = useState<MaterialTest[]>([]);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (materialId == null) {
      setTests([]);
      return;
    }
    setLoading(true);
    try {
      setTests(await api.listMaterialTests(materialId));
    } catch (e) {
      showError(e);
    } finally {
      setLoading(false);
    }
  }, [materialId]);

  useEffect(() => {
    let cancelled = false;
    if (materialId == null) {
      setTests([]);
      return;
    }
    setLoading(true);
    api
      .listMaterialTests(materialId)
      .then((t) => !cancelled && setTests(t))
      .catch((e) => !cancelled && showError(e))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [materialId]);

  return { tests, loading, reload };
}
