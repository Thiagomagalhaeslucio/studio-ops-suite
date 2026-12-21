from rest_framework.permissions import BasePermission


class IsAdmin(BasePermission):
    """Libera apenas para usuários com papel Admin (ex: aba Contrato, Informações Importantes)."""

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_admin)


class IsAdminOrReadOnly(BasePermission):
    """Funcionário pode ler; só Admin pode criar/editar/excluir."""

    SAFE_METHODS = ("GET", "HEAD", "OPTIONS")

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in self.SAFE_METHODS:
            return True
        return request.user.is_admin


class AdminOuProprio(BasePermission):
    """Admin mexe em qualquer conta; os demais só na própria (editar o próprio perfil)."""

    def has_object_permission(self, request, view, obj):
        return request.user.is_admin or obj.pk == request.user.pk
