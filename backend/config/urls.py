from django.contrib import admin
from django.conf import settings
from django.conf.urls.static import static
from django.urls import include, path
from rest_framework_simplejwt.views import TokenRefreshView

from usuarios.auth import EmailTokenObtainPairView
from usuarios.seguranca import LogoutView
from usuarios.senha import EsqueciSenhaView, RedefinirSenhaView

urlpatterns = [
    # Autenticação JWT (login = obter par de tokens; refresh = renovar access token)
    path("api/auth/login/", EmailTokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("api/auth/logout/", LogoutView.as_view(), name="logout"),
    path("api/auth/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("api/auth/senha/esqueci/", EsqueciSenhaView.as_view(), name="senha_esqueci"),
    path("api/auth/senha/redefinir/", RedefinirSenhaView.as_view(), name="senha_redefinir"),

    # Rotas de cada app (cada dev mexe na sua área sem mexer nas rotas do outro)
    path("api/usuarios/", include("usuarios.urls")),
    path("api/clientes/", include("clientes.urls")),
    path("api/conteudos/", include("conteudos.urls")),
    path("api/fila-edicao/", include("fila_edicao.urls")),
    path("api/captacao/", include("captacao.urls")),
    path("api/auditoria/", include("auditoria.urls")),
    path("api/", include("notificacoes.urls")),  # /api/tarefas/ e /api/notificacoes/
]

if settings.ADMIN_URL:
    urlpatterns.insert(0, path(settings.ADMIN_URL, admin.site.urls))

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
