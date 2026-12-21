from django.contrib import admin

from .models import CaptacaoCriterio, CaptacaoItem, CaptacaoItemCheck, CaptacaoSessao

admin.site.register(CaptacaoSessao)
admin.site.register(CaptacaoItem)
admin.site.register(CaptacaoItemCheck)

admin.site.register(CaptacaoCriterio)
