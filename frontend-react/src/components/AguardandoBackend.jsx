/*
  Aviso padrão para telas cujo backend ainda não existe. A tela já chama a
  API no formato combinado; enquanto a rota responde 404, mostra este aviso.
  Quando o backend entregar a rota, a tela passa a funcionar sem mudar nada.
*/
export function rotaAindaNaoExiste(err) {
  return err?.response?.status === 404;
}

export default function AguardandoBackend({ tarefa, children }) {
  return (
    <div className="aguardando-backend" role="status">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
      <div>
        <strong>Esta parte ainda está sendo preparada no servidor{tarefa ? ` (tarefa ${tarefa} do backend)` : ""}.</strong>
        <span>{children || "A tela já está pronta e passa a funcionar sozinha assim que o servidor for atualizado."}</span>
      </div>
    </div>
  );
}
