from django.db.models import Q


def filtrar_clientes_acessiveis(queryset, user, prefixo="", excluidos=False):
    """
    Esconde tudo que é de cliente excluído (na lixeira); com `excluidos=True` mostra só esses.
    Depois, Admin vê tudo. Funcionário só vê clientes sem regra de visibilidade, com
    tipo "todos" ou "personalizado" em que ele está na lista.
    `prefixo` é o caminho até o cliente ("" em Cliente, "cliente__" em Conteudo etc.).
    """
    queryset = queryset.filter(**{f"{prefixo}excluido_em__isnull": not excluidos})
    if user.is_admin:
        return queryset
    regra = (
        Q(**{f"{prefixo}visibilidade__isnull": True})
        | Q(**{f"{prefixo}visibilidade__tipo": "todos"})
        | Q(**{f"{prefixo}visibilidade__usuarios": user})
    )
    return queryset.filter(regra).distinct()


def validar_cliente_acessivel(contexto, cliente):
    """
    Impede que alguém grave algo (conteúdo, captação...) em um cliente que não pode ver.
    Usado nos `validate_cliente` dos serializers; sem request no contexto (uso interno), não valida.
    """
    from django.core.exceptions import ObjectDoesNotExist
    from rest_framework import serializers

    from .models import Cliente

    request = contexto.get("request")
    if request is None or cliente is None:
        return cliente
    if not filtrar_clientes_acessiveis(Cliente.objects.filter(pk=cliente.pk), request.user).exists():
        raise serializers.ValidationError("Cliente inválido.")
    return cliente
