from rest_framework import viewsets

from auditoria.registro import AuditoriaMixin
from clientes.visibilidade import filtrar_clientes_acessiveis
from notificacoes.models import Notificacao
from notificacoes.servicos import nome_do_usuario, notificar
from usuarios.permissions import IsAdminOrReadOnly

from .filters import ConteudoEdicaoFilter
from .models import ConteudoEdicao, FilaEdicaoTag
from .serializers import ConteudoEdicaoSerializer, FilaEdicaoTagSerializer


class FilaEdicaoTagViewSet(viewsets.ModelViewSet):
    queryset = FilaEdicaoTag.objects.all()
    serializer_class = FilaEdicaoTagSerializer
    permission_classes = [IsAdminOrReadOnly]

    def list(self, request, *args, **kwargs):
        FilaEdicaoTag.garantir_padrao()
        return super().list(request, *args, **kwargs)


class ConteudoEdicaoViewSet(AuditoriaMixin, viewsets.ModelViewSet):
    """
    Lista os conteúdos marcados como 'Gravado' que ainda não têm 'Editado'
    (regra de negócio a aplicar no queryset assim que as tags forem
    validadas com a dona da empresa).
    """

    auditoria_tipo = "item_fila"
    queryset = ConteudoEdicao.objects.select_related("conteudo__cliente", "tag_edicao", "editor_responsavel").order_by(
        "tag_edicao__ordem", "prazo", "id"
    )
    serializer_class = ConteudoEdicaoSerializer
    permission_classes = [IsAdminOrReadOnly]  # só o Admin muda etapa e edita (decisão de 20/10/2026)
    filterset_class = ConteudoEdicaoFilter

    def get_queryset(self):
        return filtrar_clientes_acessiveis(super().get_queryset(), self.request.user, "conteudo__cliente__")

    def descrever(self, obj):
        return f"o item '{obj.conteudo.tema}' do cliente {obj.conteudo.cliente.nome} na Fila de Edições"

    def _avisar_editor(self, item):
        """Quem é escolhido como Editor responsável recebe o mesmo aviso de uma tarefa nova."""
        editor = item.editor_responsavel
        if editor is not None and editor.pk != self.request.user.pk:
            notificar(
                editor,
                Notificacao.Tipo.TAREFA,
                f"{nome_do_usuario(self.request.user)} escolheu você para editar na Fila de Edições: "
                f"{item.conteudo.tema} ({item.conteudo.cliente.nome})",
                "/conteudos/fila-edicao",
            )

    def perform_create(self, serializer):
        super().perform_create(serializer)
        self._avisar_editor(serializer.instance)

    def perform_update(self, serializer):
        editor_antes = serializer.instance.editor_responsavel_id
        super().perform_update(serializer)
        if serializer.instance.editor_responsavel_id != editor_antes:
            self._avisar_editor(serializer.instance)
