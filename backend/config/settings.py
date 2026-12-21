"""
Configuração base do projeto Lumen Studio — Gestão Empresarial.

Stack (veja o README):
- Django + Django REST Framework
- PostgreSQL (self-hosted via Docker)
- Autenticação JWT (djangorestframework-simplejwt)
- Frontend consumidor: React + Vite (pasta frontend-react/), CORS liberado p/ localhost:5173
"""

import os
import sys
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

# Seguro por padrão: sem DEBUG=True no .env o site sobe em modo produção (sem páginas de erro detalhadas).
DEBUG = os.getenv("DEBUG", "False") == "True"

SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    if DEBUG:
        # Em desenvolvimento, gera uma chave só para esta execução (sessões não
        # sobrevivem a um restart, o que é aceitável aqui).
        from django.core.management.utils import get_random_secret_key

        SECRET_KEY = get_random_secret_key()
    else:
        from django.core.exceptions import ImproperlyConfigured

        raise ImproperlyConfigured("Defina SECRET_KEY no .env — sem valor padrão em produção.")

ALLOWED_HOSTS = [h.strip() for h in os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h.strip()]

# Endereço do painel /admin/ do Django. Em produção fica desligado, a menos que ADMIN_URL seja definido
# (use um caminho difícil de adivinhar, ex.: ADMIN_URL=painel-x7k2/).
ADMIN_URL = os.getenv("ADMIN_URL", "admin/" if DEBUG else "").strip("/")
ADMIN_URL = f"{ADMIN_URL}/" if ADMIN_URL else ""

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # terceiros
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "django_filters",
    # apps do projeto
    "usuarios",
    "clientes",
    "conteudos",
    "fila_edicao",
    "captacao",
    "auditoria",
    "notificacoes",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.getenv("DB_NAME", "lumen_studio"),
        "USER": os.getenv("DB_USER", "lumen_studio"),
        # Sem senha padrão fora do desenvolvimento: em produção a senha vem do .env.
        "PASSWORD": os.getenv("DB_PASSWORD", "lumen_studio" if DEBUG else ""),
        "HOST": os.getenv("DB_HOST", "localhost"),
        "PORT": os.getenv("DB_PORT", "5432"),
    }
}

AUTH_USER_MODEL = "usuarios.Usuario"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "pt-br"
TIME_ZONE = "America/Sao_Paulo"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "usuarios.senha_temporaria.JWTSenhaEmDia",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_FILTER_BACKENDS": (
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
    ),
    "DEFAULT_PAGINATION_CLASS": "config.paginacao.PaginaPadrao",
    "PAGE_SIZE": 20,
    # Nos testes os limites ficam folgados (o cache é compartilhado entre testes); test_seguranca.py testa o limite de verdade.
    "DEFAULT_THROTTLE_RATES": {"senha": "5/hour", "login": "20/min", "logout": "30/min", "email": "10/hour"}
    if "test" not in sys.argv
    else {"senha": "5/hour", "login": "100000/min", "logout": "100000/min", "email": "100000/min"},
    # Em produção só JSON (sem a tela navegável do DRF, que expõe a API e os formulários).
    **({} if DEBUG else {"DEFAULT_RENDERER_CLASSES": ("rest_framework.renderers.JSONRenderer",)}),
}

SIMPLE_JWT = {
    # Access curto (o front renova sozinho com o refresh); cada refresh usado vai para a lista de bloqueados.
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
}

CORS_ALLOWED_ORIGINS = [o.strip() for o in os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]

# E-mail (recuperação de senha). Em desenvolvimento o e-mail sai no terminal do runserver.
EMAIL_BACKEND = os.getenv(
    "EMAIL_BACKEND",
    "django.core.mail.backends.console.EmailBackend" if DEBUG else "django.core.mail.backends.smtp.EmailBackend",
)
EMAIL_HOST = os.getenv("EMAIL_HOST", "localhost")
EMAIL_PORT = int(os.getenv("EMAIL_PORT", "25"))
EMAIL_HOST_USER = os.getenv("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.getenv("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = os.getenv("EMAIL_USE_TLS", "False") == "True"
EMAIL_USE_SSL = os.getenv("EMAIL_USE_SSL", "False") == "True"  # porta 465; use TLS (587) OU SSL, nunca os dois
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "Lumen Studio <nao-responda@lumen.local>")
# Endereço do frontend, usado no link do e-mail de redefinição de senha.
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")

# ---- Segurança HTTP ----
X_FRAME_OPTIONS = "DENY"
DATA_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"

if not DEBUG:
    # Atrás de um proxy HTTPS (nginx), o proxy precisa mandar X-Forwarded-Proto.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = os.getenv("SECURE_SSL_REDIRECT", "True") == "True"
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = int(os.getenv("SECURE_HSTS_SECONDS", "31536000"))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
