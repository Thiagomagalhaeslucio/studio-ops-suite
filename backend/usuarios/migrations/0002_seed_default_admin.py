"""
Migration vazia, mantida só porque já foi aplicada nos bancos existentes e o
Django precisa dela no histórico. Nenhum usuário é criado automaticamente.

O primeiro administrador é criado com `python manage.py createsuperuser`.
"""

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("usuarios", "0001_initial"),
    ]

    operations = []
