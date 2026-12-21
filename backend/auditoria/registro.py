from .models import RegistroAuditoria


def registrar(request, acao, tipo, descricao, objeto_id=None, detalhes=None, usuario=None):
    """Grava um registro de auditoria. `usuario` só é passado no login, quando ainda não há request.user."""
    if usuario is None and request is not None and request.user.is_authenticated:
        usuario = request.user
    ip = request.META.get("REMOTE_ADDR") if request is not None else None
    return RegistroAuditoria.objects.create(
        usuario=usuario,
        acao=acao,
        tipo=tipo,
        objeto_id=objeto_id,
        descricao=descricao[:500],
        detalhes=detalhes,
        ip=ip or None,
    )


class AuditoriaMixin:
    """
    Mixin para ModelViewSet: registra criar e apagar. Cada ViewSet define
    `auditoria_tipo` e `descrever(obj)` (ex.: "o conteúdo 'X' do cliente Y").
    """

    auditoria_tipo = None

    def descrever(self, obj):
        raise NotImplementedError

    def auditar(self, acao, obj, detalhes=None):
        registrar(
            self.request,
            acao,
            self.auditoria_tipo,
            f"{acao} {self.descrever(obj)}",
            objeto_id=obj.pk,
            detalhes=detalhes,
        )

    def perform_create(self, serializer):
        super().perform_create(serializer)
        self.auditar(RegistroAuditoria.Acao.CRIOU, serializer.instance)

    def perform_destroy(self, instance):
        # descreve e guarda o id antes: depois do delete o objeto some
        descricao = self.descrever(instance)
        objeto_id = instance.pk
        super().perform_destroy(instance)
        registrar(
            self.request,
            RegistroAuditoria.Acao.APAGOU,
            self.auditoria_tipo,
            f"{RegistroAuditoria.Acao.APAGOU.value} {descricao}",
            objeto_id=objeto_id,
        )
