import { useEffect, useState } from "react";
import { buscarTodos } from "../api/client";

/*
  Lista de usuários carregada uma vez por página (cache em memória) e
  reaproveitada pelo campo "Responsável" e pelos filtros por pessoa.
*/
let cacheUsuarios = null;

export function carregarUsuarios() {
  if (!cacheUsuarios) {
    cacheUsuarios = buscarTodos("/usuarios/").catch(() => {
      cacheUsuarios = null; // tenta de novo na próxima
      return [];
    });
  }
  return cacheUsuarios;
}

export function limparCacheUsuarios() {
  cacheUsuarios = null;
}

export function nomeUsuario(u) {
  return u ? `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.email : "";
}

export function useUsuarios() {
  const [usuarios, setUsuarios] = useState([]);
  useEffect(() => {
    let ativo = true;
    carregarUsuarios().then((lista) => ativo && setUsuarios(lista));
    return () => {
      ativo = false;
    };
  }, []);
  return usuarios;
}

// `value`/`onChange` usam o id do usuário (número) ou null = ninguém.
export default function CampoResponsavel({ value, onChange }) {
  const usuarios = useUsuarios();
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">Ninguém</option>
      {usuarios
        .filter((u) => u.is_active !== false || u.id === value)
        .map((u) => (
          <option key={u.id} value={u.id}>{nomeUsuario(u)}</option>
        ))}
    </select>
  );
}
