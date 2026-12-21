from django.contrib import admin

from .models import (
    Cliente,
    ClienteContrato,
    ClienteInformacaoImportante,
    ClienteRede,
    ClienteRegraRecorrente,
    ClienteVisibilidade,
    ClienteWhatsapp,
)

admin.site.register(Cliente)
admin.site.register(ClienteWhatsapp)
admin.site.register(ClienteRede)
admin.site.register(ClienteContrato)
admin.site.register(ClienteVisibilidade)
admin.site.register(ClienteInformacaoImportante)
admin.site.register(ClienteRegraRecorrente)
