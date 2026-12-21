from django.contrib import admin

from .models import Conteudo, ConteudoLegenda, ConteudoMidia

admin.site.register(Conteudo)
admin.site.register(ConteudoMidia)
admin.site.register(ConteudoLegenda)
